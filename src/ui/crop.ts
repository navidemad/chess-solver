import type { Corners, Point } from "@chesscam/recorder";

export interface Size {
  width: number;
  height: number;
}
/** The part of an image to show, in its pixels. */
export interface Window extends Size {
  x: number;
  y: number;
}

/** Room kept around the board, as parts of its size. There is more above, where the far pieces stand out. */
const MARGIN = 0.06;
const ABOVE = 0.14;
/** The corners are placed this roughly, as a part of the image. */
const CUT = 0.01;

/** A window of the screen's shape, centred on a box and holding all of it. */
const around = (box: Window, screen: Size): Window => {
  const scale = Math.max(box.width / screen.width, box.height / screen.height);
  const [width, height] = [screen.width * scale, screen.height * scale];
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
};

/** Slides a window back over the image, where it can be filled. */
const slide = (at: number, length: number, limit: number): number =>
  length >= limit ? (limit - length) / 2 : Math.min(Math.max(at, 0), limit - length);

/**
 * Shows a still image from as close as the board allows, so that it is as large as the phone can make it. Without a
 * board, shows it whole.
 */
export const closeUp = (image: Size, screen: Size, corners: Corners<Point> | null): Window => {
  const whole = { x: 0, y: 0, ...image };
  if (corners === null) return around(whole, screen);
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [left, top, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const [w, h] = [right - left, bottom - top];
  // No further than the image: there is nothing to show there
  const [x, y] = [Math.max(0, left - MARGIN * w), Math.max(0, top - ABOVE * h)];
  const [width, height] = [Math.min(image.width, right + MARGIN * w) - x, Math.min(image.height, bottom + MARGIN * h) - y];
  const shown = around({ x, y, width, height }, screen);
  return { ...shown, x: slide(shown.x, shown.width, image.width), y: slide(shown.y, shown.height, image.height) };
};

/** Whether a part of the board is out of the image, and its pieces with it. */
export const isCut = ({ width, height }: Size, corners: Corners<Point>): boolean =>
  corners.some(([x, y]) => x < -CUT * width || y < -CUT * height || x > (1 + CUT) * width || y > (1 + CUT) * height);

/** Whether White's side is the one at the bottom of the image. */
export const whiteBelow = ([a8, h8, h1, a1]: Corners<Point>): boolean => h1[1] + a1[1] >= a8[1] + h8[1];
