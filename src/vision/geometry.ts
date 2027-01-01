import type { Corners, Point, Roi } from "@chesscam/recorder";

/** Maps a point of the board, in squares from a8's outer corner (x along the files, y down the ranks), to the image. */
export type Projection = (x: number, y: number) => Point;

/** The perspective that puts the board's corners (a8, h8, h1, a1) where the camera sees them. */
export const projection = ([a8, h8, h1, a1]: Corners<Point>): Projection => {
  const dx1 = h8[0] - h1[0];
  const dy1 = h8[1] - h1[1];
  const dx2 = a1[0] - h1[0];
  const dy2 = a1[1] - h1[1];
  const sx = a8[0] - h8[0] + h1[0] - a1[0];
  const sy = a8[1] - h8[1] + h1[1] - a1[1];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return (x, y) => {
    const u = x / 8;
    const v = y / 8;
    const w = g * u + h * v + 1;
    return [
      ((h8[0] - a8[0] + g * h8[0]) * u + (a1[0] - a8[0] + h * a1[0]) * v + a8[0]) / w,
      ((h8[1] - a8[1] + g * h8[1]) * u + (a1[1] - a8[1] + h * a1[1]) * v + a8[1]) / w
    ];
  };
};

/** The corners once the board is turned `quarters` quarter turns clockwise, as `rotate` does to the squares. */
export const rotateCorners = (corners: Corners<Point>, quarters: number): Corners<Point> => {
  const at = (i: number) => corners[(((i - quarters) % 4) + 4) % 4] as Point;
  return [at(0), at(1), at(2), at(3)];
};

/**
 * Steadies the outline between two reads, as each places the corners a little differently. When the camera has really
 * moved (by more than about half a square), the new corners are taken as they are.
 */
export const steady = (before: Corners<Point> | null, now: Corners<Point>): Corners<Point> => {
  if (before === null) return now;
  const square = Math.hypot(now[0][0] - now[2][0], now[0][1] - now[2][1]) / (8 * Math.SQRT2);
  if (now.some(([x, y], i) => Math.hypot(x - (before[i]?.[0] ?? 0), y - (before[i]?.[1] ?? 0)) > square / 2)) return now;
  return averageCorners([before, before, now]);
};

export const averageCorners = (all: readonly Corners<Point>[]): Corners<Point> => {
  const at = (i: 0 | 1 | 2 | 3): Point => [
    all.reduce((sum, corners) => sum + corners[i][0], 0) / all.length,
    all.reduce((sum, corners) => sum + corners[i][1], 0) / all.length
  ];
  return [at(0), at(1), at(2), at(3)];
};

const centre = (square: string): Point => ["abcdefgh".indexOf(square.charAt(0)) + 0.5, 8.5 - Number(square.charAt(1))];

/** An arrow lying on the board from one square to another, as the outline to draw in the image. */
export const arrowOutline = (project: Projection, uci: string, width: number): Point[] => {
  const [x1, y1] = centre(uci.slice(0, 2));
  const [x2, y2] = centre(uci.slice(2, 4));
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  const at = (along: number, across: number) => project(x1 + ux * along - uy * across, y1 + uy * along + ux * across);
  const half = width / 2;
  const neck = length - 2 * width;
  return [at(0.25, half), at(neck, half), at(neck, 2.6 * half), at(length, 0), at(neck, -2.6 * half), at(neck, -half), at(0.25, -half)];
};

export const squareOutline = (project: Projection, square: string): Point[] => {
  const [x, y] = centre(square);
  return [project(x - 0.5, y - 0.5), project(x + 0.5, y - 0.5), project(x + 0.5, y + 0.5), project(x - 0.5, y + 0.5)];
};

/** How a board is cut out of the image: the room left around it, and a shift, all as parts of the board's size. */
export interface Framing {
  pad: number;
  dx: number;
  dy: number;
}

/**
 * The model changes its mind about a hard square with the framing, far more than from one image to the next. Averaging
 * these twelve reads best on real photos; two neighbours in the list differ as much as they can.
 */
export const FRAMINGS: readonly Framing[] = [[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06]].flatMap(([dx = 0, dy = 0]) =>
  [0.15, 0.08, 0.22].map((pad) => ({ pad, dx, dy }))
);

/** The part of the image to read for a board, with more room above it for the tall pieces. */
export const cropAround = (corners: Corners<Point>, { pad, dx, dy }: Framing): Roi => {
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const above = Math.max(pad * height, 0.25 * width);
  return {
    x: left + (dx - pad) * width,
    y: top + dy * height - above,
    width: width * (1 + 2 * pad),
    height: height * (1 + pad) + above
  };
};
