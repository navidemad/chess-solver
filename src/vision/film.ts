import type { BoardRead, BoardReader } from "./boardReader";
import { openCamera } from "./camera";

/** Reads a second: enough to follow a game, without heating the phone for nothing. */
const MAX_FPS = 4;

interface Film {
  video: HTMLVideoElement;
  getReader: () => Promise<BoardReader>;
  onReady: () => void;
  /** Called for each image read, with null when no board is seen in it. */
  onRead: (read: BoardRead | null) => void;
  signal: AbortSignal;
}

/** Films with the camera and reads the board, until `signal` stops it. Fails if the camera does. */
export const film = async ({ video, getReader, onReady, onRead, signal }: Film): Promise<void> => {
  const stream = await openCamera();
  const tracks = stream.getTracks();
  const stop = () => {
    for (const track of tracks) track.stop();
    video.srcObject = null;
  };
  if (signal.aborted) return stop();

  let lock: WakeLockSentinel | undefined;
  // Phones pause the video and let the screen sleep again once the app has been in the background
  const wake = async () => {
    if (document.hidden) return;
    await video.play().catch(() => {});
    // Not every browser can keep the screen on, and it is only a comfort
    lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
    if (signal.aborted) void lock?.release();
  };

  try {
    video.srcObject = stream;
    document.addEventListener("visibilitychange", wake, { signal });
    await wake();
    const reader = await getReader();
    reader.forget();
    if (!signal.aborted) onReady();
    while (!signal.aborted) {
      if (tracks.some((track) => track.readyState === "ended")) throw new Error("La caméra s'est coupée. Rouvre-la pour continuer.");
      const started = performance.now();
      if (!document.hidden && video.videoWidth > 0) {
        const read = await reader.read(video);
        if (signal.aborted) return;
        onRead(read);
      }
      await new Promise((resolve) => setTimeout(resolve, Math.max(30, 1000 / MAX_FPS - performance.now() + started)));
    }
  } finally {
    stop();
    void lock?.release();
  }
};
