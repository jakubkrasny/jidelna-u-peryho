import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { CONFIRMED_PRICES } from "./prices.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DAY = ["Neděle", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota"];

function weekday(iso) {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

function label(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${DAY[weekday(iso)]} ${d}. ${m}. ${y}`;
}

function wrap(text, font, size, width) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export async function buildWeeklyPdf(menu) {
  const regularBytes = await readFile(join(ROOT, ".github/Rubik-Regular.ttf"));
  const boldBytes = await readFile(join(ROOT, ".github/Rubik-Bold.ttf"));
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });
  const ink = rgb(0.16, 0.15, 0.14);
  const muted = rgb(0.4, 0.37, 0.33);
  const yellow = rgb(0.97, 0.83, 0.09);
  const prices = menu.prices || CONFIRMED_PRICES;
  const days = [...(menu.days || [])].sort((a, b) => a.date.localeCompare(b.date));
  const weeks = new Map();
  for (const day of days) {
    const monday = (() => {
      const dt = new Date(`${day.date}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
      return dt.toISOString().slice(0, 10);
    })();
    if (!weeks.has(monday)) weeks.set(monday, []);
    weeks.get(monday).push(day);
  }

  for (const group of weeks.values()) {
    const page = pdf.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    page.drawRectangle({ x: 0, y: height - 86, width, height: 86, color: rgb(0.16, 0.15, 0.14) });
    page.drawText("JÍDELNA U PERYHO", { x: 36, y: height - 38, size: 11, font: bold, color: yellow });
    page.drawText("Týdenní menu", { x: 36, y: height - 64, size: 22, font: bold, color: rgb(1, 1, 1) });
    const range = `${group[0].date.slice(8)}.–${group.at(-1).date.slice(8)}. ${Number(group[0].date.slice(5, 7))}. ${group[0].date.slice(0, 4)}`;
    page.drawText(range, { x: 360, y: height - 58, size: 12, font: regular, color: rgb(1, 1, 1) });

    let y = height - 112;
    for (const day of group) {
      page.drawText(label(day.date), { x: 36, y, size: 13, font: bold, color: ink });
      y -= 18;
      if (day.closed) {
        page.drawText("Zavřeno — tento den se nevaří.", { x: 36, y, size: 11, font: regular, color: muted });
        y -= 22;
        continue;
      }
      if (day.soup) {
        page.drawText(`Polévka: ${day.soup}`, { x: 36, y, size: 10.5, font: regular, color: muted });
        y -= 16;
      }
      for (const [slot, roman] of [
        ["first", "I."],
        ["second", "II."],
        ["third", "III."],
      ]) {
        if (!day[slot]) continue;
        const grill = day[`${slot}Grill`];
        const price = grill ? prices.grillCash : prices.menuCash;
        const title = `${roman} ${grill ? "GRIL  " : ""}${day[slot]}`;
        for (const line of wrap(title, regular, 11, 430)) {
          page.drawText(line, { x: 36, y, size: 11, font: regular, color: ink });
          y -= 14;
        }
        page.drawText(`${price} Kč`, { x: 500, y: y + 14, size: 11, font: bold, color: ink });
      }
      y -= 12;
    }

    page.drawLine({ start: { x: 36, y: 78 }, end: { x: width - 36, y: 78 }, thickness: 1, color: yellow });
    page.drawText(`Menu ${prices.menuCash} Kč  ·  Gril ${prices.grillCash} Kč  ·  Polévka je v ceně.`, {
      x: 36,
      y: 56,
      size: 10,
      font: bold,
      color: ink,
    });
    page.drawText("Hotově, kartou i stravenkou stejně. Po–Pá 10:30–13:30, Pávovská 3138/75, Jihlava.", {
      x: 36,
      y: 40,
      size: 9,
      font: regular,
      color: muted,
    });
    if (menu.holidayNote) {
      const note = wrap(menu.holidayNote, regular, 9, width - 72)[0];
      page.drawText(note, { x: 36, y: 24, size: 9, font: regular, color: muted });
    }
  }

  pdf.setTitle("Týdenní menu · Jídelna U Peryho");
  pdf.setAuthor("Hanuš Peroutka");
  pdf.setLanguage("cs");
  return Buffer.from(await pdf.save());
}
