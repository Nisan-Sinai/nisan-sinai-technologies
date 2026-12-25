// Google Lighthouse, three runs for each page, the middle one counts.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { BASE, OUT, reporter } from "./lib.mjs";
const [form, ...paths] = process.argv.slice(2);
const r = reporter(`lighthouse-${form}-${paths[0].replace(/\W+/g, "_")}`);
mkdirSync(`${OUT}/lighthouse`, { recursive: true });
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const path of paths) {
  const runs = [];
  for (let run = 0; run < 3; run += 1) {
    const file = `${OUT}/lighthouse/${form}${path.replace(/\W+/g, "_")}-${run}.json`;
    try {
      execFileSync("npx", ["-y", "lighthouse@latest", BASE + path, "--output=json", `--output-path=${file}`, "--quiet", "--chrome-flags=--headless=new --no-sandbox", ...(form === "desktop" ? ["--preset=desktop"] : [])], { stdio: ["ignore", "ignore", "pipe"], timeout: 120_000 });
      runs.push(JSON.parse(readFileSync(file)));
    } catch (error) { console.log(`run failed ${path}: ${String(error.stderr ?? error.message).slice(-300)}`); }
  }
  if (!runs.length) { r.check(`lighthouse ran ${path}`, false); continue; }
  const score = (key) => middle(runs.map((run) => Math.round((run.categories[key]?.score ?? 0) * 100)));
  const value = (key) => middle(runs.map((run) => run.audits[key]?.numericValue ?? 0));
  r.info(`scores ${form} ${path}`, { version: runs[0].lighthouseVersion, performance: score("performance"), accessibility: score("accessibility"), "best-practices": score("best-practices"), seo: score("seo"),
    firstTextMs: Math.round(value("first-contentful-paint")), mainContentMs: Math.round(value("largest-contentful-paint")), blockingMs: Math.round(value("total-blocking-time")), shift: Number(value("cumulative-layout-shift").toFixed(3)), speedIndexMs: Math.round(value("speed-index")), kb: Math.round(value("total-byte-weight") / 1024), serverMs: Math.round(value("server-response-time")) });
  const last = runs.at(-1);
  const weak = Object.values(last.categories).flatMap((category) => category.auditRefs.map((ref) => last.audits[ref.id]).filter((audit) => audit.score !== null && audit.score < 0.9 && !["informative", "manual", "notApplicable"].includes(audit.scoreDisplayMode)).map((audit) => `${category.id}: ${audit.id} ${audit.displayValue ?? ""}`));
  r.info(`below 90 ${form} ${path}`, [...new Set(weak)]);
}
r.done();
