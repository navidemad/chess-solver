import type { Quality } from "../chess/advice";

const PATHS = {
  back: "M15 5l-7 7 7 7",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  freeze: "M8.5 5v14M15.5 5v14",
  fix: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5",
  photo: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01",
  diagram: "M4 4h16v16H4zM4 12h16M12 4v16",
  threat: "M12 3l9.5 17h-19zM12 10v4.5M12 17.3v.01",
  share: "M12 15V3.5M8 7l4-4 4 4M7 11H5v9.5h14V11h-2",
  menu: "M4 7h16M4 12h16M4 17h10",
  add: "M12 8v8M8 12h8M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  path: "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7.5a3 3 0 0 0 0-6h-7a3 3 0 0 1 0-6H16",
  rotate: "M19 12a7 7 0 1 1-2.2-5.1M17 3v4.2h-4.2"
} as const;

export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" className="icon" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

export const QUALITIES: Record<Quality, { name: string; sign: string }> = {
  only: { name: "Seul bon coup", sign: "!" },
  best: { name: "Meilleur coup", sign: "★" },
  excellent: { name: "Excellent", sign: "✓" },
  good: { name: "Bon", sign: "✓" },
  inaccuracy: { name: "Imprécis", sign: "?!" },
  mistake: { name: "Erreur", sign: "?" },
  blunder: { name: "Gaffe", sign: "??" }
};

const STAR = "M12 5.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7z";
const CHECK = "M7.2 12.4l3.3 3.3 6.3-6.8";

/** The round sign players know from analysis sites, for the quality of a move. */
export const QualityBadge = ({ quality, ...place }: { quality: Quality; x?: number; y?: number; width?: number; height?: number }) => {
  const { sign } = QUALITIES[quality];
  return (
    <svg viewBox="0 0 24 24" className={`badge badge-${quality}`} aria-hidden="true" {...place}>
      <circle cx="12" cy="12" r="11" />
      {sign === "★" ? <path className="badge-fill" d={STAR} /> : sign === "✓" ? <path className="badge-line" d={CHECK} /> : <text x="12" y="12.5">{sign}</text>}
    </svg>
  );
};
