// Every public page, in one browser engine, at several screen sizes.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { BASE, OUT, PAGES, pool, reporter } from "./lib.mjs";
const playwright = createRequire(import.meta.url)("playwright");

const engine = process.argv[2] ?? "chromium";
const r = reporter(`pages-${engine}${process.argv[3] ? `-${process.argv[3].split(",")[0]}` : ""}`);
const shots = `${OUT}/shots`;
mkdirSync(shots, { recursive: true });

const phone = { hasTouch: true, ...(engine === "firefox" ? {} : { isMobile: true }) };
const SIZES = {
  320: { viewport: { width: 320, height: 640 }, ...phone },
  360: { viewport: { width: 360, height: 780 }, ...phone },
  390: { viewport: { width: 390, height: 760 }, ...phone },
  "667x375": { viewport: { width: 667, height: 375 }, ...phone },
  820: { viewport: { width: 820, height: 1180 }, ...phone },
  1024: { viewport: { width: 1024, height: 768 } },
  1366: { viewport: { width: 1366, height: 768 } },
  1920: { viewport: { width: 1920, height: 1080 } },
};
const SHOT_SIZES = engine === "webkit" ? ["390", "820"] : engine === "firefox" ? ["1366"] : ["360", "1024", "1366", "1920"];
const SHOT_PAGES = ["/", "/en", "/blog", "/en/blog/website-cost-israel", "/services/website-development", "/en/services/custom-business-software", "/accessibility", "/en/privacy"];

function inspect() {
  const width = document.documentElement.clientWidth;
  const label = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className?.baseVal ?? el.className).trim().split(/\s+/).slice(0, 2).join(".")} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const clips = (style) => /hidden|clip|auto|scroll/.test(style.overflowX);
  const result = { overflow: document.documentElement.scrollWidth - width, outside: [], clipped: [], small: [], images: [], targets: [], headings: [], fonts: [] };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.nodeValue.trim() || !el || /SCRIPT|STYLE|NOSCRIPT|TITLE|OPTION/.test(el.tagName) || !shown(el)) continue;
    if (el.closest(".visually-hidden, .honeypot, .marquee-strip, .skip-link")) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 12) result.small.push(`${label(el)} ${size}px`);
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    for (const box of range.getClientRects()) {
      if (box.width < 2) continue;
      if (box.left < -1 || box.right > width + 1) { if (!seen.has(el)) result.outside.push(`${label(el)} ${Math.round(box.left)}..${Math.round(box.right)}`); seen.add(el); }
      for (let parent = el; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (!clips(style) && !/hidden|clip/.test(style.overflowY)) continue;
        // A long address in the drawing of a browser ends in "…" on purpose.
        if (style.textOverflow === "ellipsis" && parent.closest("[aria-hidden=true], .mock-browser, .project-visual")) break;
        const frame = parent.getBoundingClientRect();
        if (box.left < frame.left - 1.5 || box.right > frame.right + 1.5 || box.top < frame.top - 4 || box.bottom > frame.bottom + 4) {
          if (!seen.has(el)) result.clipped.push(`${label(el)} in ${label(parent).split(" ")[0]}`);
          seen.add(el);
        }
        break;
      }
    }
  }
  for (const img of document.images) if (shown(img) && !(img.complete && img.naturalWidth > 0)) result.images.push(img.currentSrc || img.src);
  // WCAG 2.2, 2.5.8: a control under 24px passes when a 24px circle around its middle touches no other control.
  const controls = [...document.querySelectorAll("a[href], button, input, select, textarea, summary")].filter((el) => shown(el) && !el.closest(".honeypot, .skip-link")).map((el) => [el, el.getBoundingClientRect()]).filter(([, box]) => box.width > 0);
  result.short = [];
  for (const [el, box] of controls) {
    if (getComputedStyle(el).display === "inline" && el.closest("p, li, span, label")) continue;
    if (box.height >= 24 && box.width >= 24) { if (box.height < 40) result.short.push(`${label(el)} ${Math.round(box.width)}x${Math.round(box.height)}`); continue; }
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    const near = controls.filter(([other, frame]) => other !== el && !other.contains(el) && !el.contains(other)
      && Math.hypot(Math.max(frame.left - x, 0, x - frame.right), Math.max(frame.top - y, 0, y - frame.bottom)) < 12);
    if (near.length) result.targets.push(`${label(el)} ${Math.round(box.width)}x${Math.round(box.height)} next to ${label(near[0][0])}`);
    else result.short.push(`${label(el)} ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  let last = 0;
  for (const heading of document.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
    if (!shown(heading)) continue;
    const level = Number(heading.tagName[1]);
    if (last && level > last + 1) result.headings.push(`h${last} then h${level}: ${heading.textContent.trim().slice(0, 40)}`);
    last = level;
  }
  // next/font adds a stand-in face that points at a font of the device itself; a machine without Arial has no use for it.
  result.fonts = [...document.fonts].filter((face) => face.status === "error" && !/fallback/i.test(face.family)).map((face) => face.family);
  result.hebrewFont = [...document.fonts].some((face) => /hebrew|heebo/i.test(face.family) && face.status === "loaded");
  return result;
}

/** At the very end of the page, do the floating buttons sit on a link or on text for good? */
function covered() {
  const floating = [...document.querySelectorAll("body *")].filter((el) => !el.closest(".site-header") && getComputedStyle(el).position === "fixed" && el.checkVisibility() && el.getBoundingClientRect().width > 0);
  const boxes = floating.flatMap((el) => [...el.querySelectorAll("button, section"), ...(el.matches("button") ? [el] : [])]).filter((el) => el.checkVisibility()).map((el) => [el, el.getBoundingClientRect()]);
  const hits = new Set();
  for (const target of document.querySelectorAll("footer a, footer p, footer small, main button, main a, main input")) {
    if (!target.checkVisibility() || target.closest(".skip-link")) continue;
    for (const box of target.getClientRects()) for (const [el, frame] of boxes) {
      if (el === target || el.contains(target)) continue;
      const x = Math.min(box.right, frame.right) - Math.max(box.left, frame.left);
      const y = Math.min(box.bottom, frame.bottom) - Math.max(box.top, frame.top);
      if (x > 3 && y > 3 && box.bottom <= innerHeight + 1 && box.top >= 0) hits.add(`"${target.textContent.trim().slice(0, 30)}" under "${(el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 30)}" (${Math.round(x)}x${Math.round(y)})`);
    }
  }
  return [...hits];
}

const browser = await playwright[engine].launch();
const chosen = process.argv[3]?.split(",") ?? { webkit: ["320", "390", "667x375", "820", "1366"], firefox: ["390", "1024", "1366", "1920"] }[engine] ?? Object.keys(SIZES);
const jobs = chosen.flatMap((size) => PAGES.map((path) => [size, path]));
await pool(jobs, Number(process.env.WORKERS ?? 4), async ([size, path]) => {
  const context = await browser.newContext({ ...SIZES[size], locale: path.startsWith("/en") ? "en-US" : "he-IL", reducedMotion: "reduce" });
  await context.addInitScript(() => { try { localStorage.setItem("public-analytics-consent-v1", "denied"); } catch {} });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (message) => { if (["error", "warning"].includes(message.type())) problems.push(`${message.type()}: ${message.text().slice(0, 220)}`); });
  page.on("pageerror", (error) => problems.push(`exception: ${error.message.slice(0, 220)}`));
  page.on("response", (response) => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
  page.on("requestfailed", (request) => { if (!/ERR_ABORTED|cancelled|NS_BINDING_ABORTED/i.test(request.failure()?.errorText ?? "")) problems.push(`failed ${request.url()} ${request.failure()?.errorText}`); });
  const where = `${path} @${size}`;
  try {
    await page.goto(BASE + path, { waitUntil: "load" });
    await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.9) { scrollTo(0, y); await new Promise((done) => setTimeout(done, 25)); }
      // A picture that is hidden at this size is never asked for, so it is not waited for either.
      await Promise.all([...document.images].filter((img) => img.checkVisibility()).map((img) => { img.loading = "eager"; return Promise.race([img.decode().catch(() => {}), new Promise((done) => setTimeout(done, 9000))]); }));
      await document.fonts.ready;
      // The line with the privacy settings joins the end of the page after the scripts start.
      for (let round = 0; round < 60 && !document.querySelector(".analytics-settings"); round += 1) await new Promise((done) => setTimeout(done, 50));
      scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((done) => setTimeout(done, 60));
    });
    const under = await page.evaluate(covered);
    r.check(`nothing stays covered at the end ${where}`, under.length === 0, under);
    await page.evaluate(() => scrollTo(0, 0));
    const found = await page.evaluate(inspect);
    r.check(`fits the screen ${where}`, found.overflow <= 1, `${found.overflow}px too wide`);
    r.check(`no text outside the screen ${where}`, found.outside.length === 0, found.outside);
    r.check(`no clipped text ${where}`, found.clipped.length === 0, found.clipped);
    r.check(`text is 12px or more ${where}`, found.small.length === 0, found.small);
    r.check(`images load ${where}`, found.images.length === 0, found.images);
    r.check(`small controls keep their distance ${where}`, found.targets.length === 0, found.targets);
    if (SIZES[size].hasTouch) r.rows.push({ id: `short controls ${where}`, status: "info", detail: found.short });
    r.check(`heading order ${where}`, found.headings.length === 0, found.headings);
    r.check(`fonts load ${where}`, found.fonts.length === 0 && (path.startsWith("/en") || found.hebrewFont), found.fonts);
    if (SHOT_SIZES.includes(size) && SHOT_PAGES.includes(path)) {
      await page.screenshot({ path: `${shots}/${engine}-${size}-${path.replace(/\W+/g, "_")}.jpg`, type: "jpeg", quality: 72, fullPage: true });
    }
  } catch (error) { r.check(`opens ${where}`, false, error.message.slice(0, 300)); }
  r.check(`no browser errors ${where}`, problems.length === 0, [...new Set(problems)]);
  await context.close();
});
await browser.close();
r.done();
