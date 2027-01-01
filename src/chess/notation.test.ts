import { START_FEN } from "@chesscam/recorder";
import { expect, it } from "vitest";
import { nextMoves } from "./notation";

it("tells our moves from the expected answers, as they are not ours to play", () => {
  const next = nextMoves(START_FEN, ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]);
  expect(next.map(({ number, french, ours }) => `${number} ${french} ${ours}`)).toEqual(["1 e4 true", "2 e5 false", "3 Cf3 true", "4 Cc6 false"]);
});

it("stops with the game", () => {
  const mateInOne = "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1";
  expect(nextMoves(mateInOne, ["a1a8"]).map((m) => m.french)).toEqual(["Ta8#"]);
});
