import { parseUci, Position } from "@chesscam/recorder";
import { type Line, whiteShare } from "../engine/uci";
import { findProblem, makeFen, passTurn, squareIndex, squaresOf, turnOf } from "./board";

/** What players call a move by, from what it costs against the best one. */
export type Quality = "only" | "best" | "excellent" | "good" | "inaccuracy" | "mistake" | "blunder";

export interface Advice {
  line: Line;
  quality: Quality;
  /** What the move does on the board, most striking first. Empty for a quiet move. */
  reasons: string[];
}

/** Chances of winning lost against the best move, as Lichess counts them. */
const MISTAKES: readonly [number, Quality][] = [[0.15, "blunder"], [0.1, "mistake"], [0.05, "inaccuracy"], [0.02, "good"]];

const qualityOf = (cost: number): Quality => MISTAKES.find(([limit]) => cost >= limit)?.[1] ?? "excellent";

const WORTH: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const THE: Record<string, string> = { p: "le pion", n: "le cavalier", b: "le fou", r: "la tour", q: "la dame", k: "le roi" };
const worth = (piece: string): number => WORTH[piece.toLowerCase()] ?? 0;

/**
 * The same position with the side that has just moved to play again, to see what it threatens. When it gives check, the
 * rules forbid that, so the king is put aside on a square where nothing attacks it.
 */
const playAgain = (fen: string): string | null => {
  const passed = passTurn(fen);
  if (passed !== null) return passed;
  const turn = turnOf(fen);
  const king = turn === "w" ? "K" : "k";
  const squares = squaresOf(fen);
  for (let i = 0; i < 64; i++) {
    if (squares[i] !== ".") continue;
    const aside = makeFen(squares.map((piece, at) => (at === i ? king : piece === king ? "." : piece)), turn === "w" ? "b" : "w");
    if (findProblem(aside) === null) return aside;
  }
  return null;
};

/** The pieces the one on `square` threatens to win: worth more than it, or not defended. Its side has just moved. */
const targets = (fen: string, square: number): string[] => {
  const passed = playAgain(fen);
  if (passed === null) return [];
  const position = Position.fromFen(passed);
  const squares = squaresOf(passed);
  const attacker = squares[square] ?? ".";
  return position
    .legalMoves()
    .filter(({ from, to }) => from === square && squares[to] !== ".")
    .filter((capture) => {
      const target = squares[capture.to] ?? ".";
      if (worth(target) > worth(attacker)) return true;
      if (worth(target) === 1) return false;
      const taken = position.clone();
      taken.play(capture);
      return !taken.legalMoves().some(({ to }) => to === capture.to);
    })
    .map(({ to }) => squares[to] ?? ".")
    .sort((a, b) => worth(b) - worth(a));
};

/** What a move does that an intermediate player looks for: checks, captures, threats. */
export const reasonsFor = (fen: string, uci: string): string[] => {
  const position = Position.fromFen(fen);
  const move = parseUci(uci);
  if (move === undefined || !position.isLegal(move)) return [];
  const squares = squaresOf(fen);
  const piece = squares[squareIndex(uci.slice(0, 2))] ?? ".";
  const taken = squares[squareIndex(uci.slice(2, 4))] ?? ".";
  const castles = /k/i.test(piece) && Math.abs(uci.charCodeAt(0) - uci.charCodeAt(2)) > 1;
  position.play(move);
  if (position.isCheckmate()) return ["Échec et mat"];

  const reasons: string[] = [];
  const attacked = castles ? [] : targets(position.fen(), squareIndex(uci.slice(2, 4)));
  if (position.isCheck() && attacked.length === 0) reasons.push("Échec");
  if (castles) reasons.push("Roque");
  else if (taken !== ".") reasons.push(`Prend ${THE[taken.toLowerCase()]}`);
  else if (/p/i.test(piece) && uci.charAt(0) !== uci.charAt(2)) reasons.push("Prend en passant");
  if (uci.length === 5) reasons.push("Promotion");
  const aimed = position.isCheck() && attacked.length > 0 ? ["k", ...attacked] : attacked;
  if (aimed.length > 1) reasons.push(`Fourchette : ${aimed.slice(0, 2).map((p) => THE[p.toLowerCase()]).join(" et ")}`);
  else if (attacked[0] !== undefined) reasons.push(`Attaque ${THE[attacked[0].toLowerCase()]}`);
  return reasons.slice(0, 2);
};

/** Says how good each of the engine's lines is, and why. */
export const adviseOn = (fen: string, lines: readonly Line[]): Advice[] => {
  const chances = lines.map(({ score }) => (turnOf(fen) === "w" ? whiteShare(score) : 1 - whiteShare(score)));
  const costs = chances.map((c) => (chances[0] ?? 0) - c);
  return lines.map((line, i) => {
    const move = line.moves[0] ?? "";
    // The others all being mistakes is what a player most needs to know
    const quality = i > 0 ? qualityOf(costs[i] ?? 0) : lines.length > 1 && (costs[1] ?? 0) >= 0.1 ? "only" : "best";
    const mate = line.score.type === "mate" && Math.abs(line.score.value) > 1 && (line.score.value > 0) === (turnOf(fen) === "w");
    const reasons = reasonsFor(fen, move);
    return { line, quality, reasons: mate ? [`Mat en ${Math.abs(line.score.value)}`, ...reasons].slice(0, 2) : reasons };
  });
};
