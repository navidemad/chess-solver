import { useEffect, useState } from "react";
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

/** Invites to put the app on the home screen, until it is there or the user says no. */
export const InstallBanner = () => {
  const [ready, setReady] = useState(offer !== null);
  const [closed, setClosed] = useState(() => !isPhone() || isInstalled() || localStorage.getItem(REFUSED) !== null);
  useEffect(() => {
    const show = () => setReady(true);
    window.addEventListener("beforeinstallprompt", show);
    return () => window.removeEventListener("beforeinstallprompt", show);
  }, []);
  if (closed || !(ready || isApple())) return null;

  const install = async () => {
    await offer?.prompt();
    // The browser lets an offer be used only once
    offer = null;
    setClosed(true);
  };
  return (
    <aside className="install" aria-label="Installer l'app">
      <img src="./icon.svg" alt="" width="44" height="44" />
      <p>
        <strong>Installe Coup d'œil</strong>
        {ready ? "En plein écran, comme une vraie app." : <span>Touche <Icon name="share" /> Partager, puis « Sur l'écran d'accueil ».</span>}
      </p>
      {ready && <button type="button" onClick={install}>Installer</button>}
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
    </aside>
  );
};
