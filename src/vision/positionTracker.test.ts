import { START_FEN } from "@chesscam/recorder";
import { describe, expect, it } from "vitest";
import { type Squares, squareIndex, squaresOf, START_SQUARES } from "../chess/board";
import { FRAMINGS } from "./framing";
import { PositionTracker } from "./positionTracker";
import { type Probabilities, readBoard, rotate } from "./reading";

const LABELS = "bknpqrBKNPQR.";
const seen = (squares: Squares, sure = 0.97): Probabilities =>
  squares.map((piece) => [...LABELS].map((l) => (l === piece ? sure : (1 - sure) / 12)));
const put = (squares: Squares, changes: Record<string, string>): Squares => {
  const out = [...squares];
  for (const [square, piece] of Object.entries(changes)) out[squareIndex(square)] = piece;
  return out;
};
const show = (tracker: PositionTracker, squares: Squares, times: number) => {
  for (let i = 0; i < times; i++) tracker.push(seen(squares));
};
const E4 = put(START_SQUARES, { e2: ".", e4: "P" });

describe("readBoard", () => {
  it("keeps one king a side when the model prefers a queen on the king's square", () => {
    const probabilities = seen(START_SQUARES).map((p) => [...p]);
    const e1 = probabilities[squareIndex("e1")] as number[];
    e1[LABELS.indexOf("Q")] = 0.55;
    e1[LABELS.indexOf("K")] = 0.42;
    expect(readBoard(probabilities).squares).toEqual(START_SQUARES);
  });

  it("never reads a pawn on a back rank, which no game allows", () => {
    const probabilities = seen(START_SQUARES).map((p) => [...p]);
    const c1 = probabilities[squareIndex("c1")] as number[];
    c1[LABELS.indexOf("P")] = 0.6;
    c1[LABELS.indexOf("B")] = 0.38;
    expect(readBoard(probabilities).squares[squareIndex("c1")]).toBe("B");
  });

  const doubt = (square: string, likely: Record<string, number>) => {
    const probabilities = seen(START_SQUARES).map((p) => [...p]);
    for (const [piece, p] of Object.entries(likely)) (probabilities[squareIndex(square)] as number[])[LABELS.indexOf(piece)] = p;
    return readBoard(probabilities).squares[squareIndex(square)];
  };

  it("reads a doubtful second queen as the pawn it most often is, from low on the side", () => {
    expect(doubt("e7", { q: 0.55, p: 0.4 })).toBe("p");
  });

  it("still believes in a promoted queen that is plain to see", () => {
    expect(doubt("e5", { ".": 0.01, q: 0.97 })).toBe("q");
  });
});

describe("rotate", () => {
  it("turns clockwise, a1 going to a8", () => {
    const board = put(Array(64).fill("."), { a1: "R" });
    expect(rotate(board, 1)[squareIndex("a8")]).toBe("R");
    expect(rotate(board, 2)[squareIndex("h8")]).toBe("R");
    expect(rotate(board, 4)).toEqual(board);
  });
});

describe("PositionTracker", () => {
  it("follows a game and whose turn it is", () => {
    const tracker = new PositionTracker();
    show(tracker, START_SQUARES, FRAMINGS.length);
    expect(tracker.current?.fen).toBe(START_FEN);
    show(tracker, E4, 8);
    expect(tracker.current?.fen.split(" ")[1]).toBe("b");
  });

  it("gives no advice on the first framings alone, as they can agree on a mistake", () => {
    const tracker = new PositionTracker();
    for (let i = 0; i < 4; i++) tracker.push(seen(put(START_SQUARES, { c1: "N" }), 0.6));
    expect(tracker.current).toBeNull();
    show(tracker, START_SQUARES, FRAMINGS.length - 4);
    expect(tracker.current?.fen).toBe(START_FEN);
  });

  describe("with a bishop that could be a pawn", () => {
    const hesitating = (square: string, bishop: number, pawn: number, board = put(START_SQUARES, { c8: ".", f7: "." })) =>
      seen(board).map((p, i) => (i === squareIndex(square) ? [...LABELS].map((l) => (l === "b" ? bishop : l === "p" ? pawn : 0.01)) : p));
    const repeat = (tracker: PositionTracker, read: Probabilities, times: number) => {
      for (let i = 0; i < times; i++) tracker.push(read);
    };

    it("puts right a first reading that was a mistake, or the advice would stay wrong", () => {
      const tracker = new PositionTracker();
      repeat(tracker, hesitating("f5", 0.3, 0.45), 12);
      expect(tracker.current?.fen).toContain("/5p2/");
      expect(tracker.isUnsettled).toBe(true);
      repeat(tracker, hesitating("f5", 0.5, 0.3), 48);
      expect(tracker.current?.fen).toContain("/5b2/");
    });

    it("does not change its mind on a few reads, which would change the advice with nothing moved", () => {
      const tracker = new PositionTracker();
      repeat(tracker, hesitating("f5", 0.5, 0.35), 40);
      const first = tracker.current?.fen;
      repeat(tracker, hesitating("f5", 0.35, 0.5), 20);
      expect(tracker.current?.fen).toBe(first);
      // The doubt still shows
      expect(tracker.current?.confidence[squareIndex("f5")]).toBeLessThan(0.5);
    });

    it("remembers what the piece is once it has moved", () => {
      const tracker = new PositionTracker();
      show(tracker, put(START_SQUARES, { c8: ".", f7: ".", f5: "b", e2: ".", e4: "P" }), 60);
      tracker.setTurn("b");
      // Where it lands, it looks more like a pawn: no move does that
      repeat(tracker, hesitating("g6", 0.35, 0.5, put(START_SQUARES, { c8: ".", f7: ".", e2: ".", e4: "P" })), 60);
      expect(tracker.current?.fen.split(" ").slice(0, 2)).toEqual(["rn1qkbnr/ppppp1pp/6b1/8/4P3/8/PPPP1PPP/RNBQKBNR", "w"]);
    });

    it("takes the user's word for good, and no longer asks to check", () => {
      const tracker = new PositionTracker();
      repeat(tracker, hesitating("f5", 0.45, 0.4), 12);
      tracker.correct(squaresOf(tracker.current?.fen ?? ""), "w");
      repeat(tracker, hesitating("f5", 0.3, 0.55), 100);
      expect(tracker.current?.fen).toContain("/5b2/");
      expect(tracker.current?.confidence[squareIndex("f5")]).toBe(1);
      expect(tracker.isUnsettled).toBe(false);
    });
  });

  it("ignores a hand passing over the board", () => {
    const tracker = new PositionTracker();
    show(tracker, START_SQUARES, FRAMINGS.length);
    show(tracker, put(START_SQUARES, { d1: ".", e1: "K", f1: ".", g1: "." }), 4);
    show(tracker, START_SQUARES, FRAMINGS.length);
    expect(tracker.current?.fen).toBe(START_FEN);
  });

  it("accepts a new position set up on the board, once it lasts", () => {
    const tracker = new PositionTracker();
    show(tracker, START_SQUARES, FRAMINGS.length);
    const endgame = squaresOf("4k3/8/8/8/8/8/4P3/4K3");
    show(tracker, endgame, 15);
    expect(tracker.current?.fen).toContain("4k3/8/8/8/8/8/4P3/4K3 w");
  });

  it("does not undo the user's correction while the model repeats its mistake", () => {
    const tracker = new PositionTracker();
    const misread = put(START_SQUARES, { c1: "Q" });
    show(tracker, misread, FRAMINGS.length);
    tracker.correct(START_SQUARES, "w");
    show(tracker, misread, 20);
    expect(tracker.current?.fen).toBe(START_FEN);
    // and the corrected square still follows the game once its piece has moved
    show(tracker, put(misread, { d2: ".", d4: "P" }), 8);
    show(tracker, put(misread, { d2: ".", d4: "P", d7: ".", d5: "p" }), 8);
    show(tracker, put(START_SQUARES, { d2: ".", d4: "P", d7: ".", d5: "p", c1: ".", f4: "B" }), 8);
    expect(tracker.current?.fen.split(" ")[0]).toBe("rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR");
  });

  it("keeps an impossible photo for the user to correct, and says why", () => {
    const tracker = new PositionTracker();
    tracker.readOnce([seen(squaresOf("k7/8/8/PPPPPPPP/P7/8/8/K7"))]);
    expect(tracker.problem).toBe("too-many");
    expect(tracker.current?.fen).toContain("PPPPPPPP/P7");
  });

  it("does not turn the next board because the last one was", () => {
    const tracker = new PositionTracker();
    tracker.rotation = 2;
    tracker.reset();
    tracker.readOnce([seen(START_SQUARES)]);
    expect(tracker.current?.fen).toBe(START_FEN);
  });

  it("settles a square the model reads differently with each framing", () => {
    const tracker = new PositionTracker();
    const pawn = put(START_SQUARES, { c8: "." , f5: "p" });
    const bishop = put(START_SQUARES, { c8: ".", f5: "b" });
    // Wrong one time in three, and never twice in a row at the same place
    const reads = Array.from({ length: 24 }, (_, i) => seen(i % 3 === 0 ? pawn : bishop, i % 3 === 0 ? 0.9 : 0.75));
    for (const read of reads) tracker.push(read);
    expect(tracker.current?.fen).toContain("/5b2/");
  });

  it("sees a move within six reads even after a long wait, or the arrow would lag behind the game", () => {
    const tracker = new PositionTracker();
    show(tracker, START_SQUARES, 40);
    show(tracker, E4, 6);
    expect(tracker.current?.fen.split(" ")[1]).toBe("b");
  });
});
