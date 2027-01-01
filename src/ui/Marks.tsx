import type { Point } from "@chesscam/recorder";
import type { Advice } from "../chess/advice";
import { squareIndex, squareName, type Squares } from "../chess/board";
import type { NextMove } from "../chess/notation";
import { arrowOutline, type Projection, squareOutline } from "../vision/geometry";
import { QualityBadge } from "./icons";
import { Piece } from "./pieces";

export const points = (outline: readonly Point[]): string => outline.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** The middle of a square in the image, and its width there. */
export const place = (project: Projection, square: string): { x: number; y: number; size: number } => {
  const i = squareIndex(square);
  const [file, rank] = [i % 8, 7 - Math.floor(i / 8)];
  const [x, y] = project(file + 0.5, rank + 0.5);
  const sides = [[file, rank + 0.5, file + 1, rank + 0.5], [file + 0.5, rank, file + 0.5, rank + 1]] as const;
  // Across the image, whichever side of the board is at the bottom
  const size = Math.max(...sides.map(([x1, y1, x2, y2]) => Math.abs(project(x2, y2)[0] - project(x1, y1)[0])));
  return { x, y, size };
};

export interface MarksProps {
  advice: readonly Advice[];
  /** The moves to come, shown instead of the choices for the next one. */
  next: readonly NextMove[] | null;
  threat: string | null;
}

/** The arrows and signs, lying on a board seen from anywhere. */
export const Marks = ({ project, advice, next, threat }: MarksProps & { project: Projection }) => {
  const best = next === null ? advice[0]?.line.moves[0] : next[0]?.uci;
  // A mistake is worth a warning in the list, not an arrow that invites to play it
  const choices = next !== null ? [] : advice.filter(({ quality }, i) => i === 0 || quality === "excellent" || quality === "good");
  return (
    <>
      {choices.slice(1).map(({ line }) => (
        <polygon key={line.moves[0]} className="arrow arrow-other" points={points(arrowOutline(project, line.moves[0] ?? "", 0.14))} />
      ))}
      {threat !== null && next === null && <polygon className="arrow arrow-theirs" points={points(arrowOutline(project, threat, 0.16))} />}
      {next?.slice(1).toReversed().map(({ number, uci, ours }) => (
        <polygon key={number} className={`arrow ${ours ? "arrow-best" : "arrow-theirs"}`} points={points(arrowOutline(project, uci, 0.16))} />
      ))}
      {best !== undefined && (
        <>
          <polygon className="target" points={points(squareOutline(project, best.slice(2, 4)))} />
          <polygon className="arrow arrow-best" points={points(arrowOutline(project, best, 0.24))} />
        </>
      )}
      {choices.toReversed().map(({ line, quality }) => {
        const { x, y, size } = place(project, (line.moves[0] ?? "").slice(2, 4));
        const side = 0.46 * size;
        return <QualityBadge key={line.moves[0]} quality={quality} x={x + 0.42 * size - side / 2} y={y - 0.42 * size - side / 2} width={side} height={side} />;
      })}
      {next?.toReversed().map(({ number, uci, ours }) => {
        const { x, y, size } = place(project, uci.slice(0, 2));
        return (
          <g key={number} className={`step ${ours ? "step-ours" : "step-theirs"}`}>
            <circle cx={x} cy={y} r={0.25 * size} />
            <text x={x} y={y} fontSize={0.34 * size}>{number}</text>
          </g>
        );
      })}
    </>
  );
};

/** Rings around the squares the model is not sure of. */
export const Doubts = ({ project, unsure }: { project: Projection; unsure: readonly boolean[] }) =>
  unsure.map((doubt, i) => doubt && <polygon key={squareName(i)} className="doubt" points={points(squareOutline(project, squareName(i)))} />);

/** A drawn board. `standing` puts the pieces upright on a board seen at an angle. */
export const DrawnBoard = ({ project, squares, standing = false }: { project: Projection; squares: Squares; standing?: boolean }) => {
  const all = squares.map((piece, i) => ({ piece, name: squareName(i), dark: (i + Math.floor(i / 8)) % 2 === 0, ...place(project, squareName(i)) }));
  return (
    <>
      {all.map(({ name, dark }) => (
        <polygon key={name} className={dark ? "square-dark" : "square-light"} points={points(squareOutline(project, name))} />
      ))}
      {/* The nearest last, as they hide the others */}
      {all.filter(({ piece }) => piece !== ".").sort((a, b) => a.y - b.y).map(({ piece, name, x, y, size }) => {
        const side = (standing ? 1.12 : 0.9) * size;
        return <Piece key={name} piece={piece} x={x - side / 2} y={y - (standing ? 0.78 : 0.5) * side} width={side} height={side} />;
      })}
    </>
  );
};
