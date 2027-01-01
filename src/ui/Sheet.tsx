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

/** Who is ahead, as the share of the bar that is White's. */
const Balance = ({ score }: { score: Score | null }) => (
  <div className="balance" role="img" aria-label={score === null ? "Évaluation en cours" : `Évaluation : ${formatScore(score)}`}>
    <div style={{ width: `${(score === null ? 0.5 : whiteShare(score)) * 100}%` }} />
  </div>
);

/** A chess clock: the lit side is the one to play. The score is written on the side that is ahead. */
export const Clock = ({ turn, score = null, onTurn }: { turn: Turn; score?: Score | null; onTurn: (turn: Turn) => void }) => (
  <fieldset className="clock">
    <legend className="hidden">Qui doit jouer ?</legend>
    {(["w", "b"] as const).map((side) => (
      <label key={side}>
        <input type="radio" name="turn" checked={turn === side} onChange={() => onTurn(side)} />
        <Piece piece={side === "w" ? "K" : "k"} />
        <span>{side === "w" ? "Aux blancs" : "Aux noirs"}</span>
        {score !== null && whiteShare(score) >= 0.5 === (side === "w") && <output>{formatScore(score)}</output>}
      </label>
    ))}
  </fieldset>
);

export const endOf = (fen: string): string | null => {
  const position = Position.fromFen(fen);
  if (position.isCheckmate()) return "Échec et mat";
  if (position.isStalemate()) return "Pat : partie nulle";
  return position.isInsufficientMaterial() ? "Nulle : matériel insuffisant" : null;
};

interface WaitingProps {
  live: boolean;
  loading: boolean;
  /** Whether the board has been found in the image. */
  found: boolean;
  /** How much of a photo is read, from 0 to 1. */
  progress: number;
}

/** What is being done until the first advice, in its place and of its size. */
export const Waiting = ({ live, loading, found, progress }: WaitingProps) => {
  const steps = [...(live ? ["Préparer la caméra"] : []), "Repérer l'échiquier", "Reconnaître les pièces", "Chercher les meilleurs coups"];
  const current = (live && !loading ? 1 : 0) + (found ? 1 : 0);
  return (
    <>
      <div className="balance reading"><div style={{ width: `${100 * (found ? 0.15 + 0.85 * progress : 0.05)}%` }} /></div>
      <ol className="steps-done">
        {steps.map((step, i) => (
          <li key={step} className={i < current ? "done" : i === current ? "current" : ""} aria-current={i === current ? "step" : undefined}>
            <span className="dot">{i < current && <Icon name="check" />}</span>
            {step}
          </li>
        ))}
      </ol>
      {loading && <p className="late">La première fois est plus longue : l'app se télécharge.</p>}
    </>
  );
};

const sentence = (reasons: readonly string[]): string =>
  reasons.map((reason, i) => (i === 0 ? reason : reason.charAt(0).toLowerCase() + reason.slice(1))).join(", ");

interface Props {
  fen: string;
  advice: Advice[];
  /** The move looked at: the best one, or another that the user has chosen. */
  chosen: Advice | undefined;
  next: NextMove[];
  /** Whether the moves to come are on the board. */
  followed: boolean;
  onFollow: (move: string | null) => void;
  onTurn: (turn: Turn) => void;
}

/** The move to play and what follows, with the other choices under it. */
export const Advised = ({ fen, advice, chosen, next, followed, onFollow, onTurn }: Props) => {
  const over = endOf(fen);
  const white = turnOf(fen) === "w";
  const name = ({ line }: Advice) => <Move french={toFrench(fen, line.moves.slice(0, 1))[0] ?? ""} white={white} pawn />;
  const score = advice[0]?.line.score ?? null;
  return (
    <>
      <Balance score={score} />
      <Clock turn={turnOf(fen)} score={score} onTurn={onTurn} />
      {over !== null ? (
        <p className="wait over">{over}</p>
      ) : chosen === undefined ? (
        <p className="wait" role="status">Recherche des meilleurs coups…</p>
      ) : (
        <div className="advice">
          <button type="button" className="chosen" aria-pressed={followed} onClick={() => onFollow(followed ? null : (chosen.line.moves[0] ?? null))}>
            <QualityBadge quality={chosen.quality} />
            <span className="chosen-move">{name(chosen)}</span>
            <span className="why">
              <strong className={`quality-${chosen.quality}`}>{QUALITIES[chosen.quality].name}</strong>
              <span>{sentence(chosen.reasons)}</span>
            </span>
            <Icon name="path" />
            <span className="next">
              <span className="hidden">Voir la suite sur l'échiquier : </span>
              {next.map(({ number, french, ours }) => (
                <span key={number}><b className={ours ? "ours" : "theirs"}>{number}</b><Move french={french} white={ours === white} /></span>
              ))}
            </span>
          </button>
          <div className="others">
            {advice.filter((other) => other !== chosen).map((other) => (
              <button key={other.line.rank} type="button" onClick={() => onFollow(other.line.moves[0] ?? null)}>
                <QualityBadge quality={other.quality} />
                <span className="hidden">{QUALITIES[other.quality].name} : </span>
                {name(other)}
                <output>{formatScore(other.line.score)}</output>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
