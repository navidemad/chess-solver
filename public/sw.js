// Makes the app work offline. Everything under these paths has its version or hash in its name, so a copy never ages.
const CACHE = "chess-solver-1";
const FOREVER = /^\/(assets|vendor|models)\//;

// The first visit loads the page before this worker runs, so the page and its files are fetched again to be kept
const keepPage = async () => {
  const cache = await caches.open(CACHE);
  const page = await fetch("/");
  const files = (await page.clone().text()).match(/\/assets\/[^"]+/g) ?? [];
  await Promise.all([cache.put("/", page), cache.addAll(files)]);
};

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(keepPage());
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Servers often answer "Vary: Origin", which would hide a file kept by one kind of request from another
const kept = (request) => caches.match(request, { ignoreVary: true });

const fetchAndKeep = async (request) => {
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  event.respondWith(
    FOREVER.test(url.pathname)
      ? kept(request).then((copy) => copy ?? fetchAndKeep(request))
      : fetchAndKeep(request).catch(async () => (await kept(request)) ?? Response.error())
  );
});
