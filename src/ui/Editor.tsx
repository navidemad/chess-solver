import { useState } from "react";
import { fenFor, findProblem, makeFen, type Squares, squareName, START_SQUARES, type Turn } from "../chess/board";
import { rotate } from "../vision/reading";
import { PROBLEMS, TurnSwitch } from "./Sheet";
import { Icon } from "./icons";
import { Piece, pieceName, UNSURE } from "./pieces";

const PALETTE = [..."KQRBNP", ..."kqrbnp"];
interface Props {
  squares: Squares;
  confidence: readonly number[];
  turn: Turn;
  /** Shows the board from the same side as the image. */
  whiteBelow: boolean;
  onDone: (squares: Squares, turn: Turn, quarters: number) => void;
  onCancel: () => void;
}

export const Editor = ({ squares: initial, confidence, turn: initialTurn, whiteBelow, onDone, onCancel }: Props) => {
  const [squares, setSquares] = useState<Squares>(initial);
  const [unsure, setUnsure] = useState<readonly boolean[]>(confidence.map((c) => c < UNSURE));
  const [turn, setTurn] = useState<Turn>(initialTurn);
  const [quarters, setQuarters] = useState(0);
  const [held, setHeld] = useState(".");
  // The turn is the user's to choose here, so a wrong one is said rather than changed
  const problem = findProblem(makeFen(squares, turn));
  const wrongTurn = problem === "opposite-check" && fenFor(squares, turn).problem === null;
  const doubts = unsure.filter(Boolean).length;

  const put = (i: number) => {
    setSquares(squares.map((piece, at) => (at === i ? held : piece)));
    setUnsure(unsure.map((u, at) => (at === i ? false : u)));
  };
  const fill = (next: Squares) => {
    setSquares(next);
    setUnsure(next.map(() => false));
  };

  return (
    <section className="editor" aria-label="Corriger la position">
      <header>
        <h2>Corriger la position</h2>
        <p className="secondary">
          Choisis une pièce, puis touche sa case.
          {doubts > 0 && ` ${doubts} case${doubts > 1 ? "s" : ""} à vérifier, en orange.`}
        </p>
      </header>

      <div className="board">
        {[7, 6, 5, 4, 3, 2, 1, 0].flatMap((row) =>
          [0, 1, 2, 3, 4, 5, 6, 7].map((column) => {
            const [rank, file] = whiteBelow ? [row, column] : [7 - row, 7 - column];
            const i = 8 * rank + file;
            const piece = squares[i] ?? ".";
            const classes = ["square", (rank + file) % 2 === 0 ? "square-dark" : "", unsure[i] ? "square-unsure" : ""];
            return (
              <button key={i} type="button" className={classes.join(" ")} onClick={() => put(i)} aria-label={`${squareName(i)}, ${pieceName(piece)}`}>
                <Piece piece={piece} />
              </button>
            );
          })
        )}
      </div>

      <div className="palette" role="radiogroup" aria-label="Pièce à poser">
        {[...PALETTE, "."].map((piece) => (
          <button key={piece} type="button" role="radio" aria-checked={held === piece} aria-label={pieceName(piece)} className={piece === "." ? "palette-erase" : ""} onClick={() => setHeld(piece)}>
            {piece === "." ? "Effacer" : <Piece piece={piece} />}
          </button>
        ))}
      </div>

      <TurnSwitch turn={turn} onChange={setTurn} />

      <div className="row">
        <button
          type="button"
          onClick={() => {
            setSquares(rotate(squares, 1));
            setUnsure(rotate(unsure, 1));
            setQuarters((quarters + 1) % 4);
          }}
        >
          <Icon name="rotate" />Pivoter
        </button>
        <button type="button" onClick={() => fill(START_SQUARES)}>Départ</button>
        <button type="button" onClick={() => fill(squares.map(() => "."))}>Vider</button>
      </div>

      <p className="problem" role="status">
        {wrongTurn ? "Ce camp pourrait prendre le roi : c'est à l'autre de jouer." : problem === null ? "" : PROBLEMS[problem]}
      </p>
      <div className="row">
        <button type="button" onClick={onCancel}>Annuler</button>
        <button type="button" className="primary" disabled={problem !== null} onClick={() => onDone(squares, turn, quarters)}>Analyser</button>
      </div>
    </section>
  );
};
