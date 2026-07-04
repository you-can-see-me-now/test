/* =========================================================
   SERVICE WORKER — makes the gift load instantly on repeat
   visits and resilient to flaky wifi / slow CDN on the day.

   - Precaches the app shell (html, css, js).
   - Runtime-caches the CDN modules (three.js, ez-tree) and
     local assets the first time they're fetched.
   - Version-pinned CDN URLs are immutable, so cache-first is
     safe and gives offline-after-first-load behaviour.

   Everything is best-effort: if caching fails the request just
   falls through to the network, so the site never breaks.
   ========================================================= */

const VERSION = "bday-v117";
const SHELL = VERSION + "-shell";
const RUNTIME = VERSION + "-runtime";

// core files that make up the app shell
const SHELL_FILES = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./css/map.css",
  "./js/config.js",
  "./js/effects.js",
  "./js/sections.js",
  "./js/map3d.js",
  "./js/app.js",
  "./js/treegen.js",
];

// CDN / cross-origin hosts whose version-pinned responses are safe to cache
const CDN_HOSTS = ["esm.sh", "cdnjs.cloudflare.com", "cdn.jsdelivr.net"];

// CDN entry modules to warm during install, so even the FIRST visit is cached
// (best-effort; their sub-imports get cached on first controlled load).
const CDN_WARM = [
  "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js",
  "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js",
  "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js",
  "https://esm.sh/three@0.169.0",
  "https://esm.sh/@dgreenheck/ez-tree@1.1.0?external=three",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      // cache each file individually so one missing file can't fail install
      await Promise.all(
        SHELL_FILES.map((url) =>
          cache.add(url).catch((e) => console.warn("[sw] skip", url, e))
        )
      );
      // warm the CDN modules into the runtime cache (best-effort, no-cors ok)
      const rt = await caches.open(RUNTIME);
      await Promise.all(
        CDN_WARM.map((url) =>
          fetch(url, { mode: "cors" })
            .then((res) => (res && res.ok ? rt.put(url, res.clone()) : null))
            .catch(() => {})
        )
      );
      self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== SHELL && k !== RUNTIME)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  // only handle GETs; never touch range requests (audio seeking) or others
  if (req.method !== "GET") return;
  if (req.headers.has("range")) return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isCDN = CDN_HOSTS.some((h) => url.hostname.endsWith(h));
  if (!sameOrigin && !isCDN) return; // let anything else go straight to network

  // CDN modules are version-pinned + immutable → cache-first (fast + offline).
  // Same-origin app files → network-first so local edits always show on reload,
  // with the cache as an offline fallback. Best-effort throughout.
  if (isCDN) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === "opaque")) {
            const cache = await caches.open(RUNTIME);
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        } catch (e) {
          throw e;
        }
      })()
    );
    return;
  }

  // same-origin: network-first, fall back to cache (offline / server down)
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok && res.status === 200) {
          const cache = await caches.open(SHELL);
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      } catch (e) {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === "navigate") {
          const fallback = await caches.match("./index.html");
          if (fallback) return fallback;
        }
        throw e;
      }
    })()
  );
});
