import { type IllegalSetup, IllegalSetupError, Position } from "@chesscam/recorder";

export type Turn = "w" | "b";
/** 64 FEN letters, "." for an empty square, from a1, b1… to h8. */
export type Squares = readonly string[];
export type Problem = IllegalSetup | "too-many";

export const START_SQUARES: Squares = [..."RNBQKBNRPPPPPPPP", ...".".repeat(32), ..."pppppppprnbqkbnr"];

export const squareName = (i: number): string => "abcdefgh".charAt(i % 8) + (Math.floor(i / 8) + 1);
export const squareIndex = (name: string): number => "abcdefgh".indexOf(name.charAt(0)) + 8 * (Number(name.charAt(1)) - 1);

export const placement = (squares: Squares): string =>
  [7, 6, 5, 4, 3, 2, 1, 0]
    .map((rank) => squares.slice(8 * rank, 8 * rank + 8).join("").replace(/\.+/g, (empty) => String(empty.length)))
    .join("/");

export const squaresOf = (fen: string): Squares =>
  (fen.split(" ")[0] ?? "")
    .split("/")
    .reverse()
    .flatMap((rank) => [...rank.replace(/\d/g, (n) => ".".repeat(Number(n)))]);

export const turnOf = (fen: string): Turn => (fen.split(" ")[1] === "b" ? "b" : "w");

// A photo cannot tell whether the king or a rook has already moved: castling is allowed when both are at home.
const castling = (s: Squares): string => {
  const at = (square: string, piece: string) => s[squareIndex(square)] === piece;
  const rights =
    (at("e1", "K") && at("h1", "R") ? "K" : "") +
    (at("e1", "K") && at("a1", "R") ? "Q" : "") +
    (at("e8", "k") && at("h8", "r") ? "k" : "") +
    (at("e8", "k") && at("a8", "r") ? "q" : "");
  return rights || "-";
};

export const makeFen = (squares: Squares, turn: Turn): string => `${placement(squares)} ${turn} ${castling(squares)} - 0 1`;

/** Why the engine cannot be given this position, or null when it can: Stockfish may crash on an impossible one. */
export const findProblem = (fen: string): Problem | null => {
  const squares = squaresOf(fen);
  const count = (test: RegExp) => squares.filter((p) => test.test(p)).length;
  if (count(/P/) > 8 || count(/p/) > 8 || count(/[A-Z]/) > 16 || count(/[a-z]/) > 16) return "too-many";
  try {
    Position.fromFen(fen);
    return null;
  } catch (error) {
    if (error instanceof IllegalSetupError) return error.reason;
    throw error;
  }
};

/** The position with `turn` to move, or with the other side when `turn` would leave a king to be captured. */
export const fenFor = (squares: Squares, turn: Turn): { fen: string; problem: Problem | null } => {
  const fen = makeFen(squares, turn);
  const problem = findProblem(fen);
  if (problem !== "opposite-check") return { fen, problem };
  const other = makeFen(squares, turn === "w" ? "b" : "w");
  return findProblem(other) === null ? { fen: other, problem: null } : { fen, problem };
};

/** The same position with the other side to move, or null when that is impossible (the side to move is in check). */
export const passTurn = (fen: string): string | null => {
  const [board, turn, rights] = fen.split(" ");
  const passed = `${board} ${turn === "b" ? "w" : "b"} ${rights} - 0 1`;
  return findProblem(passed) === null ? passed : null;
};

const differences = (a: Squares, b: Squares): number => a.reduce((n, piece, i) => n + (piece === b[i] ? 0 : 1), 0);

const reach = (fen: string, target: string, different: number, plies: number): string | null => {
  const from = Position.fromFen(fen);
  for (const move of from.legalMoves()) {
    const next = from.clone();
    next.play(move);
    const nextFen = next.fen();
    if (nextFen.startsWith(`${target} `)) return nextFen;
    if (plies > 1 && different > 2) {
      const found = reach(nextFen, target, different, plies - 1);
      if (found !== null) return found;
    }
  }
  return null;
};

/**
 * The position after the one or two legal moves that lead from `fen` to `squares`, or null. This is how the side to
 * move and the castling rights stay right while the board is filmed. If only the other side could have moved, the side
 * to move was wrong and is put right.
 */
export const followMoves = (fen: string, squares: Squares): string | null => {
  const different = differences(squaresOf(fen), squares);
  if (different === 0 || different > 8) return null;
  const target = placement(squares);
  const passed = passTurn(fen);
  return (
    reach(fen, target, different, 1) ??
    (passed === null ? null : reach(passed, target, different, 1)) ??
    reach(fen, target, different, 2)
  );
};
