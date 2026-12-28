/** Potvrzené ceny U Peryho. Webnode občas ještě ukazuje staré 150/165. */
export const CONFIRMED_PRICES = Object.freeze({
  menuCash: 160,
  menuCard: 160,
  grillCash: 180,
  grillCard: 180,
});

const STALE = new Set([150, 155, 165, 170]);

export function isConfirmedPriceSet(prices) {
  if (!prices || typeof prices !== "object") return false;
  return (
    Number(prices.menuCash) === 160 &&
    Number(prices.menuCard) === 160 &&
    Number(prices.grillCash) === 180 &&
    Number(prices.grillCard) === 180
  );
}

/**
 * Nikdy nenechá starší nižší ceny z Webnode přepsat potvrzený ceník.
 * Když Webnode pošle 160/180, převezme je. Jinak nechá 160/180.
 */
export function guardPrices(incoming, previous = CONFIRMED_PRICES) {
  const next = { ...CONFIRMED_PRICES };
  const trouble = [];
  const src = incoming && typeof incoming === "object" ? incoming : {};
  const seen = ["menuCash", "menuCard", "grillCash", "grillCard"]
    .map((key) => Number(src[key]))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (seen.some((n) => STALE.has(n))) {
    trouble.push(
      `Na Webnode jsou staré ceny (${seen.join("/")} Kč). Nechávám potvrzených 160 Kč menu a 180 Kč gril.`,
    );
  } else if (seen.length && !isConfirmedPriceSet({ ...CONFIRMED_PRICES, ...src })) {
    const menu = Number(src.menuCash) || Number(src.menuCard);
    const grill = Number(src.grillCash) || Number(src.grillCard);
    if (menu && menu !== 160) {
      trouble.push(`Cena menu ${menu} Kč nesedí s potvrzenými 160 Kč, nechávám 160 Kč.`);
    }
    if (grill && grill !== 180) {
      trouble.push(`Cena grilu ${grill} Kč nesedí s potvrzenými 180 Kč, nechávám 180 Kč.`);
    }
  }

  if (previous && !isConfirmedPriceSet(previous) && isConfirmedPriceSet(next)) {
    trouble.push("Ceník na webu jsem srovnal na 160 Kč menu a 180 Kč gril.");
  }

  return { prices: next, trouble };
}
