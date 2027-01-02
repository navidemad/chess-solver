import type { Corners, Point } from "@chesscam/recorder";
import { describe, expect, it } from "vitest";
import { type Aligned, Place } from "./boardReader";
import { checkerScore } from "./frame";
import { FRAMING_COUNT, framingsFor, straighten } from "./framing";
import { rotateCorners } from "./geometry";

const SIZE = 160;
const BOARD: Corners<Point> = [[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]];
/** A board seen from above, a8 at the top left, in the colours given for its light and dark squares. */
const picture = (light: number[], dark: number[]): ImageData => {
  const data = new Uint8ClampedArray(4 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [x, y] = [Math.floor(((i % SIZE) * 8) / SIZE), Math.floor((Math.floor(i / SIZE) * 8) / SIZE)];
    data.set([...((x + y) % 2 === 0 ? light : dark), 255], 4 * i);
  }
  return { data, width: SIZE, height: SIZE, colorSpace: "srgb" } as ImageData;
};
const PLAIN = picture([230, 220, 200], [90, 60, 40]);

describe("checkerScore", () => {
  it("tells a board from a board turned by a quarter, where a1 would be light", () => {
    expect(checkerScore(PLAIN, BOARD)).toBeGreaterThan(1);
    expect(checkerScore(PLAIN, rotateCorners(BOARD, 1))).toBeLessThan(-1);
  });
  it("sees squares of the same brightness but of another colour", () => {
    expect(Math.abs(checkerScore(picture([200, 100, 60], [100, 200, 60]), BOARD))).toBeGreaterThan(1);
  });
  it("finds nothing on a plain table", () => {
    expect(checkerScore(picture([120, 90, 60], [120, 90, 60]), BOARD)).toBe(0);
  });
});

describe("Place", () => {
  const vote = (turns: number, weight = 1): Aligned => ({ corners: BOARD, probabilities: [], turns, weight });
  it("follows most reads on which side is White's, not the first one", () => {
    const place = new Place(BOARD, 0);
    for (const turns of [2, 0, 0]) place.vote(vote(turns));
    expect(place.turns).toBe(0);
  });
  it("never turns the board so that a1 is light, whatever the model says", () => {
    const place = new Place(BOARD, 2);
    for (const turns of [1, 1, 1, 2]) place.vote(vote(turns));
    expect(place.turns).toBe(2);
  });
});

describe("framingsFor", () => {
  const LOW: Corners<Point> = [[300, 400], [700, 400], [900, 700], [100, 700]];
  it("straightens only boards seen from the side, as from above it makes the pieces lean", () => {
    expect(framingsFor(BOARD).some((f) => f.straight)).toBe(false);
    expect(framingsFor(LOW).some((f) => f.straight)).toBe(true);
  });
  it("gives as many reads to both, which the first advice waits for", () => {
    for (const corners of [BOARD, LOW]) expect(framingsFor(corners)).toHaveLength(FRAMING_COUNT);
  });
});

describe("straighten", () => {
  const framing = { pad: 0.15, dx: 0, dy: 0, straight: true };
  it("keeps the whole board in the image, with room above for the tall pieces", () => {
    // From the side, then from very low, where the board is only levelled
    for (const corners of [[[300, 200], [700, 260], [820, 700], [100, 560]], [[300, 400], [900, 420], [1100, 560], [100, 540]]] as Corners<Point>[]) {
      const redraw = straighten(corners, framing, 640);
      for (const [x, y] of corners.map((c) => redraw(...c))) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(640);
        expect(y).toBeGreaterThan(0.15 * 640);
        expect(y).toBeLessThan(640);
      }
    }
  });
});
