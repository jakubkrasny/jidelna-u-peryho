import { CONFIRMED_PRICES, guardPrices } from "./prices.mjs";

const DAYS = [
  ["pondeli", "po", 1],
  ["utery", "ut", 2],
  ["streda", "st", 3],
  ["ctvrtek", "ct", 4],
  ["patek", "pa", 5],
];
const DAY_NAMES = ["", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek"];
const SLOTS = ["first", "second", "third"];

export const DEFAULT_MENU = {
  holidayNote: "",
  reservation: "Změna menu vyhrazena.",
  signature: "Hanuš Peroutka",
  prices: { ...CONFIRMED_PRICES },
  days: [],
};

export function fold(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function htmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function isoOk(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d, weekday: dt.getUTCDay() };
}

function mondayOf(iso) {
  const info = isoOk(iso);
  if (!info) return iso;
  const dt = new Date(Date.UTC(info.y, info.m - 1, info.d));
  const delta = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - delta);
  return dt.toISOString().slice(0, 10);
}

function addDays(iso, n) {
  const info = isoOk(iso);
  const dt = new Date(Date.UTC(info.y, info.m - 1, info.d + n));
  return dt.toISOString().slice(0, 10);
}

function parseDateBits(line) {
  const m = /(\d{1,2})\s*\.\s*(\d{1,2})\s*\.(?:\s*(\d{4}))?/.exec(line);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { d, m: mo, y: m[3] ? Number(m[3]) : null };
}

function weekdayOf(line) {
  const t = fold(line).replace(/^[^a-z]+/, "");
  for (const [full, short, n] of DAYS) {
    if (t.startsWith(full) || new RegExp(`^${short}\\.?\\s*\\d{1,2}\\s*\\.`).test(t)) return n;
  }
  return null;
}

function resolveDate(line, weekday, today) {
  const bits = parseDateBits(line);
  if (!bits) return null;
  const yearNow = Number(today.slice(0, 4));
  const candidates = [...new Set([bits.y, yearNow - 1, yearNow, yearNow + 1])]
    .filter(Boolean)
    .map((y) => `${y}-${String(bits.m).padStart(2, "0")}-${String(bits.d).padStart(2, "0")}`)
    .filter((iso) => isoOk(iso));
  const matching = candidates.filter((iso) => weekday == null || isoOk(iso).weekday === weekday);
  const scored = (matching.length ? matching : candidates).sort(
    (a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) -
      Math.abs(Date.parse(`${b}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)),
  );
  if (bits.y) {
    const exact = `${bits.y}-${String(bits.m).padStart(2, "0")}-${String(bits.d).padStart(2, "0")}`;
    if (isoOk(exact) && (weekday == null || isoOk(exact).weekday === weekday)) {
      return { iso: exact, note: "" };
    }
  }
  const best = scored[0];
  if (!best) return null;
  const note = bits.y && isoOk(`${bits.y}-${String(bits.m).padStart(2, "0")}-${String(bits.d).padStart(2, "0")}`)
    ? "year"
    : bits.y
      ? "day"
      : "";
  return { iso: best, note };
}

function isClosedText(text) {
  const t = fold(text).replace(/[^a-z]+/g, " ").trim();
  return /^(zavreno|zavreno dnes|statni svatek|dovolena|nevarime)$/.test(t) || /\bzavreno\b/.test(t);
}

function parseSlot(line) {
  const m = /^(?:(?:menu|jidlo|jídlo|obed|oběd)\s*(?:c\.?\s*|č\.?\s*)?)?(III|II|I|3|2|1)\s*(?:[.):]|[-–—]\s)\s*(?!\d{1,2}\s*\.)(.*)$/iu.exec(
    line,
  );
  if (!m) return null;
  const token = m[1].toUpperCase();
  const slot = token === "III" || token === "3" ? "third" : token === "II" || token === "2" ? "second" : "first";
  return { slot, rest: m[2].trim() };
}

function parseSoup(line) {
  const m = /^(?:polévka|polevka)(?!\p{L})\s*[:\-–—]*\s*(.*)$/iu.exec(line);
  return m ? m[1].trim() : null;
}

function splitGrill(text) {
  const raw = String(text || "");
  const stripped = raw
    .replace(/^\s*gril(?!\p{L})\s*[:\-–—]*\s*/iu, "")
    .replace(/\s*\(\s*gril\s*\)/iu, "");
  return { name: stripped.trim(), grill: stripped !== raw };
}

function tidyDish(text) {
  let t = String(text || "")
    .replace(/\s*[-–]?\s*\d{2,4}\s*(?:,\s*-|kč)\s*$/iu, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+([),;.])/g, "$1")
    .replace(/,(?=\p{L})/gu, ", ")
    .replace(/\s+/g, " ")
    .replace(/[\s,;]+$/, "")
    .trim();
  if (/\p{Lu}{3}/u.test(t) && !/\p{Ll}/u.test(t)) t = t.toLocaleLowerCase("cs");
  return t.replace(/^([^\p{L}\d]*)(\p{L})/u, (_, a, b) => a + b.toLocaleUpperCase("cs"));
}

function readPrices(line, bag) {
  const nums = [...String(line).matchAll(/(\d{2,4})\s*(?:kč|kc|,\s*[-–—])/gi)].map((m) => Number(m[1]));
  if (!nums.length) return false;
  const t = fold(line);
  const card = t.includes("kart") || t.includes("straven");
  const cash = t.includes("hotov");
  const grill = t.includes("gril");
  if (!grill && !card && !cash && !t.includes("menu")) return false;
  const [cashKey, cardKey] = grill ? ["grillCash", "grillCard"] : ["menuCash", "menuCard"];
  if (card && !cash) bag[cardKey] = nums[0];
  else {
    bag[cashKey] = nums[0];
    if (nums[1]) bag[cardKey] = nums[1];
  }
  return true;
}

function isNoise(line) {
  const t = fold(line);
  return (
    /^(po\s*[-–]\s*pa|pavovska|\+?420|dovoz|rozvoz |jidelna|vase jistota|nasledujici tyden|tydenni|jidelni listek|menu$|tel\b|telefon|alergen|strana )/.test(
      t,
    ) || /https?:|htt:|www\.|@|::|\d{3} \d{3} \d{3}/.test(t)
  );
}

function emptyDay(date) {
  return {
    id: date,
    date,
    soup: "",
    first: "",
    firstGrill: false,
    firstSoldOut: false,
    second: "",
    secondGrill: false,
    secondSoldOut: false,
    third: "",
    thirdGrill: false,
    thirdSoldOut: false,
    closed: false,
  };
}

function finishDay(raw) {
  const day = emptyDay(raw.date);
  const soupClosed = isClosedText(raw.soup);
  const slotClosed = SLOTS.every((slot) => !raw[slot] || isClosedText(raw[slot]));
  const anyClosed = soupClosed || SLOTS.some((slot) => isClosedText(raw[slot] || ""));
  const remaining = SLOTS.some((slot) => raw[slot] && !isClosedText(raw[slot]));
  if (anyClosed && (soupClosed || slotClosed || !remaining)) {
    day.closed = true;
    day.soup = "";
    return day;
  }
  day.soup = soupClosed ? "" : tidyDish(raw.soup);
  for (const slot of SLOTS) {
    const value = raw[slot] || "";
    if (!value || isClosedText(value)) {
      day[slot] = "";
      day[`${slot}Grill`] = false;
    } else {
      day[slot] = tidyDish(value);
      day[`${slot}Grill`] = raw[`${slot}Grill`] === true;
    }
  }
  if (!day.soup && !day.first && !day.second && !day.third) day.closed = true;
  return day;
}

function collectBlocks(lines, today) {
  const blocks = [];
  let current = null;
  let head = null;
  const notes = [];
  const rest = [];
  const fixed = [];

  const pushHead = (weekday, line) => {
    if (!current || (weekday <= (head?.weekday ?? 9) && current.heads.length)) {
      current = { heads: [] };
      blocks.push(current);
    }
    const resolved = resolveDate(line, weekday, today);
    head = { weekday, line, date: resolved?.iso || "", note: resolved?.note || "", lines: [] };
    current.heads.push(head);
    if (resolved?.note === "year") {
      const bits = parseDateBits(line);
      fixed.push(`${DAY_NAMES[weekday]} ${bits.d}. ${bits.m}.: rok ${bits.y}, patří tam ${resolved.iso.slice(0, 4)}.`);
    }
  };

  for (const line of lines) {
    const weekday = weekdayOf(line);
    if (weekday) {
      pushHead(weekday, line);
      continue;
    }
    if (!head || /^\W*n[aá]sleduj[ií]c[ií]/i.test(line)) rest.push(line);
    else head.lines.push(line);
  }

  const weeks = [];
  for (const block of blocks) {
    const votes = new Map();
    for (const item of block.heads) {
      if (!item.date) continue;
      const monday = mondayOf(item.date);
      votes.set(monday, (votes.get(monday) || 0) + 1);
    }
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    if (!ranked.length) continue;
    const monday = ranked[0][0];
    const week = { monday, days: [] };
    for (const item of block.heads) {
      const date = addDays(monday, item.weekday - 1);
      const info = isoOk(date);
      const bits = parseDateBits(item.line);
      if (bits && (bits.d !== info.d || bits.m !== info.m)) {
        fixed.push(
          `${DAY_NAMES[item.weekday]}: datum ${bits.d}. ${bits.m}., patří tam ${info.d}. ${info.m}.`,
        );
      }
      week.days.push({ date, label: `${DAY_NAMES[item.weekday]} ${info.d}. ${info.m}. ${info.y}`, lines: item.lines });
    }
    weeks.push(week);
  }
  return { weeks, notes, rest, fixed };
}

export function parseMenuText(text, { today = new Date().toISOString().slice(0, 10), previous = DEFAULT_MENU } = {}) {
  const cleaned = String(text || "")
    .normalize("NFC")
    .replace(/[\u00a0\u2007\u202f]/g, " ")
    .replace(/[\u00ad\u200b\ufeff]/g, "")
    .replace(/([^\n])[ \t]+(?=polévka\s*[:\-–])/giu, "$1\n")
    .replace(/([^\n]) +(?=(?:III|II|I)\s*[.)]\s*\p{L})/gu, "$1\n");
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").replace(/^[•·▪*\-–]\s+/, "").trim())
    .filter(Boolean);

  const { weeks, rest, fixed } = collectBlocks(lines, today);
  const trouble = [];
  const priceBag = {};
  for (const line of rest) readPrices(line, priceBag);

  const days = [];
  const wishes = [];
  const wishByDate = new Map();
  for (const week of weeks) {
    for (const item of week.days) {
      const raw = { date: item.date, soup: "", first: "", second: "", third: "" };
      for (const line of item.lines) {
        const soup = parseSoup(line);
        if (soup !== null) {
          raw.soup = soup;
          continue;
        }
        const slot = parseSlot(line);
        if (slot) {
          const grill = splitGrill(slot.rest);
          raw[slot.slot] = grill.name;
          raw[`${slot.slot}Grill`] = grill.grill;
          continue;
        }
        if (readPrices(line, priceBag)) continue;
        if (/přej|svát|štěst|zdrav|dovolen|zavřen|otevř/iu.test(line)) {
          wishByDate.set(item.date, [...(wishByDate.get(item.date) || []), line]);
          if (isClosedText(line) && !raw.first && !raw.soup) raw.soup = "ZAVŘENO";
          continue;
        }
        if (/změna menu|jídelna|hanuš|příjemné posezení|personál|menu vyhrazena|^změna$|^menu$/iu.test(line) || isNoise(line)) continue;
        if (line.replace(/[^\p{L}]/gu, "").length > 3) {
          trouble.push(`${item.label}: nevím, kam patří „${line.slice(0, 60)}“.`);
        }
      }
      days.push(finishDay(raw));
    }
  }

  const upcoming = days.filter((day) => day.date >= today || mondayOf(day.date) >= mondayOf(today));
  const chosen = upcoming.length ? upcoming : days.slice(-5);
  days.length = 0;
  days.push(...chosen);
  for (const day of days) wishes.push(...(wishByDate.get(day.date) || []));
  for (const line of rest) {
    if (/přej|svát|štěst|zdrav|dovolen|otevř/iu.test(line) && !isNoise(line)) wishes.push(line);
  }

  if (!days.length) {
    return {
      menu: null,
      fixed,
      trouble: trouble.length ? trouble : ["Na stránce s menu nejsou žádné dny s datem."],
    };
  }

  const { prices, trouble: priceTrouble } = guardPrices(priceBag, previous?.prices);
  let holidayNote = wishes
    .join(" ")
    .replace(/kuchyně, vám/giu, "kuchyně vám")
    .replace(/\s*[:;]-?\)/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 400)
    .trim();
  if ((!holidayNote || /příjemné posezení/iu.test(holidayNote)) && previous?.holidayNote) {
    holidayNote = previous.holidayNote;
  }

  const menu = {
    days,
    holidayNote,
    reservation: lines.some((line) => /změna menu/iu.test(line))
      ? "Změna menu vyhrazena."
      : previous?.reservation || DEFAULT_MENU.reservation,
    signature: previous?.signature || DEFAULT_MENU.signature,
    prices,
  };

  return { menu, fixed, trouble: [...trouble, ...priceTrouble] };
}

export function parseMenuHtml(html, options) {
  return parseMenuText(htmlToText(html), options);
}

export function menuFingerprint(menu) {
  return JSON.stringify({
    holidayNote: menu?.holidayNote || "",
    reservation: menu?.reservation || "",
    signature: menu?.signature || "",
    prices: menu?.prices || CONFIRMED_PRICES,
    days: (menu?.days || []).map((day) => ({
      date: day.date,
      soup: day.soup,
      first: day.first,
      firstGrill: !!day.firstGrill,
      second: day.second,
      secondGrill: !!day.secondGrill,
      third: day.third,
      thirdGrill: !!day.thirdGrill,
      closed: !!day.closed,
    })),
  });
}
