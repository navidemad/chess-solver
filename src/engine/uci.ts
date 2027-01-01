import type { Turn } from "../chess/board";

/** From White's side: centipawns, or moves to mate (negative when Black mates). */
export type Score = { type: "cp" | "mate"; value: number };

export interface Line {
  rank: number;
  depth: number;
  score: Score;
  moves: string[];
}

/** Reads a UCI "info" line, or null when it holds no usable line of play. */
export const parseInfo = (text: string, turn: Turn): Line | null => {
  const tokens = text.trim().split(/\s+/);
  const after = (name: string) => tokens[tokens.indexOf(name) + 1];
  if (tokens[0] !== "info" || !tokens.includes("pv") || !tokens.includes("score")) return null;
  // Bounds are scores still being searched for
  if (tokens.includes("lowerbound") || tokens.includes("upperbound")) return null;
  const type = after("score");
  if (type !== "cp" && type !== "mate") return null;
  const value = Number(tokens[tokens.indexOf("score") + 2]);
  return {
    rank: tokens.includes("multipv") ? Number(after("multipv")) : 1,
    depth: Number(after("depth")),
    // Engines score from the side to move
    score: { type, value: turn === "w" ? value : -value },
    moves: tokens.slice(tokens.indexOf("pv") + 1)
  };
};

/**
 * Gathers the lines the engine sends one by one, best first, into sets that belong together: the line found at one
 * depth and the next best found at the previous one may start with the same move. Returns a function that takes a line
 * and gives the set once it is whole, or null.
 */
export const lineSets = (): ((line: Line) => Line[] | null) => {
  let set: Line[] = [];
  let size = 1;
  return (line) => {
    // When time runs out the engine may send the next best again, but not the best, which is still a bound
    if (line.rank !== 1 && line.rank !== set.length + 1) return null;
    set = line.rank === 1 ? [line] : [...set, line];
    if (set.length < size) return null;
    size = set.length;
    return set;
  };
};

/** "+0,4", "−1,2", or "Mat en 3" */
export const formatScore = ({ type, value }: Score): string => {
  if (type === "mate") return `Mat en ${Math.abs(value)}`;
  const pawns = (Math.abs(value) / 100).toFixed(1).replace(".", ",");
  return pawns === "0,0" ? pawns : `${value > 0 ? "+" : "−"}${pawns}`;
};

/** White's share of the evaluation bar, from 0 to 1, on the logistic curve Lichess fitted to real games. */
export const whiteShare = ({ type, value }: Score): number =>
  type === "mate" ? (value > 0 ? 1 : 0) : 1 / (1 + Math.exp(-0.00368208 * value));
