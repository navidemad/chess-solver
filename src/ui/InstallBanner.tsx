import { type RefObject, useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

/** What Chrome sends when the app can be installed. Not in the standard types, as Safari has no such thing. */
interface InstallOffer extends Event {
  prompt: () => Promise<unknown>;
}

const REFUSED = "install-refused";
// Sent once for the page, maybe while the banner is not on screen
let offer: InstallOffer | null = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  offer = event as InstallOffer;
});

const isPhone = () => matchMedia("(pointer: coarse)").matches;
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;
/** Only Safari on iPhone and iPad has this property. There, installing is done by hand from its menu. */
const isApple = () => "standalone" in navigator;

/** What to do on iPhone, where a page cannot open the install window itself. */
const AppleSteps = ({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) => (
  // A touch on the dialog itself, not on what it holds, is one outside the panel
  <dialog ref={dialog} tabIndex={-1} className="steps" aria-labelledby="steps-title" onClick={(event) => event.target === dialog.current && dialog.current.close()}>
    <div>
      <h2 id="steps-title">Installer Coup d'œil</h2>
      <ol>
        <li><span>Touche <b>Partager</b>, souvent rangé dans le menu <Icon name="menu" /> ou <b>⋯</b> près de l'adresse.</span><Icon name="share" /></li>
        <li><span>Touche <b>En voir plus</b> ou fais défiler, puis choisis <b>Sur l'écran d'accueil</b>.</span><Icon name="add" /></li>
        <li><span>Touche <b>Ajouter</b>, en haut à droite.</span></li>
      </ol>
      <button type="button" className="primary" onClick={() => dialog.current?.close()}>J'ai compris</button>
    </div>
  </dialog>
);

/** Invites to put the app on the home screen, until it is there or the user says no. */
export const InstallBanner = () => {
  const [ready, setReady] = useState(offer !== null);
  const steps = useRef<HTMLDialogElement>(null);
  const [closed, setClosed] = useState(() => !isPhone() || isInstalled() || localStorage.getItem(REFUSED) !== null);
  useEffect(() => {
    const show = () => setReady(true);
    window.addEventListener("beforeinstallprompt", show);
    return () => window.removeEventListener("beforeinstallprompt", show);
  }, []);
  if (closed || !(ready || isApple())) return null;

  const install = async () => {
    if (offer === null) {
      steps.current?.showModal();
      // Else the browser picks the button, and rings it
      steps.current?.focus();
      return;
    }
    await offer.prompt();
    // The browser lets an offer be used only once
    offer = null;
    setClosed(true);
  };
  return (
    <aside className="install" aria-label="Installer l'app">
      <button
        type="button"
        className="install-close"
        aria-label="Ne plus proposer"
        onClick={() => {
          localStorage.setItem(REFUSED, "1");
          setClosed(true);
        }}
      >
        <Icon name="close" />
      </button>
      <img src="./icon.svg" alt="" width="48" height="48" />
      <p><strong>Installe l'app</strong>Plein écran et hors ligne</p>
      <button type="button" onClick={install}>Installer</button>
      <AppleSteps dialog={steps} />
    </aside>
  );
};
