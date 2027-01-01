import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/montserrat/700.css";
import "@fontsource/montserrat/800.css";
import "./style.css";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";

createRoot(document.getElementById("root") as HTMLElement).render(<App />);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./sw.js");
  // The first visit loads before the service worker, so without the headers it adds: one reload gets them, unless the
  // user has already started. It happens once, as the page is then loaded through the worker.
  if (!crossOriginIsolated) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (document.querySelector(".home") !== null) location.reload();
    });
  }
}
