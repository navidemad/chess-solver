import type { Corners, Point } from "@chesscam/recorder";
import { mapping, mappingMatrix, projection, type Projection } from "./geometry";

export type Source = HTMLVideoElement | Photo;
/** A still image, with the two properties the model reads on a video. */
export type Photo = HTMLCanvasElement & { videoWidth: number; videoHeight: number };

/** The model reads 320 pixels a side: twice that keeps the detail without costing much. */
export const STRAIGHT_SIZE = 640;

const screen = (): { canvas: Photo; context: CanvasRenderingContext2D } => {
  const canvas = Object.assign(document.createElement("canvas"), { videoWidth: 0, videoHeight: 0 });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("Ce navigateur ne peut pas dessiner l'image.");
  return { canvas, context };
};
// One of each for the page, as a canvas for each image would fill a phone's memory
let copy: ReturnType<typeof screen> | null = null;
let straight: ReturnType<typeof screen> | null = null;
let turned: ReturnType<typeof screen> | null = null;

/** One image of the camera or a photo, with its pixels, which are only fetched when asked for. */
export class Frame {
  readonly source: Source;
  #pixels: ImageData | null = null;

  constructor(source: Source) {
    this.source = source;
  }

  get pixels(): ImageData {
    if (this.#pixels === null) {
      copy ??= screen();
      const { videoWidth: width, videoHeight: height } = this.source;
      copy.canvas.width = width;
      copy.canvas.height = height;
      copy.context.drawImage(this.source, 0, 0);
      this.#pixels = copy.context.getImageData(0, 0, width, height);
    }
    return this.#pixels;
  }

  /**
   * The whole image turned by `angle`, clockwise. Good until the next call. Around it, its edges are stretched, as black
   * next to a board framed too tightly is taken for a part of the pieces.
   */
  turn(angle: number): { frame: Frame; to: Projection; back: Projection } {
    turned ??= screen();
    const { canvas, context } = turned;
    const { videoWidth: w, videoHeight: h } = this.source;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const width = Math.ceil(w * Math.abs(cos) + h * Math.abs(sin));
    const height = Math.ceil(w * Math.abs(sin) + h * Math.abs(cos));
    canvas.width = canvas.videoWidth = width;
    canvas.height = canvas.videoHeight = height;
    context.setTransform(cos, sin, -sin, cos, width / 2, height / 2);
    const [x, y] = [-w / 2, -h / 2];
    for (const [sx, sy, sw, sh, dx, dy, dw, dh] of [
      [0, 0, w, 1, x, y - height, w, height], [0, h - 1, w, 1, x, -y, w, height],
      [0, 0, 1, h, x - width, y, width, h], [w - 1, 0, 1, h, -x, y, width, h],
      [0, 0, w, h, x, y, w, h]
    ] as const) context.drawImage(this.source, sx, sy, sw, sh, dx, dy, dw, dh);
    return {
      frame: new Frame(canvas),
      to: (u, v) => [(u + x) * cos - (v + y) * sin + width / 2, (u + x) * sin + (v + y) * cos + height / 2],
      back: (u, v) => [(u - width / 2) * cos + (v - height / 2) * sin - x, (v - height / 2) * cos - (u - width / 2) * sin - y]
    };
  }

  /**
   * The image redrawn through a perspective, as a square of side STRAIGHT_SIZE. Good until the next call. What is outside
   * the image stays black, or with `stretch` takes the colour of the nearest edge: next to a board framed too tightly,
   * black is taken for a part of the pieces.
   */
  redraw(perspective: Projection, stretch: boolean): { image: Photo; back: Projection } {
    straight ??= screen();
    const size = STRAIGHT_SIZE;
    straight.canvas.width = straight.canvas.height = straight.canvas.videoWidth = straight.canvas.videoHeight = size;
    const { data, width, height } = this.pixels;
    const corners: Corners<Point> = [[0, 0], [width, 0], [width, height], [0, height]];
    const redrawn = corners.map(([x, y]) => perspective(x, y)) as Corners<Point>;
    const [a, b, c, d, e, f, g, h, i] = mappingMatrix(redrawn, corners);
    const out = straight.context.createImageData(size, size);
    const pixels = out.data;
    // Written without a function call or an array per pixel: that makes it several times faster
    for (let v = 0, o = 0; v < size; v++) {
      for (let u = 0; u < size; u++, o += 4) {
        pixels[o + 3] = 255;
        const w = g * u + h * v + i;
        let x = (a * u + b * v + c) / w;
        let y = (d * u + e * v + f) / w;
        if (stretch && w > 0) {
          x = Math.min(Math.max(x, 0), width - 1.01);
          y = Math.min(Math.max(y, 0), height - 1.01);
        }
        if (!(x >= 0 && y >= 0 && x < width - 1 && y < height - 1)) continue;
        const left = x | 0;
        const top = y | 0;
        const fx = x - left;
        const fy = y - top;
        const p = 4 * (top * width + left);
        const q = p + 4 * width;
        const nw = (1 - fx) * (1 - fy);
        const ne = fx * (1 - fy);
        const sw = (1 - fx) * fy;
        const se = fx * fy;
        pixels[o] = data[p]! * nw + data[p + 4]! * ne + data[q]! * sw + data[q + 4]! * se;
        pixels[o + 1] = data[p + 1]! * nw + data[p + 5]! * ne + data[q + 1]! * sw + data[q + 5]! * se;
        pixels[o + 2] = data[p + 2]! * nw + data[p + 6]! * ne + data[q + 2]! * sw + data[q + 6]! * se;
      }
    }
    straight.context.putImageData(out, 0, 0);
    return { image: straight.canvas, back: mapping(redrawn, corners) };
  }
}

/** How well the squares alternate in one colour channel. */
const alternation = ({ data, width, height }: ImageData, project: Projection, channel: number): number => {
  const level = (x: number, y: number): number => {
    const [u, v] = project(x, y).map(Math.round) as Point;
    return u < 0 || v < 0 || u >= width || v >= height ? Number.NaN : (data[4 * (v * width + u) + channel] ?? Number.NaN);
  };
  const median = (values: number[]): number => {
    const known = values.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
    return ((known[(known.length - 1) >> 1] ?? Number.NaN) + (known[known.length >> 1] ?? Number.NaN)) / 2;
  };
  // Around the edge of each square, where pieces hide the least
  const edge = [0.15, 0.5, 0.85];
  const squares = Array.from({ length: 64 }, (_, i) =>
    median(edge.flatMap((dx) => edge.map((dy) => (dx === 0.5 && dy === 0.5 ? Number.NaN : level((i % 8) + dx, Math.floor(i / 8) + dy)))))
  );
  // Against its neighbours only, as a lamp can light one side of the board more than the other
  const contrasts = squares.flatMap((value, i) => {
    const [x, y] = [i % 8, Math.floor(i / 8)];
    const around = median([x > 0 ? i - 1 : -1, x < 7 ? i + 1 : -1, y > 0 ? i - 8 : -1, y < 7 ? i + 8 : -1].map((n) => squares[n] ?? Number.NaN));
    const contrast = (x + y) % 2 === 0 ? value - around : around - value;
    return Number.isNaN(contrast) ? [] : [contrast];
  });
  if (contrasts.length < 32) return 0;
  const mean = contrasts.reduce((a, b) => a + b, 0) / contrasts.length;
  const spread = Math.sqrt(contrasts.reduce((a, b) => a + (b - mean) ** 2, 0) / contrasts.length);
  return mean / (spread + 1);
};

/**
 * How well light and dark squares alternate where the board is thought to be: near 1 and above when it is there,
 * around 0 when it is not, and negative when it is there but turned by a quarter, as a1 must be dark. Each colour is
 * tried, as an orange and a yellow square can be just as bright.
 */
export const checkerScore = (pixels: ImageData, corners: Corners<Point>): number => {
  const project = projection(corners);
  return [0, 1, 2].map((channel) => alternation(pixels, project, channel)).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
};
