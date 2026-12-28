#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseMenuHtml, menuFingerprint, DEFAULT_MENU } from "./parse.mjs";
import { CONFIRMED_PRICES, guardPrices } from "./prices.mjs";
import { buildWeeklyPdf } from "./pdf.mjs";

const SOURCE = "https://jidelna-u-peryho.webnode.cz/menu/";
const target = resolve(process.argv[2] || "menu.json");
const pdfPath = resolve("tydenni-menu.pdf");

function pragueToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(now);
}

async function setOutput(key, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const body = String(value ?? "").replace(/\n/g, " ");
  await writeFile(file, `${key}=${body}\n`, { flag: "a" });
}

async function fetchMenuHtml() {
  let last = "";
  for (const wait of [0, 8000, 25000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const res = await fetch(SOURCE, {
        headers: {
          "user-agent": "JidelnaUPeryho-menu/1.0 (+https://jakubkrasny.cz/jidelna-u-peryho/)",
          "accept-language": "cs",
        },
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      if (res.ok && /<\/html>/i.test(text)) return text;
      last = res.ok ? "stránka přišla jen zčásti" : `odpověď ${res.status}`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(last || "Webnode neodpovědělo");
}

async function readPrevious() {
  try {
    return JSON.parse(await readFile(target, "utf8"));
  } catch {
    return null;
  }
}

async function failSafe(message, previous) {
  console.error(message);
  await setOutput("zmena", "ne");
  await setOutput("hlaseni", message);
  await setOutput("zprava", "Menu z Webnode: beze změny");
  if (previous) {
    console.log("Poslední dobré menu zůstává beze změny.");
  }
  process.exitCode = 0;
}

async function main() {
  const previous = await readPrevious();
  let html;
  try {
    html = process.env.MENU_HTML_FILE
      ? await readFile(process.env.MENU_HTML_FILE, "utf8")
      : await fetchMenuHtml();
  } catch (err) {
    await failSafe(`Menu z Webnode se nepodařilo stáhnout: ${err.message}. Poslední dobré menu zůstává.`, previous);
    return;
  }

  const parsed = parseMenuHtml(html, {
    today: pragueToday(),
    previous: previous?.menu || DEFAULT_MENU,
  });

  if (!parsed.menu || !parsed.menu.days.length) {
    await failSafe(
      `Menu z Webnode se nepodařilo přečíst: ${(parsed.trouble || []).join(" ") || "prázdný lístek"}. Poslední dobré menu zůstává.`,
      previous,
    );
    return;
  }

  const prices = guardPrices(parsed.menu.prices, previous?.menu?.prices).prices;
  const menu = { ...parsed.menu, prices: { ...CONFIRMED_PRICES, ...prices } };
  const otisk = Buffer.from(menuFingerprint(menu)).toString("base64url").slice(0, 12);
  const sameMenu = previous && menuFingerprint(previous.menu) === menuFingerprint(menu);
  const file = {
    zdroj: SOURCE,
    kdy: sameMenu ? previous.kdy : new Date().toISOString(),
    otisk,
    menu,
    opraveno: parsed.fixed,
    potize: parsed.trouble,
    pdf: otisk,
  };

  const pdf = await buildWeeklyPdf(menu);
  const changed = !previous || JSON.stringify(previous.menu) !== JSON.stringify(menu) || previous.pdf !== otisk;
  if (changed) {
    await writeFile(target, `${JSON.stringify(file)}\n`);
    await writeFile(pdfPath, pdf);
  }

  await setOutput("zmena", changed ? "ano" : "ne");
  await setOutput("zprava", changed ? "Menu z Webnode: nový lístek" : "Menu z Webnode: hlášení");
  if (parsed.trouble.length) await setOutput("hlaseni", parsed.trouble.join(" "));
  console.log(changed ? `Uloženo menu ${menu.days.length} dní, otisk ${otisk}.` : "Menu je stejné, PDF i JSON beze změny.");
  for (const note of parsed.fixed) console.log(`Opraveno: ${note}`);
  for (const note of parsed.trouble) console.log(`::warning::${note}`);
}

main().catch(async (err) => {
  await failSafe(`Menu z Webnode selhalo: ${err.message}. Poslední dobré menu zůstává.`, await readPrevious());
});
