import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url);

async function walk(dir, acc = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "pdfjs", "src", "tests"].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, acc);
    else acc.push(path);
  }
  return acc;
}

test("na webu nejsou staré ceny 150/165 ani zakázaná slova", async () => {
  const files = await walk(new URL(".", ROOT).pathname);
  const interesting = files.filter((f) => /\.(html|json|txt|css|js|svg)$/.test(f) && !f.includes("/_next/static/chunks/"));
  const hits = [];
  for (const file of interesting) {
    const text = await readFile(file, "utf8");
    if (/150\s*Kč|165\s*Kč|155\s*Kč|170\s*Kč/.test(text)) hits.push(file + " stale price");
    if (/zatav/i.test(text)) hits.push(file + " zatav");
    if (/faktura/i.test(text) && !file.includes("apps-script")) hits.push(file + " faktura");
    if (/example-account/.test(text)) hits.push(file + " example-account");
  }
  assert.deepEqual(hits, []);
});

test("menu.json drží 160 a 180", async () => {
  const menu = JSON.parse(await readFile(new URL("../menu.json", import.meta.url), "utf8"));
  assert.equal(menu.menu.prices.menuCash, 160);
  assert.equal(menu.menu.prices.grillCash, 180);
  assert.equal(menu.menu.prices.menuCard, 160);
  assert.equal(menu.menu.prices.grillCard, 180);
});
