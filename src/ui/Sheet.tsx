import { Position } from "@chesscam/recorder";
import type { Advice } from "../chess/advice";
import { type Problem, type Turn, turnOf } from "../chess/board";
import { type NextMove, toFrench } from "../chess/notation";
import { formatScore, type Score, whiteShare } from "../engine/uci";
import { Icon, QUALITIES, QualityBadge } from "./icons";
import { Move, Piece } from "./pieces";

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
        <Piece piece={side === "w" ? "K" : "k"} />
        <span>{side === "w" ? "Aux blancs" : "Aux noirs"}</span>
      </label>
    ))}
  </fieldset>
);

/** The bar players read at a glance. The side at the bottom of the board is at the bottom of the bar. */
export const EvaluationBar = ({ score, whiteBelow }: { score: Score | null; whiteBelow: boolean }) => {
  const share = score === null ? 0.5 : whiteShare(score);
  const text = score === null ? "" : score.type === "mate" ? `M${Math.abs(score.value)}` : (Math.abs(score.value) / 100).toFixed(1).replace(".", ",");
  // Written on the side that is ahead, where there is room
  const atBottom = share >= 0.5 === whiteBelow;
  return (
    <div className="evaluation" role="img" aria-label={score === null ? "Évaluation en cours" : `Évaluation : ${formatScore(score)}`} style={{ flexDirection: whiteBelow ? "column-reverse" : "column" }}>
      <div className="evaluation-white" style={{ flexBasis: `${share * 100}%` }} />
      <span className={share >= 0.5 ? "on-white" : "on-black"} style={atBottom ? { bottom: 4 } : { top: "max(4px, env(safe-area-inset-top))" }}>{text}</span>
    </div>
  );
};

export const endOf = (fen: string): string | null => {
  const position = Position.fromFen(fen);
  if (position.isCheckmate()) return "Échec et mat";
  if (position.isStalemate()) return "Pat : partie nulle";
  return position.isInsufficientMaterial() ? "Nulle : matériel insuffisant" : null;
};

interface Props {
  fen: string;
  advice: Advice[];
  /** The line whose moves are on the board, by its first move. */
  followed: string | null;
  next: NextMove[] | null;
  onFollow: (move: string | null) => void;
  threat: string | null;
  showThreat: boolean;
  onThreat: (show: boolean) => void;
  onTurn: (turn: Turn) => void;
}

export const Advised = ({ fen, advice, followed, next, onFollow, threat, showThreat, onThreat, onTurn }: Props) => {
  const over = endOf(fen);
  const turn = turnOf(fen);
  const white = turn === "w";
  return (
    <>
      {over !== null ? (
        <p className="over">{over}</p>
      ) : advice.length === 0 ? (
        <p className="thinking" role="status">Recherche des meilleurs coups…</p>
      ) : (
        <ol className="moves">
          {advice.map(({ line, quality, reasons }) => {
            const first = line.moves[0] ?? null;
            const open = next !== null && first === followed;
            return (
              <li key={line.rank}>
                <button type="button" className="choice" aria-expanded={open} onClick={() => onFollow(open ? null : first)}>
                  <QualityBadge quality={quality} />
                  <span className="choice-move"><Move french={toFrench(fen, line.moves.slice(0, 1))[0] ?? ""} white={white} pawn /></span>
                  <span className="choice-why">
                    <span className={`quality quality-${quality}`}>{QUALITIES[quality].name}</span>
                    {reasons.length > 0 && <span className="reasons">{reasons.map((reason, i) => (i === 0 ? reason : reason.charAt(0).toLowerCase() + reason.slice(1))).join(", ")}</span>}
                  </span>
                  <span className="choice-score">{formatScore(line.score)}</span>
                  <Icon name="more" />
                </button>
                {open && (
                  <p className="sequence">
                    {next.map(({ number, french, ours }) => (
                      <span key={number}><b className={ours ? "ours" : "theirs"}>{number}</b><Move french={french} white={ours === white} /></span>
                    ))}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="controls">
        <TurnSwitch turn={turn} onChange={onTurn} />
        <label className="toggle" title="Montrer ce que l'adversaire menace">
          <input type="checkbox" checked={showThreat} disabled={threat === null || over !== null} onChange={(event) => onThreat(event.target.checked)} />
          <Icon name="threat" />
          <span>Menace</span>
        </label>
      </div>
    </>
  );
};

