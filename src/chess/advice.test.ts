import { describe, expect, it } from "vitest";
import type { Line } from "../engine/uci";
import { adviseOn, reasonsFor } from "./advice";

const GAME = "r3r1k1/5ppp/p1pb4/5b1n/1P1PNNq1/P3P1P1/2Q2P1P/R1B2RK1 w - - 0 1";
const line = (rank: number, move: string, cp: number): Line => ({ rank, depth: 20, score: { type: "cp", value: cp }, moves: [move] });

describe("reasonsFor", () => {
  it("sees a pawn that attacks the queen", () => {
    expect(reasonsFor(GAME, "f2f3")).toEqual(["Attaque la dame"]);
  });
  it("names what is taken", () => {
    expect(reasonsFor(GAME, "e4d6")[0]).toBe("Prend le fou");
  });
  it("sees a fork with check", () => {
    expect(reasonsFor("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1", "b5c7")).toEqual(["Fourchette : le roi et la tour"]);
    expect(reasonsFor("r5k1/8/4q3/1N6/8/8/8/6K1 w - - 0 1", "b5c7")).toEqual(["Fourchette : la dame et la tour"]);
  });
  it("says a plain check", () => {
    expect(reasonsFor("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "a1a8")).toEqual(["Échec"]);
  });
  it("does not call an attack on a defended piece of the same worth a threat", () => {
    expect(reasonsFor("6k1/5p2/4b3/8/8/8/8/5BK1 w - - 0 1", "f1h3")).toEqual([]);
  });
  it("tells mate, castling and a pawn taken in passing", () => {
    expect(reasonsFor("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8")).toEqual(["Échec et mat"]);
    expect(reasonsFor("4k3/8/8/8/8/8/8/4K2R w K - 0 1", "e1g1")).toEqual(["Roque"]);
    expect(reasonsFor("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "e5d6")).toEqual(["Prend en passant"]);
  });
});

describe("adviseOn", () => {
  it("warns that only one move is good", () => {
    expect(adviseOn(GAME, [line(1, "f2f3", 200), line(2, "h2h3", 10), line(3, "f4h5", -20)]).map((a) => a.quality)).toEqual(["only", "blunder", "blunder"]);
  });
  it("counts from the side to move: a higher score is worse for Black", () => {
    const black = GAME.replace(" w ", " b ");
    expect(adviseOn(black, [line(1, "f5e4", -60), line(2, "h5f4", -55), line(3, "d6f4", 40)]).map((a) => a.quality)).toEqual(["best", "excellent", "inaccuracy"]);
  });
  it("does not call a move bad when the game stays won", () => {
    expect(adviseOn(GAME, [line(1, "f2f3", 1500), line(2, "h2h3", 1100)])[1]?.quality).toBe("excellent");
  });
});
