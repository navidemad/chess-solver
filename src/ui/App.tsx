import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { adviseOn } from "../chess/advice";
import { squaresOf, turnOf } from "../chess/board";
import { nextMoves } from "../chess/notation";
import { tallness } from "../vision/geometry";
import { Diagram, Example } from "./Diagram";
import { Editor } from "./Editor";
import { Icon } from "./icons";
import { InstallBanner } from "./InstallBanner";
import { UNSURE } from "./pieces";
import { Advised, PROBLEMS } from "./Sheet";
import { Stage } from "./Stage";
import { whiteBelow } from "./crop";
import { useSolver } from "./useSolver";

/** Under this tallness of the board in the image, pieces hide others, and no reading can guess what is behind. */
const TOO_LOW = 0.4;
const EMPTY = Array<string>(64).fill(".");

const PhotoButton = ({ onPhoto, children }: { onPhoto: (file: Blob) => void; children: ReactNode }) => (
  <label className="button">
    <input
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(event) => {
        const file = event.target.files?.[0];
        // Lets the same photo be chosen again
        event.target.value = "";
        if (file !== undefined) onPhoto(file);
      }}
    />
    {children}
  </label>
);

export const App = () => {
  const video = useRef<HTMLVideoElement>(null);
  const solver = useSolver(video);
  const [editing, setEditing] = useState(false);
  const [showThreat, setShowThreat] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const { mode, loading, error, photo, seen, tracked, problem, analysis, goHome } = solver;

  const fen = problem === null ? tracked?.fen : undefined;
  const advice = useMemo(() => (fen === undefined || analysis === null ? [] : adviseOn(fen, analysis.lines)), [fen, analysis]);
  // For one position only: once a move is played, the best moves show again
  const [follow, setFollow] = useState<{ fen: string; move: string } | null>(null);
  const followed = follow !== null && follow.fen === fen ? follow.move : null;
  // By its first move, as a line can change rank while the engine thinks
  const chosen = advice.find(({ line }) => line.moves[0] === followed) ?? advice[0];
  const isFollowed = followed !== null && chosen?.line.moves[0] === followed;
  const next = fen === undefined || chosen === undefined ? [] : nextMoves(fen, chosen.line.moves);
  const threat = analysis?.threat?.moves[0] ?? null;

  const unsure = useMemo(() => tracked?.confidence.map((c) => c < UNSURE) ?? [], [tracked]);
  const doubts = unsure.filter(Boolean).length;
  // Kept while the board is out of sight, so that the diagram does not turn around
  const [below, setBelow] = useState(true);
  useEffect(() => {
    if (seen !== null) setBelow(whiteBelow(seen.corners));
  }, [seen]);

  // Each screen is a step in the history, for the phone's back button or gesture to leave it rather than the app
  useEffect(() => {
    const back = ({ state }: PopStateEvent) => {
      setEditing(false);
      if (state === null) goHome();
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  });
  const enter = (screen: "board" | "editor") => {
    if (history.state !== screen) history.pushState(screen, "");
  };
  const startLive = () => {
    enter("board");
    solver.startLive();
  };
  const openPhoto = (file: Blob) => {
    enter("board");
    void solver.openPhoto(file);
  };

  const status =
    error ??
    (loading
      ? mode === "photo" ? "Lecture de la photo…" : "Préparation de la caméra… La première fois est plus longue."
      : mode === "live" && seen === null
        ? "Cadre tout l'échiquier, plutôt d'en haut"
        : problem === null && tracked === null
          ? mode === "live" ? "Lecture des pièces, ne bouge pas…" : null
          : seen !== null && tallness(seen.corners) < TOO_LOW
            ? mode === "live" ? "Monte un peu le téléphone : des pièces en cachent d'autres" : "Photo prise très bas : vérifie les pièces lues"
            : null);

  if (mode === "home") {
    return (
      <main className="home">
        <InstallBanner />
        <p className="brand"><img src="./icon.svg" alt="" width="32" height="32" />Coup d'œil</p>
        <Example />
        <div className="home-text">
          <h1>Le meilleur coup, sur ton échiquier</h1>
          {error !== null && <p className="home-error" role="alert">{error}</p>}
          <button type="button" className="primary" onClick={startLive}><Icon name="camera" />Ouvrir la caméra</button>
          <PhotoButton onPhoto={openPhoto}><Icon name="photo" />Choisir une photo</PhotoButton>
          <p className="home-note">Tout se passe dans ton navigateur, rien n'est envoyé. Pour jouer entre amis et s'entraîner, pas en partie officielle.</p>
        </div>
      </main>
    );
  }

  const marks = { advice, next: isFollowed ? next : null, threat: showThreat ? threat : null };
  const diagram = drawn && tracked !== null;
  return (
    <main className="solver">
      <div className="view">
        <Stage video={video} photo={photo} seen={seen} unsure={unsure} {...marks}>
          {diagram ? <Diagram squares={squaresOf(tracked.fen)} unsure={unsure} whiteBelow={below} {...marks} /> : null}
        </Stage>
        <button type="button" className="leave" aria-label="Retour à l'accueil" onClick={() => history.back()}><Icon name="back" /></button>
        {status !== null && <p className="status" role="status">{status}</p>}
      </div>

      <div className="sheet">
        {problem !== null ? (
          <p className="wait">{PROBLEMS[problem]} Corrige la position pour lancer l'analyse.</p>
        ) : tracked !== null ? (
          <Advised
            fen={tracked.fen} advice={advice} chosen={chosen} next={next} followed={isFollowed}
            onFollow={(move) => setFollow(move === null ? null : { fen: tracked.fen, move })} onTurn={solver.setTurn}
          />
        ) : (
          <p className="wait">Les meilleurs coups s'afficheront ici.</p>
        )}
        <nav className="bar">
          <button type="button" aria-pressed={showThreat} disabled={threat === null} onClick={() => setShowThreat(!showThreat)}><Icon name="threat" />Menace</button>
          <button type="button" aria-pressed={diagram} disabled={tracked === null} onClick={() => setDrawn(!drawn)}><Icon name="diagram" />Diagramme</button>
          {mode === "live"
            ? <button type="button" className="shutter" onClick={solver.freeze} disabled={tracked === null}><Icon name="freeze" />Figer</button>
            : <button type="button" className="shutter" onClick={startLive}><Icon name="camera" />Filmer</button>}
          <button type="button" className={problem !== null ? "urgent" : ""} onClick={() => {
            enter("editor");
            setEditing(true);
          }}>
            <Icon name="fix" />Corriger
            {doubts > 0 && <span className="count"><span className="hidden">, cases à vérifier : </span>{doubts}</span>}
          </button>
          <PhotoButton onPhoto={openPhoto}><Icon name="photo" />Photo</PhotoButton>
        </nav>
      </div>

      {editing && (
        <Editor
          squares={tracked === null ? EMPTY : squaresOf(tracked.fen)}
          confidence={tracked?.confidence ?? EMPTY.map(() => 1)}
          turn={tracked === null ? "w" : turnOf(tracked.fen)}
          whiteBelow={below}
          onCancel={() => history.back()}
          onDone={(squares, turn, quarters) => {
            solver.correct(squares, turn, quarters);
            history.back();
          }}
        />
      )}
    </main>
  );
};
