// How long the pages take to load in Safari's engine, with the old and with the new code.
//   node load.mjs <old|new> <round> <pages at once>
import { createRequire } from "node:module";
const [label, round, together] = [process.argv[2], process.argv[3], Number(process.argv[4] ?? 6)];
const playwright = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const base = "http://127.0.0.1:3100";
const browser = await playwright.webkit.launch();
const sizes = [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 820, height: 1180 }, { width: 1366, height: 768 }, { width: 360, height: 800 }, { width: 667, height: 375 }];

async function visit(path, viewport) {
  const context = await browser.newContext({ viewport, locale: "he-IL" });
  const page = await context.newPage();
  const open = new Map();
  page.on("request", (request) => open.set(request, Date.now()));
  for (const name of ["requestfinished", "requestfailed"]) page.on(name, (request) => open.delete(request));
  const started = Date.now();
  let state = "";
  const slow = setTimeout(async () => {
    const waiting = [...open].map(([request, since]) => `${request.resourceType()} ${request.url().replace(base, "").slice(0, 90)} ${Date.now() - since}ms`);
    const ready = await Promise.race([page.evaluate(() => document.readyState).catch((error) => error.message.slice(0, 60)), new Promise((done) => setTimeout(done, 3000, "no answer"))]);
    state = `${label} ${path} ${viewport.width}: after 12 s ${ready}; open: ${waiting.join(" | ") || "nothing"}`;
    console.log("SLOW", state);
  }, 12_000);
  let time;
  try {
    await page.goto(base + path, { waitUntil: "load", timeout: 60_000 });
    time = Date.now() - started;
  } catch (error) {
    time = Infinity;
    console.log("NEVER", label, path, viewport.width, error.message.split("\n")[0]);
  }
  clearTimeout(slow);
  await Promise.race([context.close(), new Promise((done) => setTimeout(done, 5000))]);
  return time;
}

for (const path of ["/", "/en", "/blog/website-cost-israel", "/services/website-development"]) {
  const times = [];
  for (let set = 0; set < 3; set += 1) {
    for (let from = 0; from < sizes.length; from += together) {
      times.push(...await Promise.all(sizes.slice(from, from + together).map((viewport) => visit(path, viewport))));
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  console.log(`LOAD ${label} round ${round} ${path.padEnd(32)} median ${sorted[Math.floor(sorted.length / 2)]} most ${sorted.at(-1)} of ${sorted.length} | ${times.join(" ")}`);
}
await browser.close();
