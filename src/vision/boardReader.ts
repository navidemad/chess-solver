import { type Corners, type Detection, loadModel, type Model, type Point, type Roi } from "@chesscam/recorder";
import { averageCorners, cropAround } from "./geometry";
import type { Probabilities } from "./reading";

const MODEL_URL = "/models/chesscam-mobilenetv4-320-v6-cal-int8.tflite";
/** How long the last crop is kept without seeing the board in it. */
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
  #crop: Roi | null = null;
  #seen = 0;

  constructor(model: Model) {
    this.#model = model;
  }

  forget(): void {
    this.#crop = null;
  }

  async read(source: Source): Promise<BoardRead | null> {
    if (this.#crop === null) {
      const corners = await this.#find(source);
      if (corners === null) return null;
      this.#crop = cropAround(corners);
      this.#seen = performance.now();
    }
    const detection = await this.#detect(source, this.#crop);
    const corners = fits(detection, 0.6);
    if (corners === null) {
      if (performance.now() - this.#seen > LOST_MS) this.#crop = null;
      return null;
    }
    this.#seen = performance.now();
    this.#crop = cropAround(corners);
    return { corners, probabilities: detection.update };
  }

  /** Reads a still image several times, framed differently, as there is no next image to make up for a mistake. */
  async readPhoto(photo: Photo): Promise<{ corners: Corners<Point>; reads: Probabilities[] } | null> {
    this.forget();
    const first = await this.read(photo);
    this.forget();
    if (first === null) return null;
    const reads = [first.probabilities];
    const corners = [first.corners];
    for (const pad of [0.08, 0.15, 0.22]) {
      const detection = await this.#detect(photo, cropAround(first.corners, pad));
      const found = fits(detection, 0.6);
      if (found === null) continue;
      reads.push(detection.update);
      corners.push(found);
    }
    return { corners: averageCorners(corners), reads };
  }

  // From the whole image only a rough fit is asked for, as the crop is read again
  async #find(source: Source): Promise<Corners<Point> | null> {
    return fits(await this.#detect(source, null), 1.5);
  }

  #detect(source: Source, crop: Roi | null): Promise<Detection> {
    // The model only draws the source and reads its size, which a Photo has too
    return this.#model.detect(source as HTMLVideoElement, crop);
  }
}
