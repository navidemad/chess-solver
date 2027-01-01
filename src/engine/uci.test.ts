import { START_FEN } from "@chesscam/recorder";
import { describe, expect, it } from "vitest";
import { toFrench } from "../chess/notation";
import { formatScore, type Line, lineSets, parseInfo, whiteShare } from "./uci";

describe("parseInfo", () => {
  const text = "info depth 12 seldepth 18 multipv 2 score cp 35 nodes 9 nps 9 time 1 pv e7e5 g1f3";
  it("turns the score to White's side when Black is to move, or the bar would lean the wrong way", () => {
    expect(parseInfo(text, "b")).toEqual({ rank: 2, depth: 12, score: { type: "cp", value: -35 }, moves: ["e7e5", "g1f3"] });
  });
  it("skips scores that are only bounds", () => {
    expect(parseInfo(text.replace("cp 35", "cp 35 lowerbound"), "w")).toBeNull();
  });
});

describe("scores", () => {
  it("are written the French way", () => {
    expect(formatScore({ type: "cp", value: 42 })).toBe("+0,4");
    expect(formatScore({ type: "cp", value: -123 })).toBe("−1,2");
    expect(formatScore({ type: "cp", value: -3 })).toBe("0,0");
    expect(formatScore({ type: "mate", value: -3 })).toBe("Mat en 3");
  });
  it("fill the bar for the side that mates", () => {
    expect(whiteShare({ type: "mate", value: -2 })).toBe(0);
    expect(whiteShare({ type: "cp", value: 0 })).toBe(0.5);
  });
});

describe("toFrench", () => {
  it("translates pieces but not files", () => {
    expect(toFrench(START_FEN, ["g1f3", "b8c6", "b2b3"])).toEqual(["Cf3", "Cc6", "b3"]);
  });
  it("stops at an illegal move rather than inventing notation", () => {
    expect(toFrench(START_FEN, ["e2e4", "e2e4"])).toEqual(["e4"]);
  });
});

describe("lineSets", () => {
  const line = (rank: number, move: string): Line => ({ rank, depth: 1, score: { type: "cp", value: 0 }, moves: [move] });
  const firsts = (lines: Line[] | null) => lines?.map(({ moves }) => moves[0]) ?? null;

  it("never shows the same move twice when the best moves change places", () => {
    const add = lineSets();
    for (const [rank, move] of [[1, "e2e4"], [2, "d2d4"], [3, "g1f3"]] as const) add(line(rank, move));
    // d4 is now best: until the next depth is whole, the previous set stays
    expect(firsts(add(line(1, "d2d4")))).toBeNull();
    expect(firsts(add(line(2, "e2e4")))).toBeNull();
    expect(firsts(add(line(3, "g1f3")))).toEqual(["d2d4", "e2e4", "g1f3"]);
  });

  it("does not list the other moves twice when the engine sends them again without the best one", () => {
    const add = lineSets();
    for (const [rank, move] of [[1, "e2e4"], [2, "d2d4"], [3, "g1f3"]] as const) add(line(rank, move));
    expect(firsts(add(line(2, "d2d4")))).toBeNull();
    expect(firsts(add(line(3, "g1f3")))).toBeNull();
    // The next whole set is still three moves long
    for (const [rank, move] of [[1, "e2e4"], [2, "d2d4"]] as const) expect(firsts(add(line(rank, move)))).toBeNull();
    expect(firsts(add(line(3, "g1f3")))).toEqual(["e2e4", "d2d4", "g1f3"]);
  });

  it("does not wait for a third line when only one move is legal", () => {
    const add = lineSets();
    add(line(1, "a1a2"));
    expect(firsts(add(line(1, "a1a2")))).toEqual(["a1a2"]);
  });
});
