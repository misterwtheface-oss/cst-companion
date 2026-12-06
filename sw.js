/*
  sw.js — CST Companion service worker (installable app + offline; same scheme as hmd-build-calc,
  reference: skill_vault/build-calc-planner/references/cache-and-pwa.md).

  Navigations are network-first, so an online user always gets the fresh index.html (and with it the new ?v=
  stamps); offline they get the cached shell.

  CACHES:
    - SHELL  (versioned by BUILD) — index.html + stamped js/css/manifest. Purged on every deploy.
    - ASSETS (stable name)        — art, fonts, data/data.js: every URL in precache-list.json, exactly as the app
             requests it (with ?v=). Not tied to BUILD, so a code deploy does not re-download the art; entries
             missing from the current list are pruned when the list version changes.

  OFFLINE: once the page signals it, the whole precache list is fetched in the background, so the full app works
  offline after one online visit. BUILD is stamped by ../tools/app/stamp_cache.py (pre-commit + data build).
*/
const BUILD = "ebbd6d6a";
const SHELL = `cst-shell-${BUILD}`;
const ASSETS = "cst-assets";
const KEEP = new Set([SHELL, ASSETS]);
const LIST_MARKER = "__list_version__";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !KEEP.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

function isNavigation(req) {
  return (
    req.mode === "navigate" ||
    (req.method === "GET" && (req.headers.get("accept") || "").includes("text/html"))
  );
}
const isAsset = (url) => url.pathname.includes("/assets/") || url.pathname.endsWith("/data/data.js");

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/precache-list.json")) return;

  if (isNavigation(request)) {
    e.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          (await caches.open(SHELL)).put(request, fresh.clone());
          return fresh;
        } catch {
          const shell = await caches.open(SHELL);
          return (
            (await shell.match(request, { ignoreSearch: true })) ||
            (await shell.match("./")) ||
            (await shell.match("./index.html")) ||
            Response.error()
          );
        }
      })()
    );
    return;
  }

  e.respondWith(cacheFirst(request, isAsset(url) ? ASSETS : SHELL));
});

// Background precache of the full list; exits early once this list version is fully cached.
async function precacheAssets() {
  let list;
  try {
    const r = await fetch("precache-list.json", { cache: "no-cache" });
    if (!r.ok) return;
    list = await r.json();
  } catch {
    return;
  }
  const cache = await caches.open(ASSETS);
  const marker = await cache.match(LIST_MARKER);
  if (marker && (await marker.text()) === list.v) return;

  const urls = list.urls || [];
  const want = new Set(urls.map((u) => new URL(u, self.registration.scope).href));
  for (const req of await cache.keys()) {
    if (!want.has(req.url) && !req.url.endsWith(LIST_MARKER)) await cache.delete(req);
  }
  let failed = 0;
  const CHUNK = 40;
  for (let i = 0; i < urls.length; i += CHUNK) {
    await Promise.all(
      urls.slice(i, i + CHUNK).map(async (u) => {
        try {
          if (!(await cache.match(u))) {
            const res = await fetch(u);
            if (res.ok) await cache.put(u, res);
            else failed++;
          }
        } catch {
          failed++;
        }
      })
    );
  }
  if (!failed) await cache.put(LIST_MARKER, new Response(list.v));
}

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "precache") e.waitUntil(precacheAssets());
});
