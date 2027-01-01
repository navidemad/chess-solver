import { useEffect, useRef, useState } from "react";
import { squaresOf, turnOf } from "../chess/board";
import { nextMoves } from "../chess/notation";
import type { Photo } from "../vision/frame";
import { tallness } from "../vision/geometry";
import { Editor } from "./Editor";
import { Overlay } from "./Overlay";
import { Panel, PROBLEMS } from "./Panel";
import { useSolver } from "./useSolver";

/** Under this tallness of the board in the image, pieces hide others, and no reading can guess what is behind. */
const TOO_LOW = 0.4;
const EMPTY = Array<string>(64).fill(".");

const PhotoView = ({ photo }: { photo: Photo }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    photo.className = "picture";
    box.current?.replaceChildren(photo);
  }, [photo]);
  return <div ref={box} className="picture-box" />;
};

const PhotoButton = ({ onPhoto, children }: { onPhoto: (file: Blob) => void; children: string }) => (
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
  const [showPieces, setShowPieces] = useState(false);
  const { mode, loading, error, photo, seen, tracked, problem, analysis } = solver;

  // For one position only: once a move is played, the best moves show again
  const [follow, setFollow] = useState<{ fen: string; move: string } | null>(null);
  const fen = problem === null ? tracked?.fen : undefined;
  const followed = follow !== null && follow.fen === fen ? follow.move : null;
  // By its first move, as a line can change rank while the engine thinks
  const line = followed === null ? undefined : analysis?.lines.find((l) => l.moves[0] === followed);
  const next = fen === undefined || line === undefined ? null : nextMoves(fen, line.moves);

  const status =
    error ??
    (loading
      ? "Préparation de la lecture…"
      : seen === null
        ? mode === "live" ? "Cadre tout l'échiquier, en biais" : null
        : problem !== null
          ? PROBLEMS[problem]
          : tracked === null
            ? "Lecture des pièces, ne bouge pas…"
            : tallness(seen.corners) < TOO_LOW
              ? mode === "live" ? "Monte un peu le téléphone : des pièces en cachent d'autres" : "Photo prise très bas : vérifie les pièces lues"
              : null);

  if (mode === "home") {
    return (
      <main className="home">
        <h1>Le meilleur coup, <em>sur ton échiquier</em></h1>
        <p>Filme un vrai échiquier. Le coup à jouer s'affiche dessus, avec l'évaluation et les menaces.</p>
        {error !== null && <p className="home-error" role="alert">{error}</p>}
        <button type="button" className="primary" onClick={solver.startLive}>Ouvrir la caméra</button>
        <PhotoButton onPhoto={solver.openPhoto}>Choisir une photo</PhotoButton>
        <p className="home-note">Rien n'est envoyé : la lecture et le calcul se font sur ton téléphone. Pour l'analyse et l'entraînement, pas pendant une partie officielle.</p>
      </main>
    );
  }

  return (
    <main className="solver">
      <div className="view">
        <video ref={video} className="picture" playsInline muted hidden={mode !== "live"} />
        {photo !== null && <PhotoView photo={photo} />}
        {seen !== null && <Overlay seen={seen} tracked={tracked} analysis={problem === null ? analysis : null} next={next} showThreat={showThreat} showPieces={showPieces} />}
        {status !== null && <p className="status" role="status">{status}</p>}
      </div>

      <div className="panel">
        {tracked !== null && problem === null ? (
          <Panel fen={tracked.fen} analysis={analysis} followed={followed} next={next} onFollow={(move) => setFollow(move === null ? null : { fen: tracked.fen, move })} showThreat={showThreat} onThreat={setShowThreat} showPieces={showPieces} onPieces={setShowPieces} onTurn={solver.setTurn} />
        ) : (
          <p className="secondary">
            {problem !== null ? "La lecture est à corriger avant l'analyse." : "Le meilleur coup s'affichera ici."}
          </p>
        )}
        <div className="row">
          <button type="button" onClick={solver.goHome}>Retour</button>
          {mode === "live"
            ? <button type="button" onClick={solver.freeze} disabled={tracked === null}>Figer</button>
            : <button type="button" onClick={solver.startLive}>Caméra</button>}
          <button type="button" onClick={() => setEditing(true)}>Corriger</button>
        </div>
      </div>

      {editing && (
        <Editor
          squares={tracked === null ? EMPTY : squaresOf(tracked.fen)}
          confidence={tracked?.confidence ?? EMPTY.map(() => 1)}
          turn={tracked === null ? "w" : turnOf(tracked.fen)}
          onCancel={() => setEditing(false)}
          onDone={(squares, turn, quarters) => {
            solver.correct(squares, turn, quarters);
            setEditing(false);
          }}
        />
      )}
    </main>
  );
};
