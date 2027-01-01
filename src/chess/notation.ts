import { makeSan, parseUci, Position } from "@chesscam/recorder";

const FRENCH: Record<string, string> = { K: "R", Q: "D", R: "T", B: "F", N: "C" };
const NAMES: Record<string, string> = { K: "Roi", Q: "Dame", R: "Tour", B: "Fou", N: "Cavalier" };

const french = (san: string): string => san.replace(/[KQRBN]/g, (letter) => FRENCH[letter] ?? letter);

/** Engine moves (UCI) as French notation, stopping at the first one that is not legal. */
export const toFrench = (fen: string, moves: readonly string[]): string[] => {
  const position = Position.fromFen(fen);
  const out: string[] = [];
  for (const uci of moves) {
    const move = parseUci(uci);
    if (move === undefined || !position.isLegal(move)) break;
    out.push(french(makeSan(position, move)));
    position.play(move);
  }
  return out;
};

export interface NextMove {
  /** 1 for the move to play now. */
  number: number;
  uci: string;
  french: string;
  /** Whether it is a move of the side to play now, and not an answer to it. */
  ours: boolean;
}

/** More would hide the board under the arrows, and the further moves are guesses anyway. */
const SHOWN = 4;

/** The first moves of a line of play, as they are shown on the board: ours, the answer, ours, the answer. */
export const nextMoves = (fen: string, moves: readonly string[]): NextMove[] =>
  toFrench(fen, moves.slice(0, SHOWN)).map((french, i) => ({ number: i + 1, uci: moves[i] ?? "", french, ours: i % 2 === 0 }));

/** "Cavalier g1 → f3" */
export const describeMove = (piece: string, uci: string): string =>
  `${NAMES[piece.toUpperCase()] ?? "Pion"} ${uci.slice(0, 2)} → ${uci.slice(2, 4)}`;
