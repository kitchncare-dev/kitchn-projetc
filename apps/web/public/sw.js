// Service worker de Kitchn (ADR 0013, section 4), écrit à la main, sans dépendance.
// - /_next/static/ : cache d'abord (noms de fichiers versionnés par le build) ;
// - pages des espaces connectés (HTML et données RSC) : réseau d'abord, copie en cache en secours hors ligne ;
// - /vendor/zxing/ (lecteur de codes des plaques, ADR 0030) : réseau d'abord, copie en secours hors ligne ;
// - rien d'autre : pages de connexion et d'inscription, /bff (déjà gardé par le cache client), /api, POST
//   (actions serveur), réponses autres que 200 ou redirigées.
// Les caches portent le préfixe « kitchn- » : la déconnexion et le changement d'utilisateur les effacent.

const VERSION = "v1";
const STATIC_CACHE = `kitchn-static-${VERSION}`;
const PAGES_CACHE = `kitchn-pages-${VERSION}`;
const STATIC_MAX_ENTRIES = 300;

// Pages des espaces connectés (même liste que proxy.ts).
const CONNECTED = [/^\/accueil$/, /^\/demandes(\/|$)/, /^\/equipements(\/|$)/, /^\/notifications$/, /^\/compte(\/|$)/, /^\/technicien(\/|$)/];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("kitchn-") && name !== STATIC_CACHE && name !== PAGES_CACHE)
          .map((name) => caches.delete(name)),
      );
      await trim(STATIC_CACHE, STATIC_MAX_ENTRIES);
      await self.clients.claim();
    })(),
  );
});

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}

function cacheable(response) {
  return response.ok && response.status === 200 && !response.redirected && response.type === "basic";
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith("/vendor/zxing/")) {
    event.respondWith(networkFirst(request, STATIC_CACHE));
    return;
  }
  if (CONNECTED.some((pattern) => pattern.test(url.pathname))) {
    const isPage = request.mode === "navigate" || request.headers.get("rsc") === "1";
    if (isPage) event.respondWith(networkFirst(request));
  }
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (cacheable(response)) await cache.put(request, response.clone());
  return response;
}

// Page préchargée (`?maj=<version>`, lib/offline/preload.tsx) : une seule copie par page, la dernière.
function pageKey(request) {
  const url = new URL(request.url);
  url.searchParams.delete("maj");
  return url.href;
}

async function networkFirst(request, cacheName = PAGES_CACHE) {
  const cache = await caches.open(cacheName);
  const key = pageKey(request);
  try {
    const response = await fetch(request);
    if (cacheable(response)) await cache.put(key, response.clone());
    return response;
  } catch (error) {
    // Hors ligne : la dernière copie de la page (l'adresse RSC inclut déjà la variante demandée).
    const cached = await cache.match(key);
    if (cached) return cached;
    throw error;
  }
}
