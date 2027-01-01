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

/** "Cavalier g1 → f3" */
export const describeMove = (piece: string, uci: string): string =>
  `${NAMES[piece.toUpperCase()] ?? "Pion"} ${uci.slice(0, 2)} → ${uci.slice(2, 4)}`;
