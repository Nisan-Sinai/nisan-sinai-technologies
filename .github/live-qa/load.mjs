// How long the pages take to load in Safari's engine, with the old and with the new code.
//   node load.mjs <old|new> <round> <pages at once> <sets>
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const [label, round, together, sets] = [process.argv[2], process.argv[3], Number(process.argv[4]), Number(process.argv[5])];
const playwright = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const base = "http://127.0.0.1:3100";
const paths = (process.env.PATHS ?? "/ /en /blog/website-cost-israel /services/website-development").split(" ");
const sizes = [{ width: 390, height: 844 }, { width: 1366, height: 768 }, { width: 820, height: 1180 }, { width: 360, height: 640 }, { width: 360, height: 800 }, { width: 667, height: 375 }];
const wait = (time, value) => new Promise((done) => setTimeout(done, time, value));
const free = () => { try { return execSync("memory_pressure 2>/dev/null | tail -1", { timeout: 5000 }).toString().replace(/\D+/g, "") + "% free"; } catch { return "?"; } };

async function visit(browser, path, viewport) {
  const context = await browser.newContext({ viewport, locale: "he-IL" });
  const page = await context.newPage();
  const open = new Map();
  page.on("request", (request) => open.set(request, Date.now()));
  for (const name of ["requestfinished", "requestfailed"]) page.on(name, (request) => open.delete(request));
  const started = Date.now();
  let time;
  try {
    await page.goto(base + path, { waitUntil: "load", timeout: 25_000 });
    time = Date.now() - started;
  } catch (error) {
    time = "NEVER";
    const waiting = [...open].map(([request, since]) => `${request.resourceType()} ${request.url().replace(base, "").slice(0, 80)} ${Date.now() - since}ms`);
    const ready = await Promise.race([page.evaluate(() => document.readyState).catch((problem) => problem.message.slice(0, 60)), wait(3000, "no answer")]);
    console.log(`STUCK ${label} ${path} ${viewport.width} ${error.message.split("\n")[0].slice(0, 60)} | page: ${ready} | memory ${free()} | open: ${waiting.slice(0, 8).join(" ; ") || "nothing"}`);
  }
  return { time, context };
}

for (const path of paths) {
  const browser = await playwright.webkit.launch();
  const times = [];
  for (let set = 0; set < sets; set += 1) {
    const pages = await Promise.all(Array.from({ length: together }, (_, index) => visit(browser, path, sizes[(set * together + index) % sizes.length])));
    times.push(...pages.map(({ time }) => time));
    await Promise.race([Promise.all(pages.map(({ context }) => context.close())), wait(5000)]);
  }
  await Promise.race([browser.close(), wait(5000)]);
  const sorted = times.filter(Number).sort((a, b) => a - b);
  console.log(`LOAD ${label} round ${round} ${path.padEnd(31)} median ${sorted[Math.floor(sorted.length / 2)]} most ${sorted.at(-1)} stuck ${times.length - sorted.length} of ${times.length} | ${times.join(" ")} | ${free()}`);
}
process.exit(0);
