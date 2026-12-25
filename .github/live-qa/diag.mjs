// Temporary: looks into three differences between the browser engines, with several possible answers side by side.
import { createRequire } from "node:module";
const playwright = createRequire(import.meta.url)("playwright");
const [part, engine, only] = process.argv.slice(2);
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const browser = await playwright[engine].launch();
const touch = { hasTouch: true, ...(engine === "firefox" ? {} : { isMobile: true }) };
const PHONE = { viewport: { width: 390, height: 760 }, ...touch };
const DESKTOP = { viewport: { width: 1366, height: 768 } };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function open(options, path) {
  const context = await browser.newContext({ locale: "he-IL", ...options });
  await context.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(BASE + path);
  await page.waitForTimeout(700);
  return { context, page };
}
/** Notes the scroll position whenever it changes. */
const watch = (page) => page.evaluate(() => {
  const start = performance.now();
  window.__log = [];
  let last = null;
  (function tick() {
    if (scrollY !== last) { window.__log.push([Math.round(performance.now() - start), Math.round(scrollY)]); last = scrollY; }
    if (performance.now() - start < 1900) requestAnimationFrame(tick);
  })();
});
const short = (log) => log.length > 14 ? [...log.slice(0, 5), "…", ...log.slice(-5)] : log;

if (part === "form") {
  const variants = {
    "A now": () => {},
    "B instant, before the errors are drawn": () => { const real = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function () { real.call(this, { block: "center", behavior: "instant" }); }; },
    "C smooth, after the errors are drawn": () => { const real = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function () { setTimeout(() => real.call(this, { block: "center" }), 60); }; },
    "D instant, after the errors are drawn": () => { const real = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function () { setTimeout(() => real.call(this, { block: "center", behavior: "instant" }), 60); }; },
    "E focus and scroll both after": () => { const real = Element.prototype.scrollIntoView; const focus = HTMLElement.prototype.focus; HTMLElement.prototype.focus = function (options) { setTimeout(() => focus.call(this, options), 60); }; Element.prototype.scrollIntoView = function () { setTimeout(() => real.call(this, { block: "center" }), 70); }; },
    "F blur the button first, smooth": () => { const real = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function () { requestAnimationFrame(() => requestAnimationFrame(() => real.call(this, { block: "center", behavior: "smooth" }))); }; },
  };
  for (const [size, options] of [["phone", PHONE], ["computer", DESKTOP]].filter(([size]) => !only || size === only)) for (const path of ["/", "/en"]) for (const [name, patch] of Object.entries(variants)) {
    const { context, page } = await open(options, path);
    await page.evaluate(patch);
    const button = page.locator(".submit-button");
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    await watch(page);
    await button.click();
    await page.waitForTimeout(2000);
    const end = await page.evaluate(() => { const box = document.querySelector("[name=name]").getBoundingClientRect(); return { top: Math.round(box.top), bottom: Math.round(box.bottom), header: Math.round(document.querySelector(".site-header").getBoundingClientRect().bottom), screen: innerHeight, focus: document.activeElement.name }; });
    const good = end.top >= end.header && end.bottom <= end.screen;
    console.log(good ? "good" : "BAD ", engine, size, path, name, JSON.stringify(end), JSON.stringify(short(await page.evaluate(() => window.__log))));
    await context.close();
  }
}

if (part === "back") {
  // Each runs in the page after the site's own code, so its listener comes after the router's.
  const variants = {
    "A now": () => {},
    "B lay out the page before the browser scrolls": () => addEventListener("popstate", () => { void document.documentElement.scrollHeight; }),
    "C scroll in the event": () => addEventListener("popstate", () => scrollTo({ top: window.__from, behavior: "instant" })),
    "D scroll on the next frame": () => addEventListener("popstate", () => requestAnimationFrame(() => scrollTo({ top: window.__from, behavior: "instant" }))),
    "E no anchoring": () => { document.documentElement.style.overflowAnchor = "none"; },
    "F lay out + no anchoring": () => { document.documentElement.style.overflowAnchor = "none"; addEventListener("popstate", () => { void document.documentElement.scrollHeight; }); },
  };
  const journeys = [["/", ".post-card a", "**/blog/*"], ["/blog", ".post-card a >> nth=2", "**/blog/*"], ["/en", ".service-detail-link", "**/services/*"]];
  for (const [size, options] of [["phone", PHONE], ["computer", DESKTOP]].filter(([size]) => !only || size === only)) for (const [path, link, to] of journeys) for (const [name, patch] of Object.entries(variants)) {
    const { context, page } = await open(options, path);
    try {
      await page.evaluate(patch);
      const target = page.locator(link).first();
      await target.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900);
      const from = await page.evaluate(() => (window.__from = scrollY));
      await target.click();
      await page.waitForURL(to);
      await page.waitForTimeout(500);
      const left = await page.evaluate(() => {
        window.__notes = [];
        addEventListener("popstate", () => {
          const note = (when) => window.__notes.push([when, Math.round(scrollY), document.documentElement.scrollHeight, Boolean(document.querySelector(".hero, .post-card"))]);
          note("event");
          queueMicrotask(() => note("microtask"));
          setTimeout(() => note("timeout"), 0);
          requestAnimationFrame(() => { note("frame 1"); requestAnimationFrame(() => note("frame 2")); });
        });
        return { height: document.documentElement.scrollHeight, y: scrollY };
      });
      await watch(page);
      await page.goBack();
      await page.waitForTimeout(1500);
      const back = await page.evaluate(() => ({ y: Math.round(scrollY), height: document.documentElement.scrollHeight, log: window.__log, notes: window.__notes }));
      console.log(Math.abs(back.y - from) < 40 ? "good" : "BAD ", engine, size, path, link.slice(0, 26), name, JSON.stringify({ from: Math.round(from), back: back.y, homeHeight: back.height, otherPage: left.height }), JSON.stringify(short(back.log)), name.startsWith("A") || name.startsWith("B") ? JSON.stringify(back.notes) : "");
    } catch (error) { console.log("ERROR", size, path, link, name, error.message.slice(0, 200)); }
    await context.close();
  }
}

if (part === "keys") {
  for (const path of ["/", "/en"]) for (const [name, css] of [["now", ""], ["margin on the fields", ".contact-form :is(input,select,textarea){scroll-margin-block:7rem 3rem}"], ["without smooth scrolling", "html{scroll-behavior:auto!important}"]]) {
    const { context, page } = await open(DESKTOP, path);
    if (css) await page.addStyleTag({ content: css });
    const link = page.locator(".contact-direct").last();
    await link.focus();
    await page.waitForTimeout(700);
    for (let stop = 0; stop < 9; stop += 1) {
      await page.keyboard.press(engine === "webkit" ? "Alt+Tab" : "Tab");
      const look = () => page.evaluate(() => { const el = document.activeElement; const box = el.getBoundingClientRect(); return [el.name || el.className || el.tagName, Math.round(box.top), Math.round(box.bottom), Math.round(scrollY)]; });
      const now = await look();
      await wait(700);
      const later = await look();
      const header = await page.evaluate(() => Math.round(document.querySelector(".site-header").getBoundingClientRect().bottom));
      console.log(later[1] >= header - 1 && later[2] <= 768 ? "good" : "BAD ", engine, path, name, JSON.stringify(now), "->", JSON.stringify(later), `header ${header}`);
    }
    await context.close();
  }
}
if (part === "quick") {
  // "Back" at different moments after a page opens, with nothing else listening.
  const journeys = [["/", ".post-card a"], ["/blog", ".post-card a >> nth=2"], ["/en", ".service-detail-link"]];
  for (const [size, options] of [["phone", PHONE], ["computer", DESKTOP]].filter(([size]) => !only || size === only)) for (const [path, link] of journeys) for (const pause of [0, 120, 500]) {
    const results = [];
    for (let round = 0; round < 3; round += 1) {
      const { context, page } = await open(options, path);
      const target = page.locator(link).first();
      await target.scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      const from = await page.evaluate(() => scrollY);
      // Counted inside the page from the moment the next one is drawn, as a visitor would see it.
      await page.evaluate(([pause, mark]) => {
        const places = (window.__places = []);
        const wait = () => document.querySelector(mark) ? requestAnimationFrame(wait) : setTimeout(() => { addEventListener("scroll", () => places.push(Math.round(scrollY))); history.back(); }, pause);
        requestAnimationFrame(wait);
      }, [pause, path === "/en" ? ".hero" : ".post-card"]);
      await target.click();
      await page.waitForTimeout(1500);
      const [y, now, places] = await page.evaluate(() => [Math.round(scrollY), location.pathname, window.__places]);
      results.push(Math.abs(y - from) < 40 && now === path && new Set(places).size <= 2 ? "ok" : `${Math.round(from)}->${y} ${now} ${places.slice(0, 6)}`);
      await context.close();
    }
    console.log(results.every((result) => result === "ok") ? "good" : "BAD ", engine, size, path, `back ${pause}ms after the page appears:`, results.join(", "));
  }
}

if (part === "fair") {
  // The plain home page, this branch and the live version in turn, so that neither pays for a cold start.
  const bases = { branch: BASE, live: process.env.LIVE_URL ?? "https://nisan-sinai-technologies.vercel.app" };
  const sizes = { computer: DESKTOP, phone: PHONE, sideways: { ...DESKTOP, viewport: { width: 667, height: 375 } } };
  const results = {};
  for (const [size, options] of Object.entries(sizes).filter(([size]) => !only || size === only)) for (let round = 0; round < 4; round += 1) {
    for (const name of (round % 2 === 0) === (process.env.FIRST === "live") ? ["live", "branch"] : ["branch", "live"]) {
      const context = await browser.newContext(options);
      await context.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
      const page = await context.newPage();
      await page.goto(bases[name] + "/", { waitUntil: "load" });
      await page.waitForTimeout(1200);
      const frames = await page.evaluate(() => new Promise((done) => { let count = 0; const start = performance.now(); (function tick() { count += 1; if (performance.now() - start < 2000) requestAnimationFrame(tick); else done(count); })(); }));
      const before = Date.now();
      await page.locator('button[aria-controls="accessibility-tools"]').click({ timeout: 20_000 }).catch(() => {});
      ((results[size] ??= {})[name] ??= []).push(`${frames}/${Date.now() - before}ms`);
      await context.close();
    }
  }
  for (const [size, row] of Object.entries(results)) for (const [name, values] of Object.entries(row)) console.log("fair", engine, size, name, "frames in 2s / click:", values.join("  "));
}

if (part === "speed") {
  // Frames in two seconds, and how long the page needs to answer a click, with each accessibility tool.
  const none = { largeText: false, highContrast: false, underlineLinks: false, reduceMotion: false };
  for (const [name, tools, media] of [["nothing", none], ["device asks for less movement", none, "reduce"], ["larger text", { ...none, largeText: true }], ["less movement", { ...none, reduceMotion: true }], ["larger text + less movement", { ...none, largeText: true, reduceMotion: true }], ["all four", { largeText: true, highContrast: true, underlineLinks: true, reduceMotion: true }]]) for (const path of ["/", "/blog/website-cost-israel"]) {
    const context = await browser.newContext({ ...DESKTOP, reducedMotion: media ?? "no-preference" });
    await context.addInitScript((tools) => { localStorage.setItem("public-analytics-consent-v1", "denied"); localStorage.setItem("nisan-sinai-accessibility", JSON.stringify(tools)); }, tools);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const start = Date.now();
    try {
      await page.goto(BASE + path);
      const loaded = Date.now() - start;
      const frames = await page.evaluate(() => new Promise((done) => { let count = 0; const start = performance.now(); (function tick() { count += 1; if (performance.now() - start < 2000) requestAnimationFrame(tick); else done(count); })(); }));
      const running = await page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length);
      const before = Date.now();
      await page.locator('button[aria-controls="accessibility-tools"]').click();
      console.log(engine, path, name, JSON.stringify({ loaded, frames, running, click: Date.now() - before }));
    } catch (error) { console.log("BAD ", engine, path, name, error.message.split("\n")[0], Date.now() - start); }
    await context.close();
  }
}
await browser.close();
