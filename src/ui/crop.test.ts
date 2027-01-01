import type { Corners, Point } from "@chesscam/recorder";
import { describe, expect, it } from "vitest";
import { closeUp, isCut } from "./crop";

const PHONE = { width: 375, height: 480 };
const BOARD: Corners<Point> = [[700, 300], [1100, 300], [1150, 600], [650, 600]];

describe("closeUp", () => {
  it("makes a small board fill the width of the phone, without cutting it", () => {
    const { x, width, height } = closeUp({ width: 1600, height: 1200 }, PHONE, BOARD);
    expect(500 / width).toBeGreaterThan(0.85);
    expect(x).toBeLessThan(650);
    expect(x + width).toBeGreaterThan(1150);
    // Same shape as the screen, or the arrows would not lie on the board
    expect(width / height).toBeCloseTo(PHONE.width / PHONE.height, 6);
  });
  it("does not shrink a photo already framed tightly, to show nothing around it", () => {
    const tight = { width: 1455, height: 1600 };
    const { x, width } = closeUp(tight, PHONE, [[32, 95], [1250, 196], [1513, 1425], [30, 1459]]);
    expect([x, width]).toEqual([0, 1455]);
  });
  it("shows the whole image when there is no board to look at", () => {
    const { x, width } = closeUp({ width: 1920, height: 1080 }, PHONE, null);
    expect([x, width]).toEqual([0, 1920]);
  });
});

describe("isCut", () => {
  it("warns when a corner of the board is out of the photo, not when it only touches the edge", () => {
    expect(isCut({ width: 1100, height: 700 }, BOARD)).toBe(true);
    expect(isCut({ width: 1145, height: 700 }, BOARD)).toBe(false);
  });
});
