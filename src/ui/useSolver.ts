import type { Corners, Point } from "@chesscam/recorder";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Problem, Squares, Turn } from "../chess/board";
import { type BoardReader, loadReader } from "../vision/boardReader";
import { photoFromFile, photoFromVideo } from "../vision/camera";
import { film } from "../vision/film";
import type { Photo } from "../vision/frame";
import { rotateCorners, steady } from "../vision/geometry";
import { PositionTracker, type Tracked } from "../vision/positionTracker";
import { useEngine } from "./useEngine";

export interface Seen {
  corners: Corners<Point>;
  width: number;
  height: number;
}

export type Mode = "home" | "live" | "photo";

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

let reader: Promise<BoardReader> | null = null;
/** The reader, loaded once for the page, and again only after a failure. */
const getReader = (): Promise<BoardReader> => {
  reader ??= loadReader().catch((cause: unknown) => {
    reader = null;
    throw new Error(`Le modèle de lecture n'a pas pu être chargé (${message(cause)}).`);
  });
  return reader;
};

/** Camera or photo -> position -> analysis. Holds everything the screen shows. */
export const useSolver = (video: RefObject<HTMLVideoElement | null>) => {
  const [mode, setMode] = useState<Mode>("home");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [seen, setSeen] = useState<Seen | null>(null);
  /** How much of the photo is read, from 0 to 1. */
  const [progress, setProgress] = useState(0);
  const [tracked, setTracked] = useState<Tracked | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [tracker] = useState(() => new PositionTracker());
  // Changes with each new start, so that a photo still being read then is dropped
  const session = useRef(0);

  const analysis = useEngine(problem === null ? (tracked?.fen ?? null) : null, setError);

  const show = useCallback(() => {
    setTracked(tracker.current);
    setProblem(tracker.problem);
  }, [tracker]);

  const restart = (next: Mode): number => {
    tracker.reset();
    show();
    setSeen(null);
    setError(null);
    setPhoto(null);
    setProgress(0);
    setLoading(next !== "home");
    setMode(next);
    return ++session.current;
  };

  useEffect(() => {
    const element = video.current;
    if (mode !== "live" || element === null) return;
    const stop = new AbortController();
    film({
      video: element,
      getReader,
      signal: stop.signal,
      onReady: () => setLoading(false),
      isHurried: () => tracker.isUnsettled,
      onRead: (read) => {
        if (read === null) return setSeen(null);
        const corners = rotateCorners(read.corners, tracker.rotation);
        const { videoWidth: width, videoHeight: height } = element;
        setSeen((before) => ({ corners: steady(before?.corners ?? null, corners), width, height }));
        tracker.push(read.probabilities);
        show();
      }
    }).catch((cause: unknown) => {
      if (stop.signal.aborted) return;
      setError(message(cause));
      setLoading(false);
      setMode("home");
    });
    return () => stop.abort();
  }, [mode, video, show, tracker]);

  const openPhoto = async (file: Blob) => {
    const current = restart("photo");
    const left = () => session.current !== current;
    try {
      const image = await photoFromFile(file);
      if (left()) return;
      setPhoto(image);
      const size = { width: image.videoWidth, height: image.videoHeight };
      const found = await (await getReader()).readPhoto(image, (corners, share) => {
        if (left()) return;
        setSeen({ corners, ...size });
        setProgress(share);
      });
      if (left()) return;
      if (found === null) throw new Error("Aucun échiquier trouvé. Cadre tout le plateau, avec un peu de marge autour.");
      tracker.readOnce(found.reads);
      setSeen({ corners: rotateCorners(found.corners, tracker.rotation), ...size });
      show();
    } catch (cause) {
      if (!left()) setError(message(cause));
    } finally {
      if (!left()) setLoading(false);
    }
  };

  return {
    mode, loading, progress, error, photo, seen, tracked, problem, analysis, openPhoto,
    startLive: () => restart("live"),
    goHome: () => restart("home"),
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
