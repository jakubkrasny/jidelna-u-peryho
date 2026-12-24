/* Web U Peryho z plochy telefonu. Lístek se vždy bere čerstvý ze sítě, uložená kopie jen bez signálu. */
const CACHE = "peryho-20261224115352";
const ROOT = new URL("./", self.location).pathname;
const CORE = ["", "tydenni-menu/", "firma/", "menu.json", "brand/mark.svg", "icons/icon-192.png"].map((path) => ROOT + path);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE);
      // Styly, písmo a skripty stránky, aby se bez signálu otevřela celá hned napoprvé.
      const pages = await Promise.all([ROOT, ROOT + "tydenni-menu/", ROOT + "firma/"].map(async (page) => (await cache.match(page)).text()));
      const files = [...new Set(pages.flatMap((html) => [...html.matchAll(/(?:href|src)="([^"]*\/_next\/static\/[^"]+)"/g)].map((match) => match[1])))];
      await Promise.allSettled(files.map((file) => cache.add(file)));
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
  if (response.ok && response.status === 200) await (await caches.open(CACHE)).put(request, response.clone()).catch(() => undefined);
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;
  if (request.headers.has("range") || /\.(bin|pdf|mjs)$|config\.json$|sw\.js$/.test(url.pathname)) return;
  if (request.mode === "navigate") {
    // Adresa bez otazníku a křížku, ať se do paměti neukládají jména ani nabídky z odkazů.
    const page = url.origin + url.pathname;
    event.respondWith(fetch(request).then((response) => keep(page, response)).catch(async () => (await caches.match(page)) || (await caches.match(ROOT)) || Response.error()));
    return;
  }
  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((response) => keep(request, response))));
    return;
  }
  event.respondWith(fetch(request).then((response) => keep(request, response)).catch(async () => (await caches.match(request, { ignoreSearch: true })) || Response.error()));
});
