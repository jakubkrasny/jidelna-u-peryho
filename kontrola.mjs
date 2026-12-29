/**
 * Kontrola provozu přenášení menu. Jen čte veřejné údaje, nic nemění a heslo nepotřebuje.
 *   node kontrola.mjs [repozitář] [hodin]      třeba: node kontrola.mjs jakubkrasny/u-peryho-zkouska 24
 * Skončí nulou, když je všechno v mezích, jedničkou, když ne, a dvojkou, když se údaje nedaly načíst.
 */
const [repo = "jakubkrasny/jidelna-u-peryho", hours = "24"] = process.argv.slice(2);
const API = process.env.KONTROLA_API ?? "https://api.github.com", WEB = process.env.KONTROLA_WEB ?? `https://${repo.split("/")[0]}.cz/${repo.split("/")[1]}/`;
const now = process.env.KONTROLA_TED ? Date.parse(process.env.KONTROLA_TED) : Date.now(), since = now - Number(hours) * 3600000;
const LIMITS = { gap: 60, night: 180 };
const stop = (text) => {
  console.error(text);
  process.exit(2);
};
const get = async (url) => {
  const name = url.startsWith(API) ? "GitHub" : "Web";
  const response = await fetch(url, { headers: { accept: "application/vnd.github+json", "user-agent": "kontrola-menu" }, signal: AbortSignal.timeout(20000) }).catch(() => stop(`${name} neodpovídá. Zkus to za chvíli znovu.`));
  if (name === "GitHub" && [403, 429].includes(response.status)) stop("GitHub teď další dotazy bez přihlášení nepustí, za hodinu jich dovolí jen pár desítek. Zkus to později.");
  if (!response.ok) stop(`${name} odpověděl ${response.status}: ${url}`);
  return response.json();
};
const time = (value) => new Date(value).toLocaleString("cs-CZ", { timeZone: "Europe/Prague", weekday: "short", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
const day = (value) => new Date(value).toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
let wrong = 0;
const say = (fine, text) => {
  if (!fine) wrong += 1;
  console.log(`${fine ? "ano" : "NE "}  ${text}`);
};

const runs = [];
for (let page = 1; page <= 10; page += 1) {
  const { workflow_runs: part } = await get(`${API}/repos/${repo}/actions/workflows/menu.yml/runs?per_page=100&page=${page}`);
  runs.push(...part);
  if (part.length < 100 || Date.parse(part.at(-1).created_at) < since) break;
}
const done = runs.filter((run) => run.status === "completed" && Date.parse(run.updated_at) >= since).sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at));
const good = done.filter((run) => run.conclusion === "success"), red = done.filter((run) => run.conclusion === "failure");
// Období začíná prvním čtením v něm, ať nově založený repozitář nevypadá jako výpadek.
const times = good.map((run) => Date.parse(run.updated_at)), gaps = [...times.slice(1), now].map((at, k) => [(at - times[k]) / 60000, times[k]]);
const [longest, from] = gaps.sort((a, b) => b[0] - a[0])[0] ?? [Infinity, since];
const span = times.length ? (now - times[0]) / 3600000 : 0;

console.log(`${repo}, posledních ${hours} hodin do ${time(now)}\n`);
say(good.length > 0, `povedených čtení ${good.length}, z toho podle plánu GitHubu ${good.filter((run) => run.event === "schedule").length}`);
say(good.length >= Math.floor(span * 1.6), `za půlhodinou by jich mělo být aspoň ${Math.floor(span * 1.6)}`);
say(longest <= LIMITS.gap, `nejdelší mezera ${Number.isFinite(longest) ? `${Math.round(longest)} minut (od ${time(from)})` : "bez jediného čtení"}, mez je ${LIMITS.gap}`);
const waiting = runs.filter((run) => ["waiting", "queued", "pending", "in_progress", "requested"].includes(run.status));
say(waiting.length >= 1 && waiting.length <= 2, `další čtení objednané: ${waiting.length}`);
console.log(`     červených běhů ${red.length}${red.length ? `, poslední ${time(red.at(-1).updated_at)}: ${red.at(-1).html_url}` : ""}`);
const { open_issues_count: issues } = await get(`${API}/repos/${repo}`);
say(issues === 0, `veřejných úkolů ${issues}`);
const menu = await get(`${WEB}menu.json?kontrola=${now}`), seen = Date.parse(menu.overeno ?? "");
say(Boolean(seen), menu.overeno ? `web ukazuje ověření ${time(seen)}` : "web čas ověření nemá, běží na něm starší robot");
if (seen) say(day(seen) === day(now) || now - seen <= LIMITS.night * 60000, `od ověření zapsaného na webu uběhlo ${Math.round((now - seen) / 60000)} minut, má být z téhož dne`);
say(!menu.vypadek, menu.vypadek ? `Webnode nejde přečíst od ${time(menu.vypadek.od)}` : "Webnode jde přečíst");
say((menu.potize ?? []).length === 0, (menu.potize ?? []).length ? `na Webnode nesedí: ${menu.potize.join(" ")}` : "na lístku nic nechybí");
const days = menu.menu.days.map((item) => item.date).sort();
console.log(`     na webu jsou dny ${days[0]} až ${days.at(-1)}`);
console.log(`\n${wrong ? `Nesedí ${wrong}.` : "Všechno je v mezích."}`);
process.exitCode = wrong ? 1 : 0;
