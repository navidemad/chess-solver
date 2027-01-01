const NAMES: Record<string, string> = { k: "roi", q: "dame", r: "tour", b: "fou", n: "cavalier", p: "pion" };

/** Below this, the model is wrong often enough to be worth a look. */
export const UNSURE = 0.8;

const isBlack = (piece: string): boolean => piece === piece.toLowerCase();

export const pieceName = (piece: string): string =>
  piece === "." ? "vide" : `${NAMES[piece.toLowerCase()]} ${isBlack(piece) ? "noir" : "blanc"}${/[qr]/i.test(piece) ? (isBlack(piece) ? "e" : "he") : ""}`;

const BASE = "M10.5 35.5h24v4.5h-24z";
/** Plain shapes in a square of 45, to stay clear when small: fonts draw chess pieces too differently from phone to phone. */
const SHAPES: Record<string, { body: string; lines?: string; eye?: boolean }> = {
  p: { body: "M22.5 8.5a6 6 0 0 0-4.6 9.8c-2.9 1.7-4.6 4.3-4.6 7.2h4.4c-.5 4.6-3.3 7.4-6.2 10v4.5h22v-4.5c-2.9-2.6-5.7-5.4-6.2-10h4.4c0-2.9-1.7-5.5-4.6-7.2a6 6 0 0 0-4.6-9.8z" },
  r: { body: `M13 35.5l2.2-15-4.2-3.3V8h5v3.4h4V8h5v3.4h4V8h5v9.2l-4.2 3.3 2.2 15z${BASE}`, lines: "M15 20.5h15" },
  b: { body: `M22.5 4.5a3.1 3.1 0 0 0-2.3 5.2c-4.6 3.8-7 8.4-7 12.9 0 3.3 1.5 5.9 3.8 7.4l-1.1 5.5h13.2L28 30c2.3-1.5 3.8-4.1 3.8-7.4 0-4.5-2.4-9.1-7-12.9a3.1 3.1 0 0 0-2.3-5.2z${BASE}`, lines: "M22.5 15.5v9M18 20h9" },
  n: { body: `M14 35.5c0-7.5 6.5-10.3 6.5-16.5-2 1.7-4 2.4-6.3 2.8-1.3 2.7-4.7 2.9-5.9.400-.8-1.8-.1-3.6 1.5-5.2 1.8-3.8 3-7 6.4-9.3l-.700-4.7 5 3.2c9.5-.2 14 8.8 14 20 0 3.6-.3 6.5-.8 9.3z${BASE}`, eye: true },
  q: { body: `M13.5 35.5l-4.7-18.7a2.6 2.6 0 1 1 2.3-.6l4.5 7.3 1.1-12.2a2.6 2.6 0 1 1 2.5.1l3.3 11.4 3.3-11.4a2.6 2.6 0 1 1 2.5-.1l1.1 12.2 4.5-7.3a2.6 2.6 0 1 1 2.3.6l-4.7 18.7z${BASE}` },
  k: { body: `M21 3.5h3v3.2h3.2v3H24v4.1c1.7-1.2 3.8-1.8 5.9-1.6 4.2.3 7.1 3.8 6.6 8-.6 5.1-4.3 9-5.3 15.3H13.8c-1-6.3-4.7-10.2-5.3-15.3-.5-4.2 2.4-7.7 6.6-8 2.1-.2 4.2.4 5.9 1.6V9.7h-3.2v-3H21z${BASE}`, lines: "M22.5 17v11" }
};

/** A piece, sized by what holds it. Inside another SVG, give its place and size. */
export const Piece = ({ piece, ...place }: { piece: string; x?: number; y?: number; width?: number; height?: number }) => {
  const shape = SHAPES[piece.toLowerCase()];
  if (shape === undefined) return null;
  return (
    <svg viewBox="0 0 45 45" className={`piece ${isBlack(piece) ? "piece-black" : "piece-white"}`} aria-hidden="true" {...place}>
      <path className="piece-body" d={shape.body} />
      {shape.lines !== undefined && <path className="piece-lines" d={shape.lines} />}
      {shape.eye && <circle className="piece-eye" cx="18" cy="13.5" r="1.4" />}
    </svg>
  );
};

const LETTERS: Record<string, string> = { R: "k", D: "q", T: "r", F: "b", C: "n" };

/**
 * A move with the piece drawn instead of its letter, as chess books do. `pawn` also draws the pawns, which notation
 * leaves out, where there is room to help.
 */
export const Move = ({ french, white, pawn = false }: { french: string; white: boolean; pawn?: boolean }) => {
  const letter = LETTERS[french.charAt(0)];
  const drawn = letter ?? (pawn && /^[a-h]/.test(french) ? "p" : undefined);
  return (
    <span className="move">
      <span className="hidden">{french}</span>
      <span aria-hidden="true">
        {drawn !== undefined && <Piece piece={white ? drawn.toUpperCase() : drawn} />}
        {letter === undefined ? french : french.slice(1)}
      </span>
    </span>
  );
};
