import type { Corners, Point } from "@chesscam/recorder";
import { useMemo } from "react";
import { type Squares, squareName } from "../chess/board";
import { projection, rotateCorners } from "../vision/geometry";
import { Doubts, DrawnBoard, Marks, type MarksProps } from "./Marks";

const SIDE = 800;
const FLAT: Corners<Point> = [[0, 0], [SIDE, 0], [SIDE, SIDE], [0, SIDE]];

/** The position as books print it, turned like the real board. */
export const Diagram = ({ squares, unsure, whiteBelow, ...marks }: MarksProps & { squares: Squares; unsure: readonly boolean[]; whiteBelow: boolean }) => {
  const project = useMemo(() => projection(whiteBelow ? FLAT : rotateCorners(FLAT, 2)), [whiteBelow]);
  const label = (i: number) => squareName(whiteBelow ? i : 63 - i);
  return (
    <svg className="diagram" viewBox={`0 0 ${SIDE} ${SIDE}`} role="img" aria-label="Position lue">
      <DrawnBoard project={project} squares={squares} />
      <g className="coordinates">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
          <g key={k}>
            <text className={k % 2 === 0 ? "on-dark" : "on-light"} x={100 * k + 92} y={SIDE - 8} textAnchor="end">{label(k).charAt(0)}</text>
            <text className={k % 2 === 0 ? "on-dark" : "on-light"} x={7} y={SIDE - 100 * k - 76}>{label(8 * k).charAt(1)}</text>
          </g>
        ))}
      </g>
      <Doubts project={project} unsure={unsure} />
      <Marks project={project} {...marks} />
    </svg>
  );
};

const TILTED: Corners<Point> = [[205, 60], [695, 20], [890, 470], [20, 540]];

/** What the app does, shown rather than told: a real game position, seen as a phone would, with the move to play. */
export const Example = () => {
  const project = useMemo(() => projection(TILTED), []);
  const squares = [..."RNB.K.NRPPPP.PPP............B.P.....p..Q..n..n..pppp.pppr.bqkb.r"];
  const line = { rank: 1, depth: 20, score: { type: "mate", value: 1 } as const, moves: ["h5f7"] };
  return (
    <svg className="example" viewBox="0 -60 910 620" aria-hidden="true">
      <DrawnBoard project={project} squares={squares} standing />
      <Marks project={project} advice={[{ line, quality: "best", reasons: [] }]} next={null} threat={null} />
    </svg>
  );
};
