import { fenFor, followMoves, type Problem, type Squares, squaresOf, type Turn, turnOf } from "../chess/board";
import { average, LABELS, likeliest, type Probabilities, type Reading, readBoard, rotate } from "./reading";

/** Reads averaged together: one for each framing of the board (see FRAMINGS). */
const WINDOW = 12;
/** The last reads, looked at on their own to notice that a piece has moved… */
const RECENT = 3;
/** …when they are this sure of something else than the average on two squares or more, as any move changes two. */
const SURE_OF_CHANGE = 0.8;
/** Identical reads in a row before believing a first position, or one that legal moves explain… */
const SURE = 3;
/** …and before believing any other: most often a hand is over the board. */
const SURE_OF_JUMP = 7;

/**
 * How many times likelier another piece of the same colour must be to replace the one on a square. No move does that: it
 * is a hesitation of the model, or a mistake to put right once it is clear.
 */
const SAME_COLOUR_ODDS = 5;
const colourOf = (piece: string): "w" | "b" | null => (piece === "." ? null : piece === piece.toUpperCase() ? "w" : "b");

export interface Tracked {
  fen: string;
  confidence: readonly number[];
}

/** Turns the model's noisy reads into a position that changes only when the board does. */
export class PositionTracker {
  current: Tracked | null = null;
  /** Why the board now seen cannot be analysed. */
  problem: Problem | null = null;
  rotation = 0;
  #reads: Probabilities[] = [];
  #candidate = "";
  #count = 0;
  // Square -> what the model reads there, and what the user said it is. Holds while the model repeats its mistake.
  #corrections = new Map<number, { read: string; actual: string }>();
  #lastRead: Squares | null = null;

  /** Takes one read. Returns whether the position changed. */
  push(probabilities: Probabilities): boolean {
    this.#reads = [...this.#reads, rotate(probabilities, this.rotation)].slice(-WINDOW);
    const { squares, confidence } = this.#correct(this.#read());

    const key = squares.join("");
    this.#count = key === this.#candidate ? this.#count + 1 : 1;
    this.#candidate = key;

    if (this.current !== null && key === squaresOf(this.current.fen).join("")) {
      this.problem = null;
      this.current = { fen: this.current.fen, confidence };
      return false;
    }
    // The first advice is the one that gets played: it waits for every framing, as a photo does
    if (this.#count < SURE || (this.current === null && this.#reads.length < WINDOW)) return false;
    const followed = this.current === null ? null : followMoves(this.current.fen, squares);
    if (followed !== null) return this.#accept(followed, confidence);
    if (this.current !== null && this.#count < SURE_OF_JUMP) return false;
    return this.#jump(squares, confidence);
  }

  /** Takes a single picture, with nothing before or after it to compare with. */
  readOnce(reads: readonly Probabilities[]): void {
    const { squares, confidence } = this.#correct(readBoard(rotate(average(reads), this.rotation)));
    this.#jump(squares, confidence);
    // An impossible position is kept, for the user to correct
    if (this.problem !== null) this.current = { fen: fenFor(squares, "w").fen, confidence };
  }

  /**
   * Takes the user's word for the position, and remembers where the model was wrong. `quarters` is how much the user
   * has just turned the board, so that what the model read is turned with it.
   */
  correct(squares: Squares, turn: Turn, quarters = 0): void {
    if (quarters !== 0) {
      this.#reads = [];
      this.#corrections.clear();
      this.#lastRead = this.#lastRead === null ? null : rotate(this.#lastRead, quarters);
    }
    squares.forEach((actual, i) => {
      const read = this.#lastRead?.[i];
      if (read === undefined) return;
      if (read === actual) this.#corrections.delete(i);
      else this.#corrections.set(i, { read, actual });
    });
    this.#jump(squares, squares.map(() => 1), turn);
    this.#candidate = squares.join("");
  }

  setTurn(turn: Turn): void {
    if (this.current === null) return;
    this.#jump(squaresOf(this.current.fen), this.current.confidence, turn);
  }

  reset(): void {
    this.current = null;
    this.problem = null;
    this.rotation = 0;
    this.#reads = [];
    this.#candidate = "";
    this.#count = 0;
    this.#corrections.clear();
    this.#lastRead = null;
  }

  #read(): Reading {
    // Square by square, as the rules of chess applied by readBoard could hide the change
    const long = likeliest(average(this.#reads));
    const recent = likeliest(average(this.#reads.slice(-RECENT)));
    const changed = recent.filter(({ piece, confidence }, i) => piece !== long[i]?.piece && confidence > SURE_OF_CHANGE);
    // What was read before the move no longer counts
    if (changed.length >= 2) this.#reads = this.#reads.slice(-RECENT);
    const read = average(this.#reads);
    if (this.current === null) return readBoard(read);
    const known = squaresOf(this.current.fen);
    const { squares } = readBoard(
      read.map((p, i) => {
        const here = known[i] ?? ".";
        return p.map((value, k) => {
          const piece = LABELS[k] ?? ".";
          return piece !== here && colourOf(piece) !== null && colourOf(piece) === colourOf(here) ? value / SAME_COLOUR_ODDS : value;
        });
      })
    );
    // This must not hide the doubt from the user
    return { squares, confidence: squares.map((piece, i) => read[i]?.[LABELS.indexOf(piece)] ?? 0) };
  }

  #correct({ squares, confidence }: Reading): Reading {
    this.#lastRead = squares;
    const actual = squares.map((piece, i) => {
      const correction = this.#corrections.get(i);
      if (correction === undefined) return piece;
      if (correction.read === piece) return correction.actual;
      this.#corrections.delete(i);
      return piece;
    });
    return { squares: actual, confidence: confidence.map((c, i) => (this.#corrections.has(i) ? 1 : c)) };
  }

  #jump(squares: Squares, confidence: readonly number[], turn?: Turn): boolean {
    const { fen, problem } = fenFor(squares, turn ?? (this.current === null ? "w" : turnOf(this.current.fen)));
    this.problem = problem;
    return problem === null && this.#accept(fen, confidence);
  }

  #accept(fen: string, confidence: readonly number[]): boolean {
    this.problem = null;
    this.current = { fen, confidence };
    return true;
  }
}
