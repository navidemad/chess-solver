import type { Corners, Point } from "@chesscam/recorder";

/** A perspective, as the nine numbers of its matrix, row by row. */
export type Matrix = readonly [number, number, number, number, number, number, number, number, number];

const apply = ([a, b, c, d, e, f, g, h, i]: Matrix, x: number, y: number): Point => {
  const w = g * x + h * y + i;
  return [(a * x + b * y + c) / w, (d * x + e * y + f) / w];
};

/** The perspective that takes the unit square, clockwise from its origin, to four points. */
const fromUnit = ([a8, h8, h1, a1]: Corners<Point>): Matrix => {
  const dx1 = h8[0] - h1[0];
  const dy1 = h8[1] - h1[1];
  const dx2 = a1[0] - h1[0];
  const dy2 = a1[1] - h1[1];
  const sx = a8[0] - h8[0] + h1[0] - a1[0];
  const sy = a8[1] - h8[1] + h1[1] - a1[1];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [
    h8[0] - a8[0] + g * h8[0], a1[0] - a8[0] + h * a1[0], a8[0],
    h8[1] - a8[1] + g * h8[1], a1[1] - a8[1] + h * a1[1], a8[1],
    g, h, 1
  ];
};

// Up to a factor, which a perspective ignores
const inverse = ([a, b, c, d, e, f, g, h, i]: Matrix): Matrix => [
  e * i - f * h, c * h - b * i, b * f - c * e,
  f * g - d * i, a * i - c * g, c * d - a * f,
  d * h - e * g, b * g - a * h, a * e - b * d
];

/** Maps a point of the board, in squares from a8's outer corner (x along the files, y down the ranks), to the image. */
export type Projection = (x: number, y: number) => Point;

/** The perspective that puts the board's corners (a8, h8, h1, a1) where the camera sees them. */
export const projection = (corners: Corners<Point>): Projection => {
  const matrix = fromUnit(corners);
  return (x, y) => apply(matrix, x / 8, y / 8);
};

const times = (a: Matrix, b: Matrix): Matrix => {
  const at = (row: number, column: number) =>
    [0, 1, 2].reduce((sum, k) => sum + (a[3 * row + k] ?? 0) * (b[3 * k + column] ?? 0), 0);
  return [at(0, 0), at(0, 1), at(0, 2), at(1, 0), at(1, 1), at(1, 2), at(2, 0), at(2, 1), at(2, 2)];
};

/** The perspective that moves four points onto four others, as a matrix. */
export const mappingMatrix = (from: Corners<Point>, to: Corners<Point>): Matrix => times(fromUnit(to), inverse(fromUnit(from)));

/** The perspective that moves four points onto four others. */
export const mapping = (from: Corners<Point>, to: Corners<Point>): Projection => {
  const matrix = mappingMatrix(from, to);
  return (x, y) => apply(matrix, x, y);
};

/** How far a phone sees, for the longer side of its image. Only the direction of the pieces is drawn from it: near is enough. */
const FOCAL = 1.2;
/** The camera is too close to straight above the board for its pieces to point anywhere, under this sine of the angle. */
const ABOVE = 0.1;

/**
 * Which way the pieces of a board point in the image: the angle from straight up, clockwise, in radians. It is 0 for a
 * camera held level, or straight above the board.
 */
export const leanOf = (corners: Corners<Point>, width: number, height: number): number => {
  const focal = FOCAL * Math.max(width, height);
  const seen = corners.map(([x, y]) => [(x - width / 2) / focal, (y - height / 2) / focal]) as unknown as Corners<Point>;
  // The sides of the board, and its middle, as the camera sees them in space
  const [ax, bx, cx, ay, by, cy, az, bz, cz] = fromUnit(seen);
  const size = Math.sqrt(Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz));
  const middle = [(ax + bx) / 2 + cx, (ay + by) / 2 + cy, (az + bz) / 2 + cz] as const;
  const normal = [(ay * bz - az * by) / size, (az * bx - ax * bz) / size, (ax * by - ay * bx) / size] as const;
  const depth = normal[0] * middle[0] + normal[1] * middle[1] + normal[2] * middle[2];
  const facing = Math.abs(depth) / (Math.hypot(...normal) * Math.hypot(...middle));
  if (Math.sqrt(Math.max(0, 1 - facing * facing)) < ABOVE) return 0;
  // Up is the side of the board where the camera is
  const up = (0.15 * -Math.sign(depth)) as number;
  const top = middle.map((m, k) => m + up * (normal[k] ?? 0)) as [number, number, number];
  return Math.atan2(top[0] / top[2] - middle[0] / middle[2], middle[1] / middle[2] - top[1] / top[2]);
};

/** How tall the board looks for its width: about 1 from above, under a half from low on the side. */
export const tallness = (corners: Corners<Point>): number => {
  const side = (axis: 0 | 1) => Math.max(...corners.map((c) => c[axis])) - Math.min(...corners.map((c) => c[axis]));
  return side(1) / side(0);
};

/**
 * The quarter turns that bring `corners` onto `reference`, both being the same board read with another side as rank 8,
 * or null when they are not the same place (a corner is off by more than a square and a half).
 */
export const turnsBetween = (corners: Corners<Point>, reference: Corners<Point>): number | null => {
  const limit = (1.5 / 8) * Math.hypot(reference[0][0] - reference[2][0], reference[0][1] - reference[2][1]);
  const off = (quarters: number) =>
    Math.max(...rotateCorners(corners, quarters).map(([x, y], i) => Math.hypot(x - (reference[i]?.[0] ?? 0), y - (reference[i]?.[1] ?? 0))));
  const best = [0, 1, 2, 3].reduce((a, b) => (off(b) < off(a) ? b : a));
  return off(best) <= limit ? best : null;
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

/** Where the number of an arrow goes, and how wide a square is there: on the piece to move, so as not to hide a short arrow. */
export const arrowStart = (project: Projection, uci: string): { point: Point; square: number } => {
  const [x, y] = centre(uci.slice(0, 2));
  const [left, right] = [project(x - 0.5, y), project(x + 0.5, y)];
  return { point: project(x, y), square: Math.hypot(right[0] - left[0], right[1] - left[1]) };
};

export const squareOutline = (project: Projection, square: string): Point[] => {
  const [x, y] = centre(square);
  return [project(x - 0.5, y - 0.5), project(x + 0.5, y - 0.5), project(x + 0.5, y + 0.5), project(x - 0.5, y + 0.5)];
};
