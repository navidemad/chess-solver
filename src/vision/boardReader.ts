import { type Corners, type Detection, loadModel, type Model, type Point, type Roi } from "@chesscam/recorder";
import { averageCorners, cropAround, FRAMINGS, type Framing } from "./geometry";
import type { Probabilities } from "./reading";

const MODEL_URL = "models/chesscam-mobilenetv4-320-v6-cal-int8.tflite";
/** How long the last place of the board is kept without seeing the board in it. */
const LOST_MS = 2500;

export type Source = HTMLVideoElement | Photo;
/** A still image, with the two properties the model reads on a video. */
export type Photo = HTMLCanvasElement & { videoWidth: number; videoHeight: number };

export interface BoardRead {
  corners: Corners<Point>;
  probabilities: Probabilities;
}

export const loadReader = async (): Promise<BoardReader> =>
  new BoardReader(await loadModel({ modelUrl: MODEL_URL, wasmUrl: LITERT_PATH }));

/** A sharp enough fit: most of the 64 squares agree, and the model knows where they are (thresholds of its card). */
const fits = ({ board }: Detection, maxSigma: number): Corners<Point> | null =>
  board !== null && board.inliers >= 40 && board.sigma <= maxSigma ? board.corners : null;

/** Finds the board in an image, then reads it from a closer crop: a small board is misread in the whole image. */
export class BoardReader {
  #model: Model;
  #corners: Corners<Point> | null = null;
  #seen = 0;
  #reads = 0;

  constructor(model: Model) {
    this.#model = model;
  }

  forget(): void {
    this.#corners = null;
  }

  /** Reads one image of a video. Each call frames the board differently, for the reads to be worth averaging. */
  async read(source: Source): Promise<BoardRead | null> {
    if (this.#corners === null) {
      this.#corners = await this.#find(source);
      if (this.#corners === null) return null;
      this.#seen = performance.now();
    }
    const read = await this.#readAt(source, this.#corners, FRAMINGS[this.#reads++ % FRAMINGS.length] as Framing);
    if (read !== null) {
      this.#seen = performance.now();
      this.#corners = read.corners;
    } else if (performance.now() - this.#seen > LOST_MS) this.#corners = null;
    return read;
  }

  /** Reads a still image in every framing, as there is no next image to make up for a mistake. */
  async readPhoto(photo: Photo): Promise<{ corners: Corners<Point>; reads: Probabilities[] } | null> {
    const rough = await this.#find(photo);
    if (rough === null) return null;
    // The whole image places the board too roughly to frame it well
    const first = await this.#readAt(photo, rough, FRAMINGS[0] as Framing);
    if (first === null) return null;
    const reads: BoardRead[] = [];
    for (const framing of FRAMINGS) {
      const read = await this.#readAt(photo, first.corners, framing);
      if (read !== null) reads.push(read);
    }
    const kept = reads.length > 0 ? reads : [first];
    return { corners: averageCorners(kept.map((r) => r.corners)), reads: kept.map((r) => r.probabilities) };
  }

  async #readAt(source: Source, board: Corners<Point>, framing: Framing): Promise<BoardRead | null> {
    const detection = await this.#detect(source, cropAround(board, framing));
    const corners = fits(detection, 0.6);
    return corners === null ? null : { corners, probabilities: detection.update };
  }

  // From the whole image only a rough fit is asked for, as a crop is read next
  async #find(source: Source): Promise<Corners<Point> | null> {
    return fits(await this.#detect(source, null), 1.5);
  }

  #detect(source: Source, crop: Roi | null): Promise<Detection> {
    // The model only draws the source and reads its size, which a Photo has too
    return this.#model.detect(source as HTMLVideoElement, crop);
  }
}
