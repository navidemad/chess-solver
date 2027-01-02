import { fenFor, followMoves, type Problem, type Squares, squaresOf, type Turn, turnOf } from "../chess/board";
import { FRAMING_COUNT } from "./framing";
import { average, LABELS, likeliest, type Probabilities, type Reading, readBoard, rotate } from "./reading";

/** Reads averaged together: one for each framing of the board (see framingsFor). */
const WINDOW = FRAMING_COUNT;
/** The last reads, looked at on their own to notice that a piece has moved… */
const RECENT = 3;
/** …when they are this sure of something else than the average on two squares or more, as any move changes two. */
const SURE_OF_CHANGE = 0.8;
/** Identical reads in a row before believing a first position, or one that legal moves explain… */
const SURE = 3;
/** …and before believing any other: most often a hand is over the board. */
const SURE_OF_JUMP = 7;

/**
 * How many times likelier another piece of the same colour must be to replace at once the one on a square. No move does
 * that: most often it is a hesitation of the model, for all the reads of the piece to settle (see `Piece`).
 */
const SAME_COLOUR_ODDS = 5;
/** Reads of a piece before they can say that it was mistaken for another: every framing, twice… */
const ENOUGH = 2 * WINDOW;
/** …and how much likelier the other must be over all of them, for the advice not to swing between two close calls. */
const LEAD = 1.1;
/** A piece is still to settle while another is nearly as likely, up to this many reads. */
const CLEAR_LEAD = 1.6;
const SETTLED = 5 * WINDOW;

/** Everything read of one piece since it was first seen, wherever it moved: the model is right more often than not. */
interface Piece {
  /** For each label, the sum of its probabilities. */
  sums: readonly number[];
  count: number;
  /** Whether the user has said what it is. */
  checked: boolean;
}

const colourOf = (piece: string): "w" | "b" | null => (piece === "." ? null : piece === piece.toUpperCase() ? "w" : "b");
const sameColour = (a: string, b: string): boolean => colourOf(a) !== null && colourOf(a) === colourOf(b);
const pieceOf = (reads: readonly (readonly number[])[], checked = false): Piece => ({
  sums: LABELS.map((_, k) => reads.reduce((sum, read) => sum + (read[k] ?? 0), 0)),
  count: reads.length,
  checked
});
/** Over all reads, the likeliest piece of the colour of `known` but `known` itself, and how many times likelier it is. */
const rivalOf = ({ sums }: Piece, known: string): { piece: string; odds: number } => {
  const sum = (piece: string) => sums[LABELS.indexOf(piece)] ?? 0;
  const piece = LABELS.filter((l) => l !== known && sameColour(l, known)).reduce((x, y) => (sum(y) > sum(x) ? y : x));
  return { piece, odds: sum(piece) / (sum(known) + 1e-9) };
};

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
  /** The piece on each square of the current position, or null. */
  #pieces: readonly (Piece | null)[] = [];
  #candidate = "";
  #count = 0;
  // Square -> what the model reads there, and what the user said it is. Holds while the model repeats its mistake.
  #corrections = new Map<number, { read: string; actual: string }>();
  #lastRead: Squares | null = null;

  /** Whether more reads are worth having at once: no position yet, or a piece that could well be another. */
  get isUnsettled(): boolean {
    if (this.current === null) return true;
    const known = squaresOf(this.current.fen);
    return this.#pieces.some((piece, i) => {
      if (piece === null || piece.checked || piece.count >= SETTLED) return false;
      const { odds } = rivalOf(piece, known[i] ?? ".");
      return odds > 1 / CLEAR_LEAD && odds < CLEAR_LEAD * SAME_COLOUR_ODDS;
    });
  }

  /** Takes one read. Returns whether the position changed. */
  push(probabilities: Probabilities): boolean {
    const latest = rotate(probabilities, this.rotation);
    this.#reads = [...this.#reads, latest].slice(-WINDOW);
    this.#learn(latest);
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
    const followed = this.current === null ? null : (followMoves(this.current.fen, squares) ?? this.#followMistaken(this.current.fen, squares));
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
    this.#pieces = squares.map((piece) => (piece === "." ? null : pieceOf([], true)));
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
    this.#pieces = [];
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
        const here = this.#settle(i, known[i] ?? ".");
        return p.map((value, k) => {
          const piece = LABELS[k] ?? ".";
          return piece !== here && sameColour(piece, here) ? value / SAME_COLOUR_ODDS : value;
        });
      })
    );
    // This must not hide the doubt from the user, unless they have checked the piece
    const confidence = squares.map((piece, i) => (this.#pieces[i]?.checked && piece === known[i] ? 1 : (read[i]?.[LABELS.indexOf(piece)] ?? 0)));
    return { squares, confidence };
  }

  /** What the piece known as `known` is, from all the reads of it. */
  #settle(square: number, known: string): string {
    const piece = this.#pieces[square] ?? null;
    if (piece === null || piece.checked || piece.count < ENOUGH) return known;
    const rival = rivalOf(piece, known);
    return rival.odds > LEAD ? rival.piece : known;
  }

  #learn(read: Probabilities): void {
    if (this.current === null) return;
    const known = squaresOf(this.current.fen);
    this.#pieces = this.#pieces.map((piece, i) => {
      const p = read[i] ?? [];
      // Hidden by a hand, or gone: this read is not about it
      const visible = p.reduce((sum, value, k) => (sameColour(LABELS[k] ?? ".", known[i] ?? ".") ? sum + value : sum), 0);
      if (piece === null || visible < 0.5) return piece;
      return { ...piece, sums: piece.sums.map((sum, k) => sum + (p[k] ?? 0)), count: piece.count + 1 };
    });
  }

  /** Follows a move whose piece is taken for another where it lands: no piece changes on the way. */
  #followMistaken(fen: string, squares: Squares): string | null {
    const before = squaresOf(fen);
    const changed = squares.flatMap((piece, i) => (piece === before[i] ? [] : [i]));
    const [from, to] = [changed.find((i) => squares[i] === "."), changed.find((i) => squares[i] !== ".")];
    if (changed.length !== 2 || from === undefined || to === undefined || !sameColour(before[from] ?? ".", squares[to] ?? ".")) return null;
    return followMoves(fen, squares.map((piece, i) => (i === to ? (before[from] ?? ".") : piece)));
  }

  /** Follows each piece to where it now stands, for what was read of it not to be lost. */
  #follow(squares: Squares): void {
    const before = this.current === null ? null : squaresOf(this.current.fen);
    const gone = before?.flatMap((piece, i) => (piece !== "." && squares[i] !== piece ? [i] : [])) ?? [];
    this.#pieces = squares.map((piece, i) => {
      if (piece === ".") return null;
      if (before === null) return pieceOf(this.#reads.map((read) => read[i] ?? []));
      const same = this.#pieces[i] ?? null;
      if (piece === before[i] || this.#settle(i, before[i] ?? ".") === piece) return same;
      const from = gone.findIndex((j) => before[j] === piece);
      return from === -1 ? pieceOf([]) : (this.#pieces[gone.splice(from, 1)[0] ?? 0] ?? null);
    });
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
    this.#follow(squaresOf(fen));
    this.current = { fen, confidence };
    return true;
  }
}
