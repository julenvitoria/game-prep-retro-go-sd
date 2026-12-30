/* Offline support: every file of this site is kept in the browser as it is fetched. On the
 * first visit the page (js/app.js, saveOffline) fetches everything it can need once, with a
 * bar, so it all works without a connection from then on; later visits fetch what is missing.
 *
 * - pyodide/ (about 29 MB, never changes for one version): served from the cache first.
 *   Bump PYODIDE when tools/fetch_pyodide.py brings another version.
 * - everything else (the page, the games' extractors): from the network first, so updates
 *   show up at once, and from the cache when offline.
 * Other sites (the CDN fallback) are left alone.
 */
const PYODIDE = "0.26.4";
const CACHE_PY = `gwx-pyodide-${PYODIDE}`;
const CACHE_SITE = "gwx-site-v2";

// The page itself and the games' extractors (small) are kept on install, so the page opens
// offline even if it was only visited once; Pyodide is kept as it is fetched.
const SHELL = ["./", "index.html", "img/logo.svg", "js/app.js", "js/i18n.js", "js/patch.js", "js/disc.js", "js/chd.js", "js/chdread.js", "js/chd-worker.js", "js/mp3.js",
  "js/archive.js", "js/7z.js", "js/7z-worker.js", "js/scratch.js", "js/openbor.js", "js/dos.js", "js/dosui.js", "js/c64rom.js", "js/mcdbios.js",
  "worker.js", "wasi.js", "zipw.js", "processor.js", "runner.py",
  "games/index.json", "js/lang/es.js", "js/lang/en.js", "js/lang/fr.js", "js/lang/de.js", "js/lang/it.js",
  "js/lang/pt-PT.js", "js/lang/pt-BR.js", "js/lang/ru.js", "js/lang/zh.js", "js/lang/zh-Hant.js",
  "js/lang/ja.js", "js/lang/ko.js"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_SITE);
    await cache.addAll(SHELL);
    const ids = await (await fetch("games/index.json", { cache: "no-cache" })).json();
    for (const id of ids) {
      const m = await (await fetch(`games/${id}/game.json`, { cache: "no-cache" })).json();
      const wasm = (m.steps || []).filter((s) => s.wasm || s.processor).map((s) => `games/${id}/${s.wasm || s.processor}`);
      await cache.addAll([`games/${id}/game.json`, ...m.files.map((f) => `games/${id}/${encodeURI(f)}`), ...wasm]);
    }
    await self.skipWaiting();
  })().catch(() => self.skipWaiting()));     // (offline support is best effort)
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE_PY && k !== CACHE_SITE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_PY);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE_SITE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);
  const path = url.pathname.slice(scope.pathname.length);
  e.respondWith(path.startsWith("pyodide/") ? cacheFirst(req) : networkFirst(req));
});
