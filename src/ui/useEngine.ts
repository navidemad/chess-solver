import { useEffect, useRef, useState } from "react";
import { type Analysis, Engine } from "../engine/engine";

/** The analysis of `fen`, kept up to date as the engine searches. Nothing is searched for null. */
export const useEngine = (fen: string | null, onError: (message: string) => void): Analysis | null => {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    if (fen === null) {
      engine.current?.stop();
      return;
    }
    // Loaded with the first position, not with the page
    engine.current ??= new Engine(setAnalysis, (text) => onError(`Le moteur s'est arrêté (${text}).`));
    engine.current.analyse(fen);
  }, [fen, onError]);

  useEffect(
    () => () => {
      engine.current?.destroy();
      engine.current = null;
    },
    []
  );

  // The last analysis may still be of the position before
  return analysis?.fen === fen ? analysis : null;
};
