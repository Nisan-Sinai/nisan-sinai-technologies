// With the consent strip still open: which stops of the keyboard end up under it?
import { createRequire } from "node:module";
const engine = process.argv[2] ?? "chromium";
const playwright = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const key = engine === "webkit" ? "Alt+Tab" : "Tab";
const base = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const browser = await playwright[engine].launch();
const sizes = { phone: { width: 390, height: 844 }, small: { width: 360, height: 640 }, tablet: { width: 820, height: 1180 }, computer: { width: 1366, height: 768 }, tall: { width: 360, height: 800 }, sideways: { width: 667, height: 375 } };
await Promise.all(Object.entries(sizes).map(async ([size, viewport]) => {
  for (const path of ["/", "/blog/website-cost-israel"]) {
    const context = await browser.newContext({ viewport, locale: "he-IL" });
    const page = await context.newPage();
    await page.goto(base + path, { waitUntil: "load" });
    await page.addStyleTag({ content: "html { scroll-behavior: auto !important }" });
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--consent-room"), undefined, { timeout: 20_000 }).catch(() => console.log("no room", size, path));
    await page.waitForTimeout(500);
    const strip = await page.evaluate(() => { const el = document.querySelector(".analytics-consent"); if (!el) return null; const box = el.getBoundingClientRect(); return { top: Math.round(box.top), bottom: Math.round(box.bottom), left: Math.round(box.left), right: Math.round(box.right), place: getComputedStyle(el).position }; });
    const names = [];
    let whole = 0, part = 0, stops = 0, inStrip = [];
    for (; stops < 140; stops += 1) {
      await page.keyboard.press(key);
      await page.waitForTimeout(engine === "chromium" ? 15 : 40);
      const stop = await page.evaluate(() => {
        const el = document.activeElement, strip = document.querySelector(".analytics-consent");
        if (!el || el === document.body) return null;
        const a = el.getBoundingClientRect(), b = strip?.getBoundingClientRect();
        const name = (el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 26);
        if (!b) return { name, state: "no strip" };
        if (strip.contains(el)) return { name, state: "in" };
        const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)), h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        const share = (w * h) / (a.width * a.height || 1);
        const onTop = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
        if (strip.contains(onTop)) return { name: "(middle) " + name, state: "whole" };
        return { name, box: [a.top, a.bottom, b.top].map(Math.round).join("/"), state: share > 0.99 ? "whole" : share > 0 ? "part" : "clear" };
      });
      if (!stop) break;
      if (stop.state === "whole") { whole += 1; names.push(stop.name); }
      if (stop.state === "part") { part += 1; names.push("(part) " + stop.name + " " + stop.box); }
      if (stop.state === "in") inStrip.push(stops);
    }
    console.log(whole ? "BAD " : "good", engine, size, path, JSON.stringify({ strip, stops, whole, part, inStrip, names: names.slice(0, 12) }));
    await context.close();
  }
}));
// The field to correct, with the strip still open: it has to stand between the header and the strip.
await Promise.all(Object.entries(sizes).map(async ([size, viewport]) => {
  const context = await browser.newContext({ viewport, locale: "he-IL" });
  const page = await context.newPage();
  const started = Date.now(); try { await page.goto(base + "/", { waitUntil: "load" }); } catch { console.log("NEVER", engine, size, "field to correct"); return; } const loaded = Date.now() - started;
  await page.locator(".analytics-consent").waitFor();
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector(".contact-form").requestSubmit());
  await page.waitForTimeout(700);
  const place = await page.evaluate(() => {
    const round = (value) => Math.round(value);
    const field = document.activeElement.getBoundingClientRect(), strip = document.querySelector(".analytics-consent").getBoundingClientRect(), header = document.querySelector(".site-header").getBoundingClientRect();
    return { field: document.activeElement.name, top: round(field.top), bottom: round(field.bottom), header: round(header.bottom), strip: round(strip.top) };
  });
  console.log(place.field === "name" && place.top >= place.header && place.bottom <= place.strip ? "good" : "BAD ", engine, size, "field to correct", `loaded ${loaded}`, JSON.stringify(place));
  await context.close();
}));
process.exit(0);
