// Makes the app work offline, and gives it the headers that let the model use several threads (see vite.config.ts).
const CACHE = "chess-solver-1";
const HOME = self.registration.scope;
// Everything in these folders has its version or hash in its name, so a copy never ages
const FOREVER = ["assets/", "vendor/", "models/"].map((folder) => HOME + folder);

// The first visit loads the page before this worker runs, so the page and its files are fetched again to be kept
const keepPage = async () => {
  const cache = await caches.open(CACHE);
  const page = await fetch(HOME);
  const files = (await page.clone().text()).match(/\.\/assets\/[^"]+/g) ?? [];
  await Promise.all([cache.put(HOME, page), cache.addAll(files.map((file) => new URL(file, HOME).href))]);
};

const forgetOld = async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith("chess-solver-") && name !== CACHE) await caches.delete(name);
  }
  await self.clients.claim();
};

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(keepPage());
});
self.addEventListener("activate", (event) => event.waitUntil(forgetOld()));

// Servers often answer "Vary: Origin", which would hide a file kept by one kind of request from another
const kept = (request) => caches.match(request, { ignoreVary: true });

const fetchAndKeep = async (request) => {
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
};

const isolated = (response) => {
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

const answer = async (request) => {
  if (FOREVER.some((folder) => request.url.startsWith(folder))) return (await kept(request)) ?? fetchAndKeep(request);
  try {
    return await fetchAndKeep(request);
  } catch (error) {
    const copy = await kept(request);
    if (copy === undefined) throw error;
    return copy;
  }
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method === "GET" && request.url.startsWith(HOME)) event.respondWith(answer(request).then(isolated));
});
