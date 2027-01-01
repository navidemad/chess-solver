import type { Squares } from "../chess/board";

/** For each square from a1 to h8, the probability of each label. */
export type Probabilities = readonly (readonly number[])[];

// The recorder's label order
const LABELS = ["b", "k", "n", "p", "q", "r", "B", "K", "N", "P", "Q", "R", "."];

export interface Reading {
  squares: Squares;
  /** How sure the model is of each square, from 0 to 1. */
  confidence: readonly number[];
}

export const average = (reads: readonly Probabilities[]): Probabilities =>
  Array.from({ length: 64 }, (_, i) =>
    LABELS.map((_, label) => reads.reduce((sum, read) => sum + (read[i]?.[label] ?? 0), 0) / reads.length)
  );

/** The most likely board that obeys the rules: one king a side, and no pawn on the first or last rank. */
export const readBoard = (probabilities: Probabilities): Reading => {
  const p = (i: number, piece: string) => probabilities[i]?.[LABELS.indexOf(piece)] ?? 0;
  const best = (i: number): string => {
    const backRank = i < 8 || i >= 56;
    const allowed = LABELS.filter((l) => l !== "k" && l !== "K" && !(backRank && (l === "p" || l === "P")));
    return allowed.reduce((a, b) => (p(i, b) > p(i, a) ? b : a));
  };
  const squares = Array.from({ length: 64 }, (_, i) => best(i));
  // A king goes where it costs the least against what the square would be otherwise, the other king included
  const placeKing = (king: string, taken: number): number => {
    const otherwise = (i: number) => Math.max(p(i, best(i)), p(i, king === "K" ? "k" : "K"));
    const gain = (i: number) => (i === taken ? -1 : p(i, king) / (otherwise(i) + 1e-9));
    const at = squares.reduce((a, _, i) => (gain(i) > gain(a) ? i : a), taken === 0 ? 1 : 0);
    squares[at] = king;
    return at;
  };
  placeKing("k", placeKing("K", -1));
  return { squares, confidence: squares.map((piece, i) => p(i, piece)) };
};

/** Turns a board a quarter turn clockwise, `quarters` times: for when the model takes the wrong side for rank 8. */
export const rotate = <T>(board: readonly T[], quarters: number): T[] => {
  let out = [...board];
  for (let q = 0; q < ((quarters % 4) + 4) % 4; q++) {
    // Seen with rank 8 at the top, the piece at (column, row) comes from (row, 7 - column)
    out = out.map((_, i) => {
      const column = i % 8;
      const row = 7 - Math.floor(i / 8);
      return out[row + 8 * column] as T;
    });
  }
  return out;
};
