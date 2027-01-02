import type { Corners, Point, Roi } from "@chesscam/recorder";
import { mapping, type Projection, rotateCorners, tallness } from "./geometry";

/** How a board is cut out of the image: the room left around it, and a shift, all as parts of the board's size. */
export interface Framing {
  pad: number;
  dx: number;
  dy: number;
  /** Whether the image is first straightened (see `straighten`). */
  straight: boolean;
}

/** Every board is read in turn in this many ways. */
export const FRAMING_COUNT = 12;
const PLAIN: readonly Framing[] = (
  [
    [0.15, 0, 0], [0.08, 0, 0], [0.22, 0, 0], [0.15, 0.06, 0], [0.22, -0.06, 0], [0.22, 0, 0.06],
    [0.08, 0.04, 0], [0.15, -0.06, 0], [0.3, 0, 0], [0.08, -0.04, 0], [0.22, 0.06, 0], [0.15, 0, 0.06]
  ] as const
).map(([pad, dx, dy]) => ({ pad, dx, dy, straight: false }));
const MIXED = PLAIN.slice(0, FRAMING_COUNT / 2).flatMap((framing, i): Framing[] => [
  framing,
  { pad: [0.15, 0.08, 0.22][i % 3] ?? 0.15, dx: i < 3 ? 0 : 0.03, dy: 0, straight: true }
]);
/** Under this tallness, a board is seen from the side. */
const SIDE = 0.6;

/**
 * The model changes its mind about a hard square with the framing, far more than from one image to the next, so these
 * are read in turn and averaged. From the side, half are straightened, which halves the mistakes. From higher up that
 * would only make the pieces lean.
 */
export const framingsFor = (corners: Corners<Point>): readonly Framing[] => (tallness(corners) < SIDE ? MIXED : PLAIN);

const box = (corners: Corners<Point>): Roi => {
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

/** The part of the image to read for a board, with more room above it for the tall pieces. */
export const cropAround = (corners: Corners<Point>, { pad, dx, dy }: Omit<Framing, "straight">): Roi => {
  const { x, y, width, height } = box(corners);
  const above = Math.max(pad * height, 0.25 * width);
  return {
    x: x + (dx - pad) * width,
    y: y + dy * height - above,
    width: width * (1 + 2 * pad),
    height: height * (1 + pad) + above
  };
};

/** Under this tallness, the far pieces are too near the horizon: making up for the perspective would smear them. */
const LOW = 0.45;
export const isLow = (corners: Corners<Point>): boolean => tallness(corners) <= LOW;

/**
 * The perspective that redraws the board seen from the side as a player would see it, in a square image of side `size`.
 * From very low, the image is only turned level.
 */
export const straighten = (corners: Corners<Point>, { pad, dx }: Framing, size: number): Projection => {
  // From the corner nearest the top left of the image, whichever square it is
  const height = (c: Corners<Point>) => c[0][1] + c[1][1] - c[2][1] - c[3][1];
  const turned = [0, 1, 2, 3].map((q) => rotateCorners(corners, q)).reduce((a, b) => (height(b) < height(a) ? b : a));
  const shift = dx * size;
  if (!isLow(corners)) {
    const [left, right, top, bottom] = [pad * size + shift, (1 - pad) * size + shift, 0.3 * size, 0.92 * size];
    const inset = 0.18 * (right - left);
    return mapping(turned, [[left + inset, top], [right - inset, top], [right, bottom], [left, bottom]]);
  }
  const [a, b, c, d] = turned;
  const angle = -Math.atan2(b[1] - a[1] + c[1] - d[1], b[0] - a[0] + c[0] - d[0]);
  const level = ([x, y]: Point): Point => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  const crop = cropAround(corners.map(level) as Corners<Point>, { pad, dx, dy: 0 });
  return (x, y) => {
    const [u, v] = level([x, y]);
    return [((u - crop.x) / crop.width) * size, ((v - crop.y) / crop.height) * size];
  };
};
