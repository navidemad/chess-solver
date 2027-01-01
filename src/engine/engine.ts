import { passTurn, turnOf } from "../chess/board";
import { type Line, lineSets, parseInfo } from "./uci";

export interface Analysis {
  fen: string;
  /** The best moves, best first. */
  lines: Line[];
  /** What the opponent would play if it were their turn. */
  threat: Line | null;
  done: boolean;
}

interface Search {
  fen: string;
  go: string;
  lines: number;
  onLine: (line: Line) => void;
  onDone: () => void;
}

const LINES = 3;

/** Stockfish in a worker. A new position replaces the one being analysed. */
export class Engine {
  #worker: Worker;
  #ready = false;
  #running: Search | null = null;
  #next: Search | null = null;
  #onAnalysis: (analysis: Analysis) => void;

  constructor(onAnalysis: (analysis: Analysis) => void, onError: (message: string) => void) {
    this.#onAnalysis = onAnalysis;
    this.#worker = new Worker(`${STOCKFISH_PATH}stockfish-19-lite-single.js`);
    this.#worker.onmessage = ({ data }) => this.#receive(String(data));
    this.#worker.onerror = (event) => onError(event.message);
    this.#worker.postMessage("uci");
  }

  analyse(fen: string): void {
    const analysis: Analysis = { fen, lines: [], threat: null, done: false };
    const publish = () => this.#onAnalysis({ ...analysis });
    const add = lineSets();
    this.#start({
      fen,
      go: "go depth 20 movetime 2500",
      lines: LINES,
      onLine: (line) => {
        const lines = add(line);
        if (lines === null) return;
        analysis.lines = lines;
        publish();
      },
      onDone: () => {
        const passed = passTurn(fen);
        const finish = () => {
          analysis.done = true;
          publish();
        };
        if (passed === null) return finish();
        this.#start({
          fen: passed,
          go: "go depth 12 movetime 500",
          lines: 1,
          onLine: (line) => {
            analysis.threat = line;
          },
          onDone: finish
        });
      }
    });
  }

  stop(): void {
    this.#next = null;
    if (this.#running !== null) {
      this.#running = { ...this.#running, onLine: () => {}, onDone: () => {} };
      this.#worker.postMessage("stop");
    }
  }

  destroy(): void {
    this.#worker.terminate();
  }

  #start(search: Search): void {
    this.stop();
    this.#next = search;
    this.#runNext();
  }

  // The engine answers "stop" with a last "bestmove": the next search waits for it, or would take it as its own
  #runNext(): void {
    if (!this.#ready || this.#running !== null || this.#next === null) return;
    this.#running = this.#next;
    this.#next = null;
    this.#worker.postMessage(`setoption name MultiPV value ${this.#running.lines}`);
    this.#worker.postMessage(`position fen ${this.#running.fen}`);
    this.#worker.postMessage(this.#running.go);
  }

  #receive(text: string): void {
    if (text === "uciok") {
      this.#ready = true;
      this.#runNext();
    } else if (text.startsWith("bestmove")) {
      const done = this.#running?.onDone;
      this.#running = null;
      done?.();
      this.#runNext();
    } else if (this.#running !== null) {
      const line = parseInfo(text, turnOf(this.#running.fen));
      if (line !== null) this.#running.onLine(line);
    }
  }
}
