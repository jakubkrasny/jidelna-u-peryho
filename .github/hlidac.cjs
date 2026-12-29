/*
 * Hlídač robota s menu. GitHub plánované běhy zdržuje i vynechává, proto si robot po každém čtení sám objedná další.
 * Půl hodiny čeká časovač prostředí „cekani“, takže mezitím nic neběží. Tajný klíč nepotřebuje, stačí mu ten, který
 * GitHub dá každému běhu a po něm ho zruší.
 *
 * node hlidac.cjs   objedná další čtení za půl hodiny
 */
const { GITHUB_API_URL: API = "https://api.github.com", GITHUB_REPOSITORY: REPO, GITHUB_RUN_ID: RUN, GITHUB_REF_NAME: BRANCH = "main", GH_TOKEN, OD } = process.env;
const FLOW = `/repos/${REPO}/actions/workflows/menu.yml`;
/** Kratší čekání znamená, že prostředí nemá nastavený časovač. Pak by se robot spouštěl pořád dokola. */
const LEAST = 15 * 60000;

async function ask(method, path, body) {
  const response = await fetch(API + path, {
    method,
    headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "jidelna-u-peryho-robot" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GitHub odpověděl ${response.status}. ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}

async function next() {
  const waited = OD ? Date.now() - Date.parse(OD) : NaN;
  if (OD && !(waited >= LEAST)) return "::warning::Prostředí „cekani“ nemá časovač na 30 minut, další čtení si robot neobjednal. Čeká na plán GitHubu.";
  const { workflow_runs: runs } = await ask("GET", `${FLOW}/runs?event=workflow_dispatch&per_page=20`);
  if (runs.some((run) => run.status !== "completed" && String(run.id) !== RUN)) return "Další čtení už je objednané.";
  await ask("POST", `${FLOW}/dispatches`, { ref: BRANCH, inputs: { od: new Date().toISOString() } });
  return "Další čtení za půl hodiny.";
}

// Neobjednané čtení nic nerozbije, zbývá plán GitHubu a hosté vidí, kdy bylo menu naposledy ověřené.
next().then(console.log, (error) => console.log(`::warning::${error.message}`));
