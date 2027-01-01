// U+FE0E asks for the text glyph: some phones would draw an emoji
const GLYPHS: Record<string, string> = { k: "♚\uFE0E", q: "♛\uFE0E", r: "♜\uFE0E", b: "♝\uFE0E", n: "♞\uFE0E", p: "♟\uFE0E" };
const NAMES: Record<string, string> = { k: "roi", q: "dame", r: "tour", b: "fou", n: "cavalier", p: "pion" };

/** Below this, the model is wrong often enough to be worth a look. */
export const UNSURE = 0.8;

const isBlack = (piece: string): boolean => piece === piece.toLowerCase();

export const glyph = (piece: string): string => GLYPHS[piece.toLowerCase()] ?? "";
export const pieceClass = (piece: string): string => `piece ${isBlack(piece) ? "piece-black" : "piece-white"}`;
export const pieceName = (piece: string): string =>
  piece === "." ? "vide" : `${NAMES[piece.toLowerCase()]} ${isBlack(piece) ? "noir" : "blanc"}${/[qr]/i.test(piece) ? (isBlack(piece) ? "e" : "he") : ""}`;

export const Piece = ({ piece }: { piece: string }) =>
  piece === "." ? null : <span className={pieceClass(piece)}>{glyph(piece)}</span>;
