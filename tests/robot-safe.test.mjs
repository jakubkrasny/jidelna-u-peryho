import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("když Webnode nejde přečíst, poslední dobré menu zůstane", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pery-menu-"));
  const menuPath = join(dir, "menu.json");
  const good = {
    zdroj: "test",
    kdy: "2026-12-24T10:15:36.538Z",
    otisk: "good",
    menu: {
      days: [{ id: "2027-01-04", date: "2027-01-04", soup: "Křenová", first: "Flamendr", second: "", third: "" }],
      prices: { menuCash: 160, menuCard: 160, grillCash: 180, grillCard: 180 },
      holidayNote: "Původní vzkaz",
      reservation: "Změna menu vyhrazena.",
      signature: "Hanuš Peroutka",
    },
    opraveno: [],
    potize: [],
    pdf: "good",
  };
  await writeFile(menuPath, JSON.stringify(good));
  const htmlPath = join(dir, "broken.html");
  await writeFile(htmlPath, "<html><body>nic tu není</body></html>");
  const result = spawnSync("node", ["src/menu/robot.mjs", menuPath], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, MENU_HTML_FILE: htmlPath },
    encoding: "utf8",
  });
  const after = JSON.parse(await readFile(menuPath, "utf8"));
  assert.equal(after.otisk, "good");
  assert.equal(after.menu.days[0].first, "Flamendr");
  assert.match(result.stdout + result.stderr, /Poslední dobré menu zůstává/);
});
