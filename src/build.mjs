import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

async function walk(dir, acc = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path, acc);
    else acc.push(path);
  }
  return acc;
}

const FONT_CSS = `@font-face{font-family:Rubik;font-style:normal;font-display:swap;font-weight:400;src:url(/jidelna-u-peryho/fonts/rubik-400.woff2)format("woff2")}@font-face{font-family:Rubik;font-style:normal;font-display:swap;font-weight:500;src:url(/jidelna-u-peryho/fonts/rubik-500.woff2)format("woff2")}@font-face{font-family:Rubik;font-style:normal;font-display:swap;font-weight:600;src:url(/jidelna-u-peryho/fonts/rubik-600.woff2)format("woff2")}@font-face{font-family:Rubik;font-style:normal;font-display:swap;font-weight:700;src:url(/jidelna-u-peryho/fonts/rubik-700.woff2)format("woff2")}@font-face{font-family:Rubik;font-style:normal;font-display:swap;font-weight:800;src:url(/jidelna-u-peryho/fonts/rubik-800.woff2)format("woff2")}`;

function patchHtml(html) {
  let out = html.replace(/@font-face\{font-family:Rubik Variable;[\s\S]*?unicode-range:[^}]+\}/g, "");
  out = out.replace(/@font-face\{font-family:Rubik zatim[\s\S]*?line-gap-override:0%\}/g, "");
  out = out.replace(/@font-face\{font-family:Rubik zatim A[\s\S]*?line-gap-override:0%\}/g, "");
  if (!out.includes("rubik-400.woff2")) {
    out = out.replace("<style>", `<style>${FONT_CSS}`);
  }
  out = out.replace(/"Rubik Variable", "Rubik zatim", "Rubik zatim A", Rubik, "Liberation Sans", sans-serif/g, 'Rubik, "Liberation Sans", sans-serif');
  out = out.replace(/Rubik Variable,Rubik,Arial,sans-serif/g, "Rubik, Arial, sans-serif");
  out = out.replace(/Rubik Variable, Rubik, sans-serif/g, "Rubik, sans-serif");
  out = out.replace(
    /<link rel="preload" as="font" type="font\/woff2" crossorigin="" href="\/jidelna-u-peryho\/_next\/static\/media\/rubik-cs\.[^"]+"\/>/,
    '<link rel="preload" as="font" type="font/woff2" crossorigin="" href="/jidelna-u-peryho/fonts/rubik-400.woff2"/><link rel="preload" as="font" type="font/woff2" crossorigin="" href="/jidelna-u-peryho/fonts/rubik-700.woff2"/>',
  );
  if (!out.includes("/jidelna-u-peryho/resilience.js")) {
    out = out.replace(
      "</head>",
      '<link rel="stylesheet" href="/jidelna-u-peryho/polish.css"/><script src="/jidelna-u-peryho/resilience.js"></script><script src="/jidelna-u-peryho/privacy.js" defer></script></head>',
    );
  }
  return out;
}

async function main() {
  await mkdir(join(ROOT, "fonts"), { recursive: true });
  await mkdir(join(ROOT, "apps-script"), { recursive: true });
  await cp(join(ROOT, "src/web/sw.js"), join(ROOT, "sw.js"));
  await cp(join(ROOT, "src/web/resilience.js"), join(ROOT, "resilience.js"));
  await cp(join(ROOT, "src/web/privacy.js"), join(ROOT, "privacy.js"));
  await cp(join(ROOT, "src/web/polish.css"), join(ROOT, "polish.css"));
  await mkdir(join(ROOT, "apps-script"), { recursive: true });

  const htmlFiles = (await walk(ROOT)).filter((f) => f.endsWith("index.html") || f.endsWith("404.html"));
  for (const file of htmlFiles) {
    const html = await readFile(file, "utf8");
    await writeFile(file, patchHtml(html));
  }

  for (const file of (await walk(join(ROOT, "_next/static/chunks"))).filter((f) => f.endsWith(".css"))) {
    let css = await readFile(file, "utf8");
    css = css.replace(/"Rubik Variable", "Rubik zatim", "Rubik zatim A", Rubik, "Liberation Sans", sans-serif/g, 'Rubik, "Liberation Sans", sans-serif');
    css = css.replace(/Rubik Variable,Rubik,Arial,sans-serif/g, "Rubik, Arial, sans-serif");
    css = css.replace(/Rubik Variable, Rubik, sans-serif/g, "Rubik, sans-serif");
    css = css.replace(/Rubik Variable/g, "Rubik");
    await writeFile(file, css);
  }

  const staticFiles = (await walk(join(ROOT, "_next/static"))).map((f) => "/" + relative(ROOT, f).replaceAll("\\", "/"));
  const extra = [
    "/jidelna-u-peryho/menu.json",
    "/jidelna-u-peryho/config.json",
    "/jidelna-u-peryho/resilience.js",
    "/jidelna-u-peryho/privacy.js",
    "/jidelna-u-peryho/polish.css",
    "/jidelna-u-peryho/fonts/rubik-400.woff2",
    "/jidelna-u-peryho/fonts/rubik-500.woff2",
    "/jidelna-u-peryho/fonts/rubik-600.woff2",
    "/jidelna-u-peryho/fonts/rubik-700.woff2",
    "/jidelna-u-peryho/fonts/rubik-800.woff2",
  ];
  await writeFile(
    join(ROOT, "precache.json"),
    JSON.stringify(
      [...staticFiles.map((f) => "/jidelna-u-peryho" + f.replace("/jidelna-u-peryho", "")), ...extra].filter(
        (f, i, a) => a.indexOf(f) === i,
      ),
    ),
  );

  // Immediate SW registration instead of the old 5s delay.
  for (const chunk of ["3fta6fx_cbm3i.js"]) {
    const path = join(ROOT, "_next/static/chunks", chunk);
    let js = await readFile(path, "utf8");
    js = js.replace(
      'window.setTimeout(()=>{f.p&&"serviceWorker"in navigator&&navigator.serviceWorker.register((0,f.v)("/sw.js"),{updateViaCache:"none"}).catch(()=>void 0)},5e3)',
      'f.p&&"serviceWorker"in navigator&&navigator.serviceWorker.register((0,f.v)("/sw.js"),{updateViaCache:"none"}).catch(()=>void 0)',
    );
    await writeFile(path, js);
  }

  // ForgetMe: drop owner/demo order keys from the guest wipe list.
  {
    const path = join(ROOT, "_next/static/chunks/31d3726wkhz5p.js");
    let js = await readFile(path, "utf8");
    js = js.replace(
      '"jidelna-u-peryho-demo-orders","jidelna-u-peryho-demo-inquiries","jidelna-u-peryho-demo-subscribers",',
      "",
    );
    await writeFile(path, js);
  }

  // Stable portrait framing: less zoom pumping, bias to the tray on the right.
  for (const chunk of ["11aa9yg9x9x8f.js", "0l25v_mzrobcr.js"]) {
    const path = join(ROOT, "_next/static/chunks", chunk);
    let js = await readFile(path, "utf8");
    js = js.replace(
      "f=[[1.35,1],[1.62,.77],[1.95,.77],[2.16,.68],[2.33,.7],[2.42,.77],[2.56,.8],[2.66,.86],[2.74,.89],[2.8,.94],[3.05,1]]",
      "f=[[1.35,.96],[1.62,.94],[1.95,.93],[2.16,.92],[2.33,.93],[2.42,.94],[2.56,.95],[2.66,.96],[2.74,.97],[2.8,.98],[3.05,1]]",
    );
    js = js.replace(
      "p=.5+Math.max(-1,Math.min(1,.42*b.x))*n*d,q=.5-Math.max(-1,Math.min(1,.5*b.y))*o*d;return p=Math.max(j/2,Math.min(p,1-j/2,c>1?.5+(1-i)*.5+i*(l-j/2-.5):l-j/2)),{w:j,h:k,cx:p,cy:q}",
      "p=.5+Math.max(-1,Math.min(1,.42*b.x))*n*d+(c>1?0:.07),q=.5-Math.max(-1,Math.min(1,.5*b.y))*o*d;return p=Math.max(j/2,Math.min(p,1-j/2,c>1?.5+(1-i)*.5+i*(l-j/2-.5):l-j/2)),{w:j,h:k,cx:p,cy:q}",
    );
    await writeFile(path, js);
  }

  // Softer optical flow so glass doors and oven edges stop wobbling.
  {
    const path = join(ROOT, "_next/static/chunks/3ze--e2azuix9.js");
    let js = await readFile(path, "utf8");
    js = js.replace("c*=1.-dot(s,s)*.1;", "c*=1.-dot(s,s)*.04;");
    js = js.replace("m.uPower.value=z[j]", "m.uPower.value=.28*z[j]");
    js = js.replace("m.uLight.value=d.light", "m.uLight.value=1");
    await writeFile(path, js);
  }

  // Force light Správa even if a phone still has the old dark flag.
  {
    const path = join(ROOT, "_next/static/chunks/3hm7der788ugx.js");
    let js = await readFile(path, "utf8");
    js = js.replace('as("dark"===window.localStorage.getItem(cS))', "as(!1)");
    js = js.replace('"data-theme":aq?"dark":"light"', '"data-theme":"light"');
    await writeFile(path, js);
  }

  console.log("Sestavení hotové: písma, SW, odolnost, soukromí a průchod.");
}

main();
