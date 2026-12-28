import test from "node:test";
import assert from "node:assert/strict";
import { parseMenuText, menuFingerprint } from "../src/menu/parse.mjs";
import { guardPrices, CONFIRMED_PRICES } from "../src/menu/prices.mjs";

const TODAY = "2026-12-28";

test("I. ZAVŘENO se nebere jako jídlo za 160 Kč", () => {
  const text = `
Pondělí - 4.1. 2027
Polévka - Křenová
I. ZAVŘENO
II. Smažený sýr, hranolky
MENU HOTOVOST 160,-
`;
  const { menu } = parseMenuText(text, { today: TODAY });
  const day = menu.days.find((d) => d.date === "2027-01-04");
  assert.ok(day);
  assert.notEqual(day.first, "Zavřeno");
  assert.notEqual(day.first, "ZAVŘENO");
  assert.equal(day.first, "");
  assert.equal(day.second.startsWith("Smažený sýr"), true);
  assert.equal(menu.prices.menuCash, 160);
});

test("Polévka – ZAVŘENO nenechá staré jídlo", () => {
  const previous = {
    ...CONFIRMED_PRICES,
    days: [
      {
        id: "2027-01-05",
        date: "2027-01-05",
        soup: "Gulášová",
        first: "Staré jídlo, které má zmizet",
        firstGrill: false,
        second: "Druhé staré",
        third: "",
      },
    ],
    prices: CONFIRMED_PRICES,
  };
  const text = `
Úterý - 5.1.2027
Polévka – ZAVŘENO
I. ZAVŘENO
II. ZAVŘENO
`;
  const { menu } = parseMenuText(text, { today: TODAY, previous });
  const day = menu.days.find((d) => d.date === "2027-01-05");
  assert.equal(day.closed, true);
  assert.equal(day.soup, "");
  assert.equal(day.first, "");
  assert.equal(day.second, "");
  assert.doesNotMatch(JSON.stringify(day), /Staré jídlo/);
});

test("prázdný nebo zavřený den zůstane v týdnu jako zavřeno", () => {
  const text = `
Pondělí - 4.1. 2027
Polévka - Křenová
I. Pikantní flamendr, hranolky
Úterý - 5.1.2027
ZAVŘENO
Středa - 6.1.2027
Polévka - Hovězí
I. Výpečky, zelí
`;
  const { menu } = parseMenuText(text, { today: TODAY });
  assert.equal(menu.days.length, 3);
  const tue = menu.days.find((d) => d.date === "2027-01-05");
  assert.ok(tue, "úterý nesmí tiše zmizet");
  assert.equal(tue.closed, true);
});

test("staré ceny 150/165 z Webnode nepřepíšou 160/180", () => {
  const text = `
Pondělí - 4.1. 2027
Polévka - Křenová
I. Flamendr, hranolky
MENU HOTOVOST 150,-
MENU STRAVENKA 155,-
GRIL HOTOVST 165,-
GRIL STRAVENKA 170,-
`;
  const { menu, trouble } = parseMenuText(text, { today: TODAY });
  assert.deepEqual(menu.prices, CONFIRMED_PRICES);
  assert.ok(trouble.some((t) => /160/.test(t) && /180/.test(t)));
});

test("guardPrices drží potvrzený ceník", () => {
  const { prices } = guardPrices({ menuCash: 150, menuCard: 155, grillCash: 165, grillCard: 170 });
  assert.deepEqual(prices, CONFIRMED_PRICES);
});

test("změna vzkazu kuchyně změní otisk pro PDF", () => {
  const a = parseMenuText(
    `Pondělí - 4.1. 2027\nPolévka - Křenová\nI. Flamendr\nPersonál kuchyně vám přeje hezký den.`,
    { today: TODAY },
  ).menu;
  const b = parseMenuText(
    `Pondělí - 4.1. 2027\nPolévka - Křenová\nI. Flamendr\nPersonál kuchyně vám přeje hodně zdraví v novém roce.`,
    { today: TODAY },
  ).menu;
  assert.notEqual(menuFingerprint(a), menuFingerprint(b));
});

test("aktuální lístek z Webnode se přečte s opraveným rokem", () => {
  const text = `
Pondělí - 4.1. 2027
Polévka - Křenová ( krémová )
I. Pikantní flamendr, hranolky dušená rýže
II. Smažený sýr, hranolky, vařené brambory, naše tatarská omáčka
III. Čočka na kyselo s klobáskou, chléb, okurka, osmažená cibulka
Středa - 6.1.2026
Polévka - Hovězí s těstovinou
I. Vepřové výpečky, bílé zelí, naše houskové knedlíky
II. 1/2 Pečené kuře, chléb, okurka, křen, hořčice, beraní rohy
III. Naše švestková žemlovka s tvarohem sypaná cukrem
MENU HOTOVOST 160,-
GRIL HOTOVST 180,-
`;
  const { menu, fixed } = parseMenuText(text, { today: TODAY });
  assert.equal(menu.days[0].first.startsWith("Pikantní flamendr"), true);
  const wed = menu.days.find((d) => d.date === "2027-01-06");
  assert.ok(wed);
  assert.ok(fixed.some((n) => /2026/.test(n) && /2027/.test(n)));
  assert.equal(menu.prices.grillCash, 180);
});
