// Accessibility: axe on every page in every state, and the promises of the accessibility statement.
import { createRequire } from "node:module";
import { BASE, PAGES, pool, reporter } from "./lib.mjs";
const require = createRequire(import.meta.url);
const playwright = require("playwright");
const AXE = process.env.AXE_PATH ?? require.resolve("axe-core/axe.min.js");

const part = process.argv[2] ?? "axe";
const r = reporter(`a11y-${part}`);
const browser = await playwright.chromium.launch();
const TOOLS = "nisan-sinai-accessibility";
const off = { largeText: false, highContrast: false, underlineLinks: false, reduceMotion: false };
const PHONE = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true };
const DESKTOP = { viewport: { width: 1366, height: 768 } };

async function open(options, path, { tools, consent = "denied", ...rest } = {}) {
  const context = await browser.newContext({ reducedMotion: "reduce", bypassCSP: true, ...options, ...rest });
  await context.addInitScript(([tools, consent, key]) => {
    if (consent) localStorage.setItem("public-analytics-consent-v1", consent);
    if (tools) localStorage.setItem(key, JSON.stringify(tools));
  }, [tools ? { ...off, ...tools } : null, consent, TOOLS]);
  await context.route("**/api/leads", (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(BASE + path);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

async function axe(page, where) {
  await page.addScriptTag({ path: AXE });
  const { violations, incomplete } = await page.evaluate(() => window.axe.run(document, { resultTypes: ["violations", "incomplete"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } }));
  const lines = violations.map((item) => `${item.impact} ${item.id}: ${item.nodes.length} x ${item.nodes[0].target.join(" ")}`);
  r.check(`axe ${where}`, lines.filter((line) => !/^(minor|moderate)/.test(line)).length === 0, lines.filter((line) => !/^(minor|moderate)/.test(line)));
  const soft = lines.filter((line) => /^(minor|moderate)/.test(line));
  if (soft.length) r.rows.push({ id: `axe advice ${where}`, status: "info", detail: soft });
  return { soft, unsure: incomplete.map((item) => `${item.id}: ${item.nodes.length}`) };
}

/** Text that runs off the screen, or that its own box cuts off. */
const broken = () => {
  const width = document.documentElement.clientWidth;
  const found = new Set();
  if (document.documentElement.scrollWidth > width + 1) found.add(`page is ${document.documentElement.scrollWidth - width}px too wide`);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.nodeValue.trim() || !el || /SCRIPT|STYLE|OPTION/.test(el.tagName) || !el.checkVisibility() || el.closest(".visually-hidden, .honeypot, .marquee-strip, .skip-link, [aria-hidden=true]")) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    for (const box of range.getClientRects()) {
      if (box.width < 2) continue;
      const name = `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${el.textContent.trim().slice(0, 26)}"`;
      if (box.left < -1 || box.right > width + 1) found.add(`off the screen: ${name}`);
      for (let parent = el; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (!/hidden|clip/.test(style.overflowX + style.overflowY)) continue;
        const frame = parent.getBoundingClientRect();
        if (box.left < frame.left - 2 || box.right > frame.right + 2 || box.top < frame.top - 6 || box.bottom > frame.bottom + 6) found.add(`cut off: ${name}`);
        break;
      }
    }
  }
  return [...found];
};

const SAMPLE = ["/", "/en", "/blog", "/en/blog/website-cost-israel", "/services/website-development", "/en/services/custom-business-software", "/en/privacy", "/accessibility"];
const jobs = [];
if (part === "axe") {
  const advice = new Map();
  const run = async (page, where) => { for (const line of (await axe(page, where)).soft) advice.set(line, [...(advice.get(line) ?? []), where]); };
  for (const path of [...PAGES, "/admin", "/no-such-page"]) for (const [size, options] of [["phone", PHONE], ["computer", DESKTOP]]) jobs.push(async () => {
    const { context, page } = await open(options, path);
    await run(page, `${path} (${size})`);
    await context.close();
  });
  for (const path of SAMPLE) jobs.push(async () => {
    const { context, page } = await open(PHONE, path, { tools: { largeText: true, highContrast: true, underlineLinks: true } });
    await run(page, `${path} (accessibility tools on)`);
    await context.close();
  });
  for (const path of ["/", "/en"]) {
    jobs.push(async () => {
      const { context, page } = await open(PHONE, path, { consent: null });
      await page.locator(".analytics-consent").waitFor();
      await run(page, `${path} (cookie window open)`);
      await page.locator(".analytics-consent button").first().click();
      await page.locator(".mobile-menu-button").click();
      await run(page, `${path} (menu open)`);
      await page.keyboard.press("Escape");
      await page.locator('button[aria-controls="accessibility-tools"]').click();
      await run(page, `${path} (accessibility panel open)`);
      await page.keyboard.press("Escape");
      for (const summary of await page.locator(".faq-item summary").all()) await summary.click();
      await page.locator(".submit-button").click();
      await page.locator(".field-error").first().waitFor();
      await run(page, `${path} (questions open, form errors shown)`);
      await context.close();
    });
  }
  await pool(jobs, 6, async (job) => { try { await job(); } catch (error) { r.check("axe run", false, error.message.slice(0, 200)); } });
  for (const [line, places] of advice) r.info("axe advice", `${line}  <- ${places.length}: ${places.slice(0, 3).join(", ")}`);
} else {
  const test = (name, options, path, prepare, extra) => jobs.push(async () => {
    const { context, page } = await open(options, path, extra);
    await prepare?.(page);
    await page.waitForTimeout(120);
    const found = await page.evaluate(broken);
    r.check(`${name}: ${path}`, found.length === 0, found);
    await context.close();
  });
  const at = (width, height = 800) => ({ viewport: { width, height } });
  // WCAG 1.4.12, the values of the standard
  const spacing = (page) => page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }" });
  const root = (percent) => (page) => page.addStyleTag({ content: `html { font-size: ${percent}% !important }` });
  for (const path of SAMPLE) {
    for (const width of [320, 390, 1366]) test(`wider text spacing at ${width}`, at(width), path, spacing);
    // Browser zoom: 200% on a 1280 screen lays out as 640, 400% as 320
    test("zoom 200%", at(640, 400), path);
    test("zoom 400%", at(320, 256), path);
    // Larger default text in the browser settings
    for (const width of [390, 1366]) test(`browser text at 200%, ${width}`, at(width), path, root(200));
    for (const width of [320, 360, 390, 820, 1366]) test(`site's larger text at ${width}`, at(width), path, undefined, { tools: { largeText: true } });
  }
  for (const path of ["/", "/en"]) jobs.push(async () => {
    const { context, page } = await open(DESKTOP, path, { forcedColors: "active" });
    const lost = await page.evaluate(() => [...document.querySelectorAll("button, .button, input, select, textarea")].filter((el) => el.checkVisibility() && !el.closest(".honeypot")).filter((el) => { const style = getComputedStyle(el); return style.borderTopWidth === "0px" && style.outlineStyle === "none" && !/link|a/i.test(el.tagName) && el.tagName !== "A"; }).map((el) => el.className || el.name));
    r.info(`Windows high contrast, controls without an edge ${path}`, lost);
    await context.close();
  });
  await pool(jobs, 6, async (job) => { try { await job(); } catch (error) { r.check("text run", false, error.message.slice(0, 200)); } });
}
await browser.close();
r.done();
