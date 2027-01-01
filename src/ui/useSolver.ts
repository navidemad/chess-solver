import type { Corners, Point } from "@chesscam/recorder";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Problem, Squares, Turn } from "../chess/board";
import { type Analysis, Engine } from "../engine/engine";
import { type BoardReader, loadReader, type Photo } from "../vision/boardReader";
import { openCamera, photoFromFile, photoFromVideo } from "../vision/camera";
import { rotateCorners, steady } from "../vision/geometry";
import { PositionTracker, type Tracked } from "../vision/positionTracker";

/** Reads a second: enough to follow a game, without heating the phone for nothing. */
const MAX_FPS = 4;

export interface Seen {
  corners: Corners<Point>;
  width: number;
  height: number;
}

export type Mode = "home" | "live" | "photo";

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Camera or photo -> position -> analysis. Holds everything the screen shows. */
export const useSolver = (video: RefObject<HTMLVideoElement | null>) => {
  const [mode, setMode] = useState<Mode>("home");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [seen, setSeen] = useState<Seen | null>(null);
  const [tracked, setTracked] = useState<Tracked | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);

  const tracker = useRef(new PositionTracker()).current;
  const reader = useRef<Promise<BoardReader> | null>(null);
  const engine = useRef<Engine | null>(null);

  const getReader = useCallback((): Promise<BoardReader> => {
    reader.current ??= loadReader().catch((cause: unknown) => {
      reader.current = null;
      throw new Error(`Le modèle de lecture n'a pas pu être chargé (${message(cause)}).`);
    });
    return reader.current;
  }, []);

  const show = useCallback(() => {
    setTracked(tracker.current);
    setProblem(tracker.problem);
  }, [tracker]);

  const restart = useCallback(
    (next: Mode) => {
      tracker.reset();
      show();
      setSeen(null);
      setError(null);
      setPhoto(null);
      setMode(next);
    },
    [show, tracker]
  );

  // The engine follows the position
  const fen = problem === null ? (tracked?.fen ?? null) : null;
  useEffect(() => {
    setAnalysis(null);
    if (fen === null) {
      engine.current?.stop();
      return;
    }
    engine.current ??= new Engine(setAnalysis, (text) => setError(`Le moteur s'est arrêté (${text}).`));
    engine.current.analyse(fen);
  }, [fen]);
  useEffect(
    () => () => {
      engine.current?.destroy();
      engine.current = null;
    },
    []
  );

  // The camera, and the reading loop
  useEffect(() => {
    if (mode !== "live") return;
    const element = video.current;
    if (element === null) return;
    let running = true;
    let stream: MediaStream | null = null;
    let lock: WakeLockSentinel | null = null;

    const run = async () => {
      setLoading(true);
      stream = await openCamera();
      if (!running) return stream.getTracks().forEach((track) => track.stop());
      element.srcObject = stream;
      await element.play();
      const board = await getReader();
      board.forget();
      setLoading(false);
      // Not every browser can keep the screen on, and it is only a comfort
      lock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
      while (running) {
        const started = performance.now();
        if (!document.hidden && element.videoWidth > 0) {
          const read = await board.read(element);
          if (!running) return;
          const size = { width: element.videoWidth, height: element.videoHeight };
          setSeen((before) =>
            read === null ? null : { corners: steady(before?.corners ?? null, rotateCorners(read.corners, tracker.rotation)), ...size }
          );
          if (read !== null) {
            tracker.push(read.probabilities);
            show();
          }
        }
        await new Promise((resolve) => setTimeout(resolve, Math.max(30, 1000 / MAX_FPS - performance.now() + started)));
      }
    };
    run().catch((cause: unknown) => {
      if (!running) return;
      setError(message(cause));
      setLoading(false);
      setMode("home");
    });
    return () => {
      running = false;
      stream?.getTracks().forEach((track) => track.stop());
      element.srcObject = null;
      void lock?.release();
    };
  }, [mode, video, getReader, show, tracker]);

  const readPhoto = useCallback(
    async (image: Photo) => {
      setPhoto(image);
      setLoading(true);
      try {
        const found = await (await getReader()).readPhoto(image);
        if (found === null) {
          setError("Aucun échiquier trouvé. Cadre tout le plateau, avec un peu de marge autour.");
          return;
        }
        tracker.readOnce(found.reads);
        setSeen({ corners: rotateCorners(found.corners, tracker.rotation), width: image.videoWidth, height: image.videoHeight });
        show();
      } catch (cause) {
        setError(message(cause));
      } finally {
        setLoading(false);
      }
    },
    [getReader, show, tracker]
  );

  return {
    mode, loading, error, photo, seen, tracked, problem, analysis,
    startLive: () => restart("live"),
    goHome: () => restart("home"),
    openPhoto: async (file: Blob) => {
      restart("photo");
      await photoFromFile(file).then(readPhoto, (cause: unknown) => setError(message(cause)));
    },
    /** Keeps the image on screen, to study it without holding the phone over the board. */
    freeze: () => {
      if (video.current === null || video.current.videoWidth === 0) return;
      setPhoto(photoFromVideo(video.current));
      setMode("photo");
    },
    setTurn: (turn: Turn) => {
      tracker.setTurn(turn);
      show();
    },
    correct: (squares: Squares, turn: Turn, quarters: number) => {
      if (quarters !== 0) {
        tracker.rotation = (tracker.rotation + quarters) % 4;
        setSeen((s) => (s === null ? null : { ...s, corners: rotateCorners(s.corners, quarters) }));
      }
      tracker.correct(squares, turn, quarters);
      show();
    }
  };
};
