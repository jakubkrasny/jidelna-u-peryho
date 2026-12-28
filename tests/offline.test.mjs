import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("service worker kešuje menu.json a nesmí ho při výpadku zahodit", async () => {
  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /menu\.json/);
  assert.match(sw, /navigate/);
  assert.doesNotMatch(sw, /config\\.json\$/);
});

test("odolnost proti výpadku mluví česky a nenechá anglickou chybu", async () => {
  const js = await readFile(new URL("../resilience.js", import.meta.url), "utf8");
  assert.match(js, /Poslední ověřené menu/);
  assert.match(js, /This page couldn/);
  assert.match(js, /serviceWorker\.register/);
  assert.doesNotMatch(js, /This page couldn't load/);
});

test("smazání údajů hosta nesahá na přijaté objednávky Správy", async () => {
  const js = await readFile(new URL("../privacy.js", import.meta.url), "utf8");
  assert.match(js, /jidelna-host/);
  assert.match(js, /jidelna-u-peryho-demo-orders/);
  const guest = js.slice(js.indexOf("var GUEST"), js.indexOf("var OWNER"));
  assert.doesNotMatch(guest, /demo-orders/);
});
