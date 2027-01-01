import type { Corners, Point } from "@chesscam/recorder";
import { describe, expect, it } from "vitest";
import { arrowOutline, projection, rotateCorners, steady } from "./geometry";

// A board seen at an angle: the far side is shorter
const CORNERS: Corners<Point> = [[300, 200], [700, 200], [900, 700], [100, 700]];
const near = ([x, y]: Point, [ex, ey]: Point) => {
  expect(x).toBeCloseTo(ex, 6);
  expect(y).toBeCloseTo(ey, 6);
};

describe("projection", () => {
  it("puts the board's corners on the corners seen", () => {
    const project = projection(CORNERS);
    near(project(0, 0), CORNERS[0]);
    near(project(8, 0), CORNERS[1]);
    near(project(8, 8), CORNERS[2]);
    near(project(0, 8), CORNERS[3]);
  });

  it("foreshortens: the middle of the board is nearer the far side in the image", () => {
    expect(projection(CORNERS)(4, 4)[1]).toBeLessThan(450);
  });

  it("works on a board seen from straight above, where there is no perspective", () => {
    near(projection([[0, 0], [80, 0], [80, 80], [0, 80]])(4, 2), [40, 20]);
  });
});

describe("arrowOutline", () => {
  it("points at the centre of the square to play to", () => {
    const project = projection(CORNERS);
    near(arrowOutline(project, "e2e4", 0.3)[3] as Point, project(4.5, 4.5));
  });
});

describe("rotateCorners", () => {
  it("turns with the squares: a1's corner becomes a8's", () => {
    expect(rotateCorners(CORNERS, 1)[0]).toEqual(CORNERS[3]);
    expect(rotateCorners(CORNERS, 4)).toEqual(CORNERS);
  });
});

describe("steady", () => {
  const shifted = (by: number) => CORNERS.map(([x, y]) => [x + by, y]) as Corners<Point>;
  it("damps the trembling of the reads", () => {
    expect(steady(CORNERS, shifted(9))[0][0]).toBeCloseTo(303, 6);
  });
  it("does not drag behind when the camera moves", () => {
    expect(steady(CORNERS, shifted(200))).toEqual(shifted(200));
  });
});
