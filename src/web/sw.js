/* Web U Peryho. Menu a stránky zůstanou použitelné i bez signálu. */
const CACHE = "peryho-20261229130000";
const ROOT = new URL("./", self.location).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const core = [
        "",
        "tydenni-menu/",
        "firma/",
        "catering/",
        "ochutnavka/",
        "porada/",
        "predplatne/",
        "ochrana-udaju/",
        "menu.json",
        "config.json",
        "brand/mark.svg",
        "icons/icon-192.png",
        "sw-register.js",
        "resilience.js",
        "polish.css",
      ].map((path) => ROOT + path);
      await Promise.allSettled(core.map((url) => cache.add(url)));
      const pages = await Promise.all(
        ["", "tydenni-menu/", "firma/", "catering/", "porada/", "predplatne/", "ochrana-udaju/", "ochutnavka/"].map(
          async (page) => {
            const hit = await cache.match(ROOT + page);
            return hit ? hit.text() : "";
          },
        ),
      );
      const files = [
        ...new Set(
          pages.flatMap((html) =>
            [...html.matchAll(/(?:href|src)="([^"]*\/_next\/static\/[^"]+)"/g)].map((match) => match[1]),
          ),
        ),
      ];
      await Promise.allSettled(files.map((file) => cache.add(file)));
      const extras = await fetch(ROOT + "precache.json")
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
      await Promise.allSettled((Array.isArray(extras) ? extras : []).map((file) => cache.add(file)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("peryho-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function keep(request, response) {
  if (response && response.ok && response.status === 200) {
    await (await caches.open(CACHE)).put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;
  if (request.headers.has("range") || /\.(bin)$/.test(url.pathname) || /\/sw\.js$/.test(url.pathname)) return;

  if (request.mode === "navigate") {
    const page = url.origin + url.pathname;
    event.respondWith(
      fetch(request)
        .then((response) => keep(page, response))
        .catch(async () => (await caches.match(page)) || (await caches.match(ROOT)) || Response.error()),
    );
    return;
  }

  if (url.pathname.includes("/_next/static/") || /\.(?:js|css|woff2|svg|png|webp|avif|jpg)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => keep(request, response)).catch(() => caches.match(request))),
    );
    return;
  }

  if (url.pathname.endsWith("menu.json") || url.pathname.endsWith("config.json")) {
    event.respondWith(
      fetch(request)
        .then((response) => keep(request, response))
        .catch(async () => (await caches.match(request, { ignoreSearch: true })) || Response.error()),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => keep(request, response))
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) || Response.error()),
  );
});
