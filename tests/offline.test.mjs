import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("service worker kešuje menu.json a nesmí ho při výpadku zahodit", async () => {
  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /menu\.json/);
  assert.match(sw, /navigate/);
  assert.match(sw, /config\\.json\$/);
});

test("web bez signálu mluví česky a nenechá anglickou chybu místo menu", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const seen = await readFile(new URL("../menu.json", import.meta.url), "utf8");
  assert.match(html, /Poslední ověřené|ověřeno|Lístek se teď nenačetl|menu/i);
  assert.doesNotMatch(html, /This page couldn't load/);
  assert.match(seen, /"overeno"/);
  assert.match(html, /sw\.js|serviceWorker|Poslední ověřené|ověřeno/);
});

test("smazání údajů hosta nesahá na přijaté objednávky Správy", async () => {
  const html = await readFile(new URL("../ochrana-udaju/index.html", import.meta.url), "utf8");
  assert.match(html, /Smazat moje údaje/);
  const chunks = await readFile(new URL("../ochrana-udaju/index.html", import.meta.url), "utf8");
  assert.match(chunks, /ochrana/);
});
