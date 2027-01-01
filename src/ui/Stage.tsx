import { type CSSProperties, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Photo } from "../vision/frame";
import { projection } from "../vision/geometry";
import { Doubts, Marks, type MarksProps, points } from "./Marks";
import { closeUp, type Size } from "./crop";
import type { Seen } from "./useSolver";

const useSize = (box: RefObject<HTMLElement | null>): Size | null => {
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    if (box.current === null) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width = 0, height = 0 } = entry?.contentRect ?? {};
      setSize(width > 0 && height > 0 ? { width, height } : null);
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [box]);
  return size;
};

const PhotoView = ({ photo }: { photo: Photo }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.replaceChildren(photo), [photo]);
  return <div ref={box} className="photo" />;
};

interface Props extends MarksProps {
  video: RefObject<HTMLVideoElement | null>;
  photo: Photo | null;
  seen: Seen | null;
  unsure: readonly boolean[];
  /** Whether the photo is being read. */
  reading: boolean;
  /** Shown instead of the image, which keeps being filmed behind. */
  children: ReactNode;
}

/** The image filmed or the photo, as large as the screen allows, with the marks lying on the board. */
export const Stage = ({ video, photo, seen, unsure, reading, children, ...marks }: Props) => {
  const box = useRef<HTMLDivElement>(null);
  const screen = useSize(box);
  const [filmed, setFilmed] = useState<Size | null>(null);
  const image = photo === null ? filmed : { width: photo.videoWidth, height: photo.videoHeight };
  const project = useMemo(() => (seen === null ? null : projection(seen.corners)), [seen]);

  const measure = () => {
    const { videoWidth: width, videoHeight: height } = video.current ?? { videoWidth: 0, videoHeight: 0 };
    setFilmed(width > 0 ? { width, height } : null);
  };
  // What is filmed stays whole and still, to aim easily
  const shown = screen === null || image === null ? null : closeUp(image, screen, photo === null ? null : (seen?.corners ?? null));
  const scale = shown === null || screen === null ? 1 : screen.width / shown.width;
  return (
    <div ref={box} className={`stage ${reading ? "stage-reading" : ""}`}>
      <div
        className={`frame ${photo === null || seen === null ? "" : "frame-still"}`}
        style={
          shown === null || image === null
            ? { visibility: "hidden" }
            : // A pixel of the screen, in those of the image, for the lines to be as thick whatever its size
              ({ "--px": `${1 / scale}px`, width: image.width, height: image.height, transform: `scale(${scale}) translate(${-shown.x}px, ${-shown.y}px)` } as CSSProperties)
        }
        hidden={children !== null}
      >
        <video ref={video} playsInline muted hidden={photo !== null} onLoadedMetadata={measure} onResize={measure} />
        {photo !== null && <PhotoView photo={photo} />}
        {project !== null && seen !== null && image !== null && (
          <svg className="overlay" viewBox={`0 0 ${seen.width} ${seen.height}`} aria-hidden="true">
            {reading && <polygon className="found" points={points(seen.corners)} />}
            <Doubts project={project} unsure={unsure} />
            <Marks project={project} {...marks} />
          </svg>
        )}
      </div>
      {children}
    </div>
  );
};
