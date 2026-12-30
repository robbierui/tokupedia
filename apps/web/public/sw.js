/* トクペディア service worker: network-first pages, cache-first static assets. */
const CACHE = "tokupedia-v1";
const PRECACHE = [
  "/",
  "/deals/",
  "/guides/",
  "/calendar/",
  "/manifest.webmanifest",
  "/icons/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isPage = request.mode === "navigate";
  const isApi = url.pathname.startsWith("/api/") || url.pathname === "/rss.xml";

  if (isPage || isApi) {
    // Network-first so deadlines/prices are never stale; fall back to cache.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && isPage) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || (isPage ? caches.match("/") : Response.error())),
        ),
    );
    return;
  }

  // Static assets (css/js/images/pagefind): cache-first, refresh in background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
