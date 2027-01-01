import { START_FEN } from "@chesscam/recorder";
import { describe, expect, it } from "vitest";
import { fenFor, findProblem, followMoves, makeFen, passTurn, placement, type Squares, squareIndex, squaresOf, START_SQUARES } from "./board";

const moved = (squares: Squares, ...moves: [string, string][]): Squares => {
  const out = [...squares];
  for (const [from, to] of moves) {
    out[squareIndex(to)] = out[squareIndex(from)] ?? ".";
    out[squareIndex(from)] = ".";
  }
  return out;
};

describe("positions", () => {
  it("writes the start position exactly as the rules do, castling included", () => {
    expect(makeFen(START_SQUARES, "w")).toBe(START_FEN);
    expect(squaresOf(START_FEN)).toEqual(START_SQUARES);
  });

  it("gives no castling right to a king that has left home, or the engine would suggest an illegal castling", () => {
    expect(makeFen(moved(START_SQUARES, ["e1", "e3"]), "w").split(" ")[2]).toBe("kq");
  });

  it("refuses positions that could crash the engine", () => {
    expect(findProblem(makeFen(squaresOf("8/8/8/8/8/8/8/K7"), "w"))).toBe("kings");
    expect(findProblem(makeFen(squaresOf("k6P/8/8/8/8/8/8/K7"), "w"))).toBe("pawns-on-backrank");
    expect(findProblem(makeFen(squaresOf("k7/8/8/PPPPPPPP/P7/8/8/K7"), "w"))).toBe("too-many");
  });

  it("gives the move to the side in check, as the other could take the king", () => {
    const { fen, problem } = fenFor(squaresOf("4k3/8/8/8/8/8/8/K3R3"), "w");
    expect(problem).toBeNull();
    expect(fen.split(" ")[1]).toBe("b");
    expect(passTurn(fen)).toBeNull();
  });
});

describe("followMoves", () => {
  it("passes the turn after a move", () => {
    expect(followMoves(START_FEN, moved(START_SQUARES, ["e2", "e4"]))?.split(" ")[1]).toBe("b");
  });

  it("finds two moves played between two reads", () => {
    const fen = followMoves(START_FEN, moved(START_SQUARES, ["e2", "e4"], ["e7", "e5"]));
    expect(fen?.split(" ")[1]).toBe("w");
  });

  it("puts the side to move right when the other side plays", () => {
    const wrong = START_FEN.replace(" w ", " b ");
    expect(followMoves(wrong, moved(START_SQUARES, ["g1", "f3"]))?.split(" ")[1]).toBe("b");
  });

  it("remembers that a king has moved even once it is back home", () => {
    let fen = "4k3/8/8/8/8/8/8/4K2R w K - 0 1";
    for (const [from, to] of [["e1", "e2"], ["e8", "e7"], ["e2", "e1"]] as const) {
      fen = followMoves(fen, moved(squaresOf(fen), [from, to])) ?? "lost";
    }
    expect(fen.split(" ").slice(0, 3)).toEqual(["8/4k3/8/8/8/8/8/4K2R", "b", "-"]);
  });

  it("follows castling, where two pieces move at once", () => {
    const fen = "4k3/8/8/8/8/8/8/4K2R w K - 0 1";
    expect(followMoves(fen, moved(squaresOf(fen), ["e1", "g1"], ["h1", "f1"]))?.split(" ")[1]).toBe("b");
  });

  it("does not explain a piece that vanished, which is a hand over the board or a misread", () => {
    const squares = [...START_SQUARES];
    squares[squareIndex("d1")] = ".";
    expect(followMoves(START_FEN, squares)).toBeNull();
    expect(placement(squares)).toContain("RNB1KBNR");
  });
});
