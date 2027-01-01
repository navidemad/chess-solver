import { useMemo } from "react";
import type { Point } from "@chesscam/recorder";
import type { Analysis } from "../engine/engine";
import { squareName, squaresOf } from "../chess/board";
import type { NextMove } from "../chess/notation";
import { arrowStart, arrowOutline, projection, squareOutline } from "../vision/geometry";
import type { Tracked } from "../vision/positionTracker";
import { glyph, pieceClass, UNSURE } from "./pieces";
import type { Seen } from "./useSolver";

const points = (outline: readonly Point[]): string => outline.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

interface Props {
  seen: Seen;
  tracked: Tracked | null;
  analysis: Analysis | null;
  /** The moves to come, shown instead of the choices for the next one. */
  next: NextMove[] | null;
  showThreat: boolean;
  showPieces: boolean;
}

/** Arrows lying on the board filmed. Scaled like the image under it (object-fit: contain). */
export const Overlay = ({ seen, tracked, analysis, next, showThreat, showPieces }: Props) => {
  const project = useMemo(() => projection(seen.corners), [seen.corners]);
  const choices = next !== null ? [next[0]?.uci] : (analysis?.lines ?? []).map((line) => line.moves[0]);
  const [best, ...others] = choices.filter((move) => move !== undefined);
  const threat = showThreat && next === null ? analysis?.threat?.moves[0] : undefined;
  const squares = tracked === null ? [] : squaresOf(tracked.fen).map((piece, i) => ({ piece, name: squareName(i), unsure: (tracked.confidence[i] ?? 1) < UNSURE }));
  return (
    <svg className="overlay" viewBox={`0 0 ${seen.width} ${seen.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <polygon className="overlay-board" points={points(seen.corners)} />
      {squares.filter(({ unsure }) => unsure).map(({ name }) => (
        <polygon key={name} className="overlay-unsure" points={points(squareOutline(project, name))} />
      ))}
      {others.map((move) => (
        <polygon key={move} className="arrow arrow-other" points={points(arrowOutline(project, move, 0.12))} />
      ))}
      {threat !== undefined && <polygon className="arrow arrow-threat" points={points(arrowOutline(project, threat, 0.16))} />}
      {next?.slice(1).reverse().map(({ number, uci, ours }) => (
        <polygon key={number} className={`arrow ${ours ? "arrow-best" : "arrow-threat"}`} points={points(arrowOutline(project, uci, 0.16))} />
      ))}
      {best !== undefined && (
        <>
          <polygon className="overlay-square" points={points(squareOutline(project, best.slice(2, 4)))} />
          <polygon className="arrow arrow-best" points={points(arrowOutline(project, best, 0.26))} />
        </>
      )}
      {next?.toReversed().map(({ number, uci }) => {
        const { point: [x, y], square } = arrowStart(project, uci);
        return (
          <g key={number} className="arrow-number">
            <circle cx={x} cy={y} r={0.24 * square} />
            <text x={x} y={y} fontSize={0.34 * square}>{number}</text>
          </g>
        );
      })}
      {showPieces && squares.filter(({ piece }) => piece !== ".").map(({ piece, name }) => {
        const [topLeft, , bottomRight, bottomLeft] = squareOutline(project, name) as [Point, Point, Point, Point];
        const size = 0.62 * Math.hypot(bottomRight[0] - bottomLeft[0], bottomRight[1] - bottomLeft[1]);
        return (
          <text key={name} className={pieceClass(piece)} x={(topLeft[0] + bottomRight[0]) / 2} y={(topLeft[1] + bottomRight[1]) / 2} fontSize={size}>
            {glyph(piece)}
          </text>
        );
      })}
    </svg>
  );
};
