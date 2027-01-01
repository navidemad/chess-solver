import { Position } from "@chesscam/recorder";
import { type Problem, squareIndex, squaresOf, type Turn, turnOf } from "../chess/board";
import { describeMove, type NextMove, toFrench } from "../chess/notation";
import type { Analysis } from "../engine/engine";
import { formatScore, whiteShare } from "../engine/uci";

export const PROBLEMS: Record<Problem, string> = {
  empty: "L'échiquier semble vide.",
  kings: "Il faut exactement un roi par camp.",
  "opposite-check": "Les deux rois sont en échec.",
  "pawns-on-backrank": "Un pion ne peut pas être sur la première ou la dernière rangée.",
  "too-many": "Il y a trop de pièces d'une même couleur."
};

export const TurnSwitch = ({ turn, onChange }: { turn: Turn; onChange: (turn: Turn) => void }) => (
  <fieldset className="switch">
    <legend className="hidden">Qui doit jouer ?</legend>
    {(["w", "b"] as const).map((side) => (
      <label key={side}>
        <input type="radio" name="turn" checked={turn === side} onChange={() => onChange(side)} />
        <span>{side === "w" ? "Aux blancs" : "Aux noirs"}</span>
      </label>
    ))}
  </fieldset>
);

const gameOver = (fen: string): string | null => {
  const position = Position.fromFen(fen);
  if (position.isCheckmate()) return "Échec et mat";
  if (position.isStalemate()) return "Pat : partie nulle";
  return position.isInsufficientMaterial() ? "Nulle : matériel insuffisant" : null;
};

interface Props {
  fen: string;
  analysis: Analysis | null;
  /** The line whose moves are on the board, by its first move. */
  followed: string | null;
  next: NextMove[] | null;
  onFollow: (move: string | null) => void;
  showThreat: boolean;
  onThreat: (show: boolean) => void;
  showPieces: boolean;
  onPieces: (show: boolean) => void;
  onTurn: (turn: Turn) => void;
}

export const Panel = ({ fen, analysis, followed, next, onFollow, showThreat, onThreat, showPieces, onPieces, onTurn }: Props) => {
  const over = gameOver(fen);
  const best = analysis?.lines[0];
  const move = best?.moves[0];
  const share = best === undefined ? 0.5 : whiteShare(best.score);
  const threat = analysis?.threat?.moves[0];
  // The threat is a move of the side that is not to move
  const threatFen = fen.replace(/ [wb] /, turnOf(fen) === "w" ? " b " : " w ").replace(/(\S+ \S+ \S+) \S+/, "$1 -");
  return (
    <>
      <div className="best" aria-live="polite">
        <div>
          <p className="label">{over === null ? "Meilleur coup" : "Partie terminée"}</p>
          <p className="best-move">{over ?? (move === undefined ? "…" : toFrench(fen, [move])[0])}</p>
          <p className="secondary">
            {over !== null ? "" : move === undefined ? "Analyse en cours" : describeMove(squaresOf(fen)[squareIndex(move)] ?? "", move)}
          </p>
        </div>
        {over === null && best !== undefined && (
          <div className="score">
            <p className="score-value">{formatScore(best.score)}</p>
            <p className="secondary">{best.score.type === "mate" ? (best.score.value > 0 ? "pour les blancs" : "pour les noirs") : `profondeur ${best.depth}`}</p>
          </div>
        )}
      </div>

      <div className="bar" role="img" aria-label={`Blancs ${Math.round(share * 100)} %, noirs ${Math.round((1 - share) * 100)} %`}>
        <div style={{ width: `${share * 100}%` }} />
      </div>

      <TurnSwitch turn={turnOf(fen)} onChange={onTurn} />

      {over === null && analysis !== null && (
        <div>
          <ol className="lines">
            {analysis.lines.map((line) => {
              const first = line.moves[0] ?? null;
              const shown = next !== null && first === followed;
              return (
                <li key={line.rank}>
                  <button type="button" className="line" aria-pressed={shown} onClick={() => onFollow(shown ? null : first)}>
                    <span className="line-score">{formatScore(line.score)}</span>
                    {shown ? (
                      <span className="line-next">
                        {next.map(({ number, french, ours }) => (
                          <span key={number}><b className={ours ? "ours" : "theirs"}>{number}</b> {french}</span>
                        ))}
                      </span>
                    ) : (
                      <span className="line-moves">{toFrench(fen, line.moves.slice(0, 8)).join(" ")}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="secondary">{next === null ? "Touche une ligne pour voir la suite sur l'échiquier." : "Rose : à jouer. Jaune : réponse attendue."}</p>
        </div>
      )}

      {over === null && next === null && threat !== undefined && (
        <label className="option">
          <input type="checkbox" checked={showThreat} onChange={(event) => onThreat(event.target.checked)} />
          <span>
            Menace adverse : <strong>{toFrench(threatFen, [threat])[0]}</strong>
          </span>
        </label>
      )}
      <label className="option">
        <input type="checkbox" checked={showPieces} onChange={(event) => onPieces(event.target.checked)} />
        <span>Montrer les pièces lues, pour vérifier</span>
      </label>
    </>
  );
};
