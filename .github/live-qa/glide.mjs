// A link of the menu inside the home page: when does the page start to move, when does it arrive, and where?
// Two versions of the same build take turns: "new" as it is, "old" without the note that is written into the new entry.
//   node glide.mjs <engine> <rounds> <at the same time>
import { createRequire } from "node:module";
const playwright = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const [engine = "chromium", rounds = "8", together = "3"] = process.argv.slice(2);
const base = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const browser = await playwright[engine].launch();
const results = [];
const jobs = [];
for (let round = 0; round < Number(rounds); round += 1) for (const [size, viewport] of [["computer", { width: 1366, height: 800 }], ["phone", { width: 390, height: 760 }]]) for (const section of ["#services", "#blog"]) for (const version of round % 2 ? ["old", "new"] : ["new", "old"]) jobs.push({ size, viewport, section, version });
const work = async ({ size, viewport, section, version }) => {
  const context = await browser.newContext({ viewport, locale: "he-IL" });
  await context.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
  if (version === "old") await context.addInitScript(() => addEventListener("popstate", (event) => { if (!event.state) event.stopImmediatePropagation(); }, true));
  const page = await context.newPage();
  await page.goto(base + "/"); await page.waitForFunction(() => history.state?.__NA, undefined, { timeout: 30_000 }); await page.waitForTimeout(300);
  await page.evaluate((hash) => {
    window.track = []; const start = performance.now();
    const from = { t: null };
    addEventListener("click", () => { from.t = performance.now(); }, { capture: true, once: true });
    const timer = setInterval(() => { if (from.t !== null) window.track.push([Math.round(performance.now() - from.t), Math.round(scrollY)]); if (performance.now() - start > 9000) clearInterval(timer); }, 25);
    window.goal = () => Math.round(document.querySelector(hash).getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop));
  }, section);
  if (size === "phone") { await page.locator(".mobile-menu-button").click(); await page.evaluate(() => { window.track.length = 0; }); }
  // The first click only opened the menu on a phone, so the clock starts again with the link.
  await page.evaluate(() => { window.zero = null; addEventListener("click", () => { window.zero = performance.now(); window.track = []; const t = window.zero; const timer = setInterval(() => { window.track.push([Math.round(performance.now() - t), Math.round(scrollY)]); if (performance.now() - t > 5000) clearInterval(timer); }, 25); }, { capture: true, once: true }); });
  await page.locator(`${size === "phone" ? ".mobile-menu-panel" : ".desktop-nav"} a[href="${section}"]`).click();
  await page.waitForTimeout(4200);
  const { track, goal, note } = await page.evaluate(() => ({ track: window.track, goal: window.goal(), note: Boolean(history.state?.__NA) }));
  const moved = track.find(([, y]) => y > 3)?.[0] ?? null, end = track.at(-1)?.[1] ?? null, arrived = track.find(([, y]) => Math.abs(y - end) < 3)?.[0] ?? null;
  let longest = 0; for (let i = 1; i < track.length; i += 1) longest = Math.max(longest, track[i][0] - track[i - 1][0]);
  results.push({ size, section, version, moved, arrived, off: end - goal, note, longest });
  await context.close();
};
await Promise.all(Array.from({ length: Number(together) }, async () => { while (jobs.length) await work(jobs.shift()); }));
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const size of ["computer", "phone"]) for (const section of ["#services", "#blog"]) for (const version of ["old", "new"]) {
  const list = results.filter((r) => r.size === size && r.section === section && r.version === version);
  console.log(engine, size.padEnd(8), section.padEnd(9), version, "starts after", list.map((r) => r.moved).sort((a, b) => a - b).join(","), "| arrives after", middle(list.map((r) => r.arrived)), "most", Math.max(...list.map((r) => r.arrived)), "| off by", [...new Set(list.map((r) => r.off))].join(","), "| note", [...new Set(list.map((r) => r.note))].join(","), "| longest pause", Math.max(...list.map((r) => r.longest)));
}
const wrong = results.filter((r) => Math.abs(r.off) > 12 || r.moved === null);
console.log(wrong.length ? `FAIL ${wrong.length} did not arrive ${JSON.stringify(wrong)}`.slice(0, 1500) : `== glide-${engine}: all ${results.length} arrived`);
await browser.close();
