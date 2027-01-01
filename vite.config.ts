import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const versionOf = (name: string): string =>
  JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8")).version;

// The model runtime and the engine load their .wasm at run time, next to their script, so both are served as they
// are. The version is in the path: the service worker keeps these files forever.
const VENDOR = [
  { path: `vendor/litert-${versionOf("@litertjs/core")}`, dir: "node_modules/@litertjs/core/wasm", only: /\.(js|wasm)$/ },
  { path: `vendor/stockfish-${versionOf("stockfish")}`, dir: "node_modules/stockfish/bin", only: /-lite-single\.(js|wasm)$/ }
] as const;

const vendorFiles = (): Plugin => ({
  name: "vendor-files",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const url = (req.url ?? "").split("?")[0] ?? "";
      for (const { path, dir, only } of VENDOR) {
        const name = url.startsWith(`/${path}/`) ? url.slice(path.length + 2) : "";
        if (only.test(name) && readdirSync(dir).includes(name)) {
          res.setHeader("Content-Type", name.endsWith(".wasm") ? "application/wasm" : "text/javascript");
          for (const [header, value] of Object.entries(ISOLATION)) res.setHeader(header, value);
          createReadStream(join(dir, name)).pipe(res);
          return;
        }
      }
      next();
    });
  },
  generateBundle() {
    for (const { path, dir, only } of VENDOR) {
      for (const name of readdirSync(dir).filter((n) => only.test(n))) {
        this.emitFile({ type: "asset", fileName: `${path}/${name}`, source: readFileSync(join(dir, name)) });
      }
    }
  }
});

// Lets the model run on several threads (SharedArrayBuffer). Without these headers it still works, more slowly. Online,
// where the host cannot send them, public/sw.js adds them.
const ISOLATION = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };

export default defineConfig({
  // Relative addresses, so that the site works from any folder of any host
  base: "./",
  plugins: [react(), vendorFiles()],
  define: {
    LITERT_PATH: JSON.stringify(`${VENDOR[0].path}/`),
    STOCKFISH_PATH: JSON.stringify(`${VENDOR[1].path}/`)
  },
  // Pre-bundling would separate the recorder from the worker file it loads next to itself
  optimizeDeps: { exclude: ["@chesscam/recorder"] },
  worker: { format: "es" },
  server: { headers: ISOLATION },
  preview: { headers: ISOLATION }
});
