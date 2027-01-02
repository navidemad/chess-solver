import { type Corners, type Detection, loadModel, type Model, type Point, type Roi } from "@chesscam/recorder";
import { checkerScore, Frame, type Photo, type Source, STRAIGHT_SIZE } from "./frame";
import { cropAround, type Framing, FRAMING_COUNT, framingsFor, isLow, straighten } from "./framing";
import { averageCorners, leanOf, type Projection, rotateCorners, turnsBetween } from "./geometry";
import { type Probabilities, rotate } from "./reading";

const MODEL_URL = "models/chesscam-mobilenetv4-320-v6-cal-int8-webgpu.tflite";
/** How long the last place of the board is kept without seeing the board in it. */
const LOST_MS = 2500;
/** The model's own doubt about where the squares are, in squares, under which it is believed (from its card). */
const SURE_PLACE = 0.6;
/** Above it, light and dark squares alternate well enough to prove that the board is there: wrong places reach 0.5. */
const CHECKERED = 0.65;

/** How far from upright the pieces may lean in the image, in radians, before it is turned for them to stand. */
const MAX_LEAN = Math.PI / 12;

export interface BoardRead {
  corners: Corners<Point>;
  probabilities: Probabilities;
}

/** A read turned as the board was first seen, with the quarter turns the model would have given it instead. */
export interface Aligned extends BoardRead {
  turns: number;
  weight: number;
}

export const loadReader = async (): Promise<BoardReader> =>
  new BoardReader(await loadModel({ modelUrl: MODEL_URL, wasmUrl: LITERT_PATH }));

/**
 * Where the board is, and which way round. With few pieces left, the model knows where the squares are but not which
 * side is White's, and can change its mind with each framing: the reads vote.
 */
export class Place {
  corners: Corners<Point>;
  /** Whether a1 is dark as the board was first seen, or null when the squares are too hard to tell apart. */
  #a1Dark: boolean | null;
  #votes = [0, 0, 0, 0];
  #count = 0;

  constructor(corners: Corners<Point>, score: number) {
    this.corners = corners;
    this.#a1Dark = Math.abs(score) < CHECKERED ? null : score > 0;
  }

  vote({ turns, weight }: Aligned): void {
    // Once every framing has voted the side is settled, so that the user can turn the board for good
    if (this.#count++ < FRAMING_COUNT) this.#votes[turns] = (this.#votes[turns] ?? 0) + weight;
  }

  get turns(): number {
    // A quarter turn changes the colour of a1, so the squares rule out half of the answers
    const allowed = [0, 1, 2, 3].filter((t) => this.#a1Dark === null || (t % 2 === 0) === this.#a1Dark);
    return allowed.reduce((a, b) => ((this.#votes[b] ?? 0) > (this.#votes[a] ?? 0) ? b : a));
  }

  turned({ corners, probabilities }: BoardRead): BoardRead {
    return { corners: rotateCorners(corners, this.turns), probabilities: rotate(probabilities, this.turns) };
  }
}

const move = (corners: Corners<Point>, by: Projection) => corners.map(([x, y]) => by(x, y)) as Corners<Point>;

/** The image as it would be with the phone held level: the model misreads pieces that lean, bishops first. */
const level = (frame: Frame, corners: Corners<Point>): { frame: Frame; corners: Corners<Point>; back: Projection } => {
  const lean = leanOf(corners, frame.source.videoWidth, frame.source.videoHeight);
  if (Math.abs(lean) < MAX_LEAN) return { frame, corners, back: (x, y) => [x, y] };
  const turned = frame.turn(-lean);
  return { frame: turned.frame, corners: move(corners, turned.to), back: turned.back };
};

/** Finds the board in an image, then reads it from closer: a small board is misread in the whole image. */
export class BoardReader {
  #model: Model;
  #place: Place | null = null;
  #seen = 0;
  #reads = 0;

  constructor(model: Model) {
    this.#model = model;
  }

  forget(): void {
    this.#place = null;
  }

  /** Reads one image of a video. Each call frames the board differently, for the reads to be worth averaging. */
  async read(source: Source): Promise<BoardRead | null> {
    const frame = new Frame(source);
    if (this.#place === null) {
      this.#place = await this.#find(frame);
      if (this.#place === null) return null;
      this.#seen = performance.now();
    }
    const place = this.#place;
    const upright = level(frame, place.corners);
    const read = await this.#readAt(upright, framingsFor(upright.corners)[this.#reads++ % FRAMING_COUNT] as Framing);
    if (read === null) {
      if (performance.now() - this.#seen > LOST_MS) this.#place = null;
      return null;
    }
    this.#seen = performance.now();
    place.corners = read.corners;
    place.vote(read);
    return place.turned(read);
  }

  /** Reads a still image in every framing, as there is no next image to make up for a mistake. */
  async readPhoto(photo: Photo, onProgress: (corners: Corners<Point>, share: number) => void = () => {}): Promise<{ corners: Corners<Point>; reads: Probabilities[] } | null> {
    const frame = new Frame(photo);
    const place = await this.#find(frame);
    if (place === null) return null;
    const upright = level(frame, place.corners);
    const reads: Aligned[] = [];
    for (const [i, framing] of framingsFor(upright.corners).entries()) {
      onProgress(place.corners, i / FRAMING_COUNT);
      const read = await this.#readAt(upright, framing);
      if (read === null) continue;
      reads.push(read);
      place.vote(read);
    }
    if (reads.length === 0) return null;
    const turned = reads.map((read) => place.turned(read));
    return { corners: averageCorners(turned.map((r) => r.corners)), reads: turned.map((r) => r.probabilities) };
  }

  async #find(frame: Frame): Promise<Place | null> {
    const rough = (await this.#detect(frame.source, null)).board;
    if (rough === null || rough.inliers < 40) return null;
    // The whole image places the board too roughly to frame it well
    const near = (await this.#detect(frame.source, cropAround(rough.corners, { pad: 0.15, dx: 0, dy: 0 }))).board;
    if (near === null || near.inliers < 40) return null;
    if (!this.#isBoard(frame, near.corners, near.sigma)) return null;
    // Nor does the model place a tilted board well
    const upright = level(frame, near.corners);
    const again = upright.frame === frame ? null : (await this.#detect(upright.frame.source, cropAround(upright.corners, { pad: 0.22, dx: 0, dy: 0 }))).board;
    const corners = again !== null && again.inliers >= 40 && again.sigma < near.sigma ? move(again.corners, upright.back) : near.corners;
    return new Place(corners, checkerScore(frame.pixels, corners));
  }

  // The model also doubts when it cannot tell which side is White's: the squares themselves then show the board
  #isBoard(frame: Frame, corners: Corners<Point>, sigma: number): boolean {
    return sigma <= SURE_PLACE || Math.abs(checkerScore(frame.pixels, corners)) >= CHECKERED;
  }

  async #readAt({ frame, corners: board, back: toImage }: ReturnType<typeof level>, framing: Framing): Promise<Aligned | null> {
    let detection: Detection;
    let corners: Corners<Point> | undefined;
    if (framing.straight) {
      const { image, back } = frame.redraw(straighten(board, framing, STRAIGHT_SIZE), !isLow(board));
      detection = await this.#detect(image, null);
      corners = detection.board === null ? undefined : move(detection.board.corners, back);
    } else {
      detection = await this.#detect(frame.source, cropAround(board, framing));
      corners = detection.board?.corners;
    }
    if (detection.board === null || corners === undefined || detection.board.inliers < 40) return null;
    const turns = turnsBetween(corners, board);
    if (turns === null || !this.#isBoard(frame, corners, detection.board.sigma)) return null;
    return {
      corners: move(rotateCorners(corners, turns), toImage),
      probabilities: rotate(detection.update, turns),
      turns: (4 - turns) % 4,
      weight: 1 / (0.1 + detection.board.sigma)
    };
  }

  #detect(source: Source, crop: Roi | null): Promise<Detection> {
    // The model only draws the source and reads its size, which a Photo has too
    return this.#model.detect(source as HTMLVideoElement, crop);
  }
}
