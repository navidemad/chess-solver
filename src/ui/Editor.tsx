import type { Corners, Point } from "@chesscam/recorder";
import { useEffect, useRef, useState } from "react";
import { fenFor, findProblem, makeFen, type Squares, squareName, START_SQUARES, type Turn } from "../chess/board";
import { rotate } from "../vision/reading";
import type { Photo } from "../vision/frame";
import { projection, rotateCorners } from "../vision/geometry";
import { place } from "./Marks";
import { Clock, PROBLEMS } from "./Sheet";
import { Icon } from "./icons";
import { Piece, pieceName, UNSURE } from "./pieces";

const PALETTE = [..."KQRBNP", ..."kqrbnp"];
interface Props {
  squares: Squares;
  confidence: readonly number[];
  turn: Turn;
  /** Shows the board from the same side as the image. */
  whiteBelow: boolean;
  /** What was read, to look again at a square, when it is a still image. */
  photo: Photo | null;
  corners: Corners<Point> | null;
  /** How to get a better image next time. */
  tip: string;
  onDone: (squares: Squares, turn: Turn, quarters: number) => void;
  onCancel: () => void;
}

/** A square of the photo from close, with room above for a tall piece. */
const Look = ({ photo, corners, square }: { photo: Photo; corners: Corners<Point>; square: string }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { x, y, size } = place(projection(corners), square);
    const context = canvas.current?.getContext("2d");
    context?.clearRect(0, 0, 200, 200);
    context?.drawImage(photo, x - size, y - 1.35 * size, 2 * size, 2 * size, 0, 0, 200, 200);
  }, [photo, corners, square]);
  return <canvas ref={canvas} className="look" width="200" height="200" aria-hidden="true" />;
};

export const Editor = ({ squares: initial, confidence, turn: initialTurn, whiteBelow, photo, corners, tip, onDone, onCancel }: Props) => {
  const [squares, setSquares] = useState<Squares>(initial);
  const [unsure, setUnsure] = useState<readonly boolean[]>(confidence.map((c) => c < UNSURE));
  const [turn, setTurn] = useState<Turn>(initialTurn);
  const [quarters, setQuarters] = useState(0);
  /** The square looked at: first the ones to check, one after the other. */
  const [at, setAt] = useState<number | null>(() => (unsure.includes(true) ? unsure.indexOf(true) : null));
  // The turn is the user's to choose here, so a wrong one is said rather than changed
  const problem = findProblem(makeFen(squares, turn));
  const wrongTurn = problem === "opposite-check" && fenFor(squares, turn).problem === null;
  const doubts = unsure.filter(Boolean).length;

  const put = (piece: string) => {
    if (at === null) return;
    const left = unsure.map((u, i) => u && i !== at);
    setSquares(squares.map((was, i) => (i === at ? piece : was)));
    setUnsure(left);
    if (unsure[at] && left.includes(true)) setAt(left.indexOf(true));
  };
  const fill = (next: Squares) => {
    setSquares(next);
    setUnsure(next.map(() => false));
    setAt(null);
  };

  return (
    <section className="editor" aria-label="Corriger la position">
      <header>
        <div>
          <h2>{doubts > 0 ? `${doubts} case${doubts > 1 ? "s" : ""} à vérifier` : "Corriger la position"}</h2>
          <p className="secondary" role="status">
            {at === null
              ? "Touche une case, puis choisis sa pièce."
              : unsure[at]
                ? <><b>{squareName(at)} : {pieceName(squares[at] ?? ".")} ?</b> Touche la bonne pièce, même si c'est déjà elle.</>
                : <><b>{squareName(at)} : {pieceName(squares[at] ?? ".")}.</b> Choisis une autre pièce ou touche une autre case.</>}
          </p>
        </div>
        {photo !== null && corners !== null && at !== null && <Look photo={photo} corners={rotateCorners(corners, quarters)} square={squareName(at)} />}
      </header>

      <div className="board">
        {[7, 6, 5, 4, 3, 2, 1, 0].flatMap((row) =>
          [0, 1, 2, 3, 4, 5, 6, 7].map((column) => {
            const [rank, file] = whiteBelow ? [row, column] : [7 - row, 7 - column];
            const i = 8 * rank + file;
            const piece = squares[i] ?? ".";
            const classes = ["square", (rank + file) % 2 === 0 ? "square-dark" : "", unsure[i] ? "square-unsure" : "", i === at ? "square-at" : ""];
            return (
              <button key={i} type="button" className={classes.join(" ")} aria-pressed={i === at} onClick={() => setAt(i)} aria-label={`${squareName(i)}, ${pieceName(piece)}`}>
                <Piece piece={piece} />
              </button>
            );
          })
        )}
      </div>

      <div className="palette" role="radiogroup" aria-label="Pièce de la case choisie">
        {[...PALETTE, "."].map((piece) => (
          <button key={piece} type="button" role="radio" disabled={at === null} aria-checked={at !== null && squares[at] === piece} aria-label={pieceName(piece)} className={piece === "." ? "palette-erase" : ""} onClick={() => put(piece)}>
            {piece === "." ? "Vide" : <Piece piece={piece} />}
          </button>
        ))}
      </div>

      <Clock turn={turn} onTurn={setTurn} />

      <div className="row">
        <button
          type="button"
          onClick={() => {
            setSquares(rotate(squares, 1));
            setUnsure(rotate(unsure, 1));
            setAt(null);
            setQuarters((quarters + 1) % 4);
          }}
        >
          <Icon name="rotate" />Pivoter
        </button>
        <button type="button" onClick={() => fill(START_SQUARES)}>Départ</button>
        <button type="button" onClick={() => fill(squares.map(() => "."))}>Vider</button>
      </div>

      <p className={`problem ${problem === null ? "secondary" : ""}`} role="status">
        {wrongTurn ? "Ce camp pourrait prendre le roi : c'est à l'autre de jouer." : problem === null ? tip : PROBLEMS[problem]}
      </p>
      <div className="row">
        <button type="button" onClick={onCancel}>Annuler</button>
        <button type="button" className="primary" disabled={problem !== null} onClick={() => onDone(squares, turn, quarters)}>Analyser</button>
      </div>
    </section>
  );
};
