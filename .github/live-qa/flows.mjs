// What a visitor does: menus, languages, cookies, accessibility tools, the form.
// Nothing here is stored: every enquiry request is answered inside the test browser.
import { createRequire } from "node:module";
import { BASE, PAGES, PUBLIC_ORIGIN, pool, reporter } from "./lib.mjs";
const playwright = createRequire(import.meta.url)("playwright");

const engine = process.argv[2] ?? "chromium";
const r = reporter(`flows-${engine}`);
// The measurement check must not add visits to the real statistics, so those addresses lead nowhere.
const browser = await playwright[engine].launch(engine === "chromium" ? { args: ["--host-resolver-rules=MAP *.google-analytics.com 127.0.0.1, MAP *.analytics.google.com 127.0.0.1"] } : {});
const touch = { hasTouch: true, ...(engine === "firefox" ? {} : { isMobile: true }) };
const DESKTOP = { viewport: { width: 1366, height: 768 } };
const PHONE = { viewport: { width: 390, height: 760 }, ...touch };
const LANDSCAPE = { viewport: { width: 667, height: 375 }, ...touch };
const CONSENT = "public-analytics-consent-v1";

const T = {
  he: { home: "/", form: { name: "שם מלא *", phone: "טלפון *", email: "אימייל", message: "כמה מילים על הפרויקט *" }, send: /שליחת הפרטים/, ok: "הפרטים התקבלו", fix: "השדות המסומנים", many: "יותר מדי פניות", failed: "השליחה לא הצליחה" },
  en: { home: "/en", form: { name: "Full name *", phone: "Phone *", email: "Email", message: "A few words about the project *" }, send: /Send details/, ok: "Your details came through", fix: "correct the marked fields", many: "Too many requests", failed: "didn't go through" },
};

/** A fresh visitor. `leads` answers the form; `consent` is the cookie choice made earlier, if any. */
async function visitor(options, { consent = "denied", leads } = {}) {
  const context = await browser.newContext({ locale: "he-IL", ...options });
  if (consent) await context.addInitScript(([key, value]) => { try { if (!localStorage.getItem(key)) localStorage.setItem(key, value); } catch {} }, [CONSENT, consent]);
  const problems = [];
  const sent = [];
  await context.route("**/api/leads", async (route) => {
    sent.push(route.request().postDataJSON());
    if (!leads) return route.abort();
    return leads(route, sent.length);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => problems.push(`exception: ${error.message.slice(0, 200)}`));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource|net::ERR_FAILED|NetworkError/.test(message.text())) problems.push(message.text().slice(0, 200)); });
  return { context, page, problems, sent };
}
const answer = (status, body) => (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function settle(page) {
  await page.waitForTimeout(250);
  await page.evaluate(() => new Promise((done) => {
    let last = -1, same = 0;
    const started = performance.now();
    (function tick() {
      same = scrollY === last ? same + 1 : 0;
      last = scrollY;
      if (same > 9 || performance.now() - started > 4500) done(); else setTimeout(tick, 40);
    })();
  }));
}
const place = (page, hash) => page.evaluate((id) => {
  const section = document.getElementById(id);
  // The services link points at the moving strip; its title is the next heading down.
  const heading = section.querySelector("h2") ?? [...document.querySelectorAll("h2")].find((item) => section.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING);
  const header = document.querySelector(".site-header").getBoundingClientRect();
  const box = heading.getBoundingClientRect();
  return { header: Math.round(header.bottom), top: Math.round(box.top), bottom: Math.round(box.bottom), screen: innerHeight };
}, hash.slice(1));

const flows = {
  async "desktop menu reaches every section"() {
    for (const locale of ["he", "en"]) {
      const { context, page, problems } = await visitor(DESKTOP);
      await page.goto(BASE + T[locale].home);
      const links = await page.locator(".desktop-nav a").evaluateAll((items) => items.map((item) => item.getAttribute("href")));
      r.check(`desktop menu has its links ${locale}`, links.length === 7, links);
      for (const href of links) {
        await page.locator(`.desktop-nav a[href="${href}"]`).click();
        await settle(page);
        const seen = await place(page, href);
        r.check(`menu link shows the section title ${locale} ${href}`, seen.top >= seen.header - 2 && seen.top < seen.screen * 0.75 && new URL(page.url()).hash === href, seen);
      }
      for (const [name, selector, target] of [["header button", ".header-cta", "#contact"], ["first hero button", ".hero-actions .button-primary", "#contact"], ["second hero button", ".hero-actions .button-secondary", "#projects"], ["scroll cue", ".scroll-cue", "#services"], ["pricing button", ".pricing-cta", "#contact"]]) {
        await page.locator(selector).first().scrollIntoViewIfNeeded();
        await page.locator(selector).first().click();
        await settle(page);
        const seen = await place(page, target);
        r.check(`${name} works ${locale}`, seen.top >= seen.header - 2 && seen.top < seen.screen * 0.75, seen);
      }
      r.check(`desktop menu without browser errors ${locale}`, problems.length === 0, problems);
      await context.close();
    }
  },

  async "phone menu"() {
    for (const locale of ["he", "en"]) {
      const { context, page, problems } = await visitor(PHONE);
      await page.goto(BASE + T[locale].home);
      const button = page.locator(".mobile-menu-button");
      const panel = page.locator(".mobile-menu-panel");
      await button.click();
      const links = await panel.locator("a").evaluateAll((items) => items.map((item) => item.getAttribute("href")));
      r.check(`phone menu has its links ${locale}`, links.length === 7, links);
      const box = await panel.boundingBox();
      r.check(`phone menu fits the screen ${locale}`, box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 760, box);
      for (const href of links) {
        if (!(await panel.isVisible())) await button.click();
        await panel.locator(`a[href="${href}"]`).click();
        await settle(page);
        const seen = await place(page, href);
        r.check(`phone menu link shows the section title ${locale} ${href}`, seen.top >= seen.header - 2 && seen.top < seen.screen * 0.75, seen);
        r.check(`phone menu closes and frees the page ${locale} ${href}`, !(await panel.isVisible()) && (await page.evaluate(() => getComputedStyle(document.body).overflowY)) !== "hidden");
      }
      await button.click();
      await page.keyboard.press("Escape");
      r.check(`Escape closes the phone menu ${locale}`, !(await panel.isVisible()) && await button.evaluate((el) => el === document.activeElement));
      await button.click();
      await page.mouse.click(195, 700);
      r.check(`a tap outside closes the phone menu ${locale}`, !(await panel.isVisible()));
      r.check(`phone menu without browser errors ${locale}`, problems.length === 0, problems);
      await context.close();
    }
  },

  async "phone on its side"() {
    for (const locale of ["he", "en"]) for (const [width, height] of [[667, 375], [844, 390], [932, 430]]) {
      const { context, page } = await visitor({ ...LANDSCAPE, viewport: { width, height } });
      await page.goto(BASE + T[locale].home);
      await page.locator(".mobile-menu-button").click();
      const cut = await page.locator(".mobile-menu-panel a").evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().bottom > innerHeight + 1).map((item) => item.textContent));
      const scrolls = await page.locator(".mobile-menu-panel").evaluate((panel) => panel.scrollHeight > panel.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(panel).overflowY));
      r.check(`every menu link can be reached with the phone on its side ${locale} ${width}x${height}`, cut.length === 0 || scrolls, cut);
      await context.close();
    }
  },

  async "turning a tablet with the menu open"() {
    const { context, page } = await visitor({ viewport: { width: 1024, height: 900 } });
    await page.goto(BASE);
    await page.locator(".mobile-menu-button").click();
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(150);
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(500);
    r.check("the page still scrolls after turning a tablet with the menu open", (await page.evaluate(() => scrollY)) > 100, await page.evaluate(() => ({ scrollY, overflow: getComputedStyle(document.body).overflow, menu: Boolean(document.querySelector(".mobile-menu-panel")) })));
    await context.close();
  },

  async "language switch on every page"() {
    const { context, page } = await visitor(PHONE);
    for (const path of PAGES) {
      await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
      const english = path === "/en" || path.startsWith("/en/");
      const expected = english ? path.slice(3) || "/" : path === "/" ? "/en" : `/en${path}`;
      await page.locator("a.language-switch").first().click();
      await page.waitForURL((url) => url.pathname === expected, { timeout: 8000 }).catch(() => {});
      r.check(`language switch ${path}`, new URL(page.url()).pathname === expected && (await page.locator("html").getAttribute("lang")) === (english ? "he" : "en"), page.url());
    }
    await context.close();
  },

  async "questions open and close"() {
    for (const locale of ["he", "en"]) {
      const { context, page } = await visitor(PHONE);
      await page.goto(BASE + T[locale].home);
      const items = page.locator(".faq-item");
      const total = await items.count();
      let good = 0;
      for (let index = 0; index < total; index += 1) {
        const summary = items.nth(index).locator("summary");
        await summary.click();
        const open = await items.nth(index).locator("p").isVisible();
        await summary.click();
        if (open && !(await items.nth(index).locator("p").isVisible())) good += 1;
      }
      r.check(`all questions open and close ${locale}`, total === 10 && good === total, `${good} of ${total}`);
      await context.close();
    }
  },

  async "accessibility tools"() {
    for (const [name, options] of [["phone", PHONE], ["computer", DESKTOP], ["phone on its side", LANDSCAPE]]) {
      const { context, page, problems } = await visitor(options);
      await page.goto(BASE);
      const trigger = page.locator('button[aria-controls="accessibility-tools"]');
      const panel = page.locator("#accessibility-tools");
      await trigger.click();
      const box = await panel.boundingBox();
      const { width, height } = options.viewport;
      r.check(`accessibility panel fits (${name})`, box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, box);
      const before = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".hero-copy > p")).fontSize));
      for (const option of await panel.locator("button[aria-pressed]").all()) await option.click();
      const read = () => page.evaluate(() => ({
        on: ["large-text", "high-contrast", "underline-links", "reduce-motion"].filter((key) => document.documentElement.getAttribute(`data-a11y-${key}`) === "true").length,
        size: parseFloat(getComputedStyle(document.querySelector("main p")).fontSize),
        moving: document.getAnimations().filter((item) => item.playState === "running" && item.effect?.getComputedTiming().iterations === Infinity).length,
      }));
      const after = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".hero-copy > p")).fontSize));
      r.check(`accessibility tools switch on (${name})`, (await read()).on === 4 && after > before, { before, after });
      r.check(`accessibility tools stop all movement (${name})`, (await read()).moving === 0, await page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running" && item.effect?.getComputedTiming().iterations === Infinity).map((item) => `${item.animationName} on ${item.effect.target.parentElement.className} ${item.effect.pseudoElement}`)));
      await page.keyboard.press("Escape");
      r.check(`Escape closes the accessibility panel (${name})`, !(await panel.isVisible()));
      await page.goto(`${BASE}/en/blog/website-cost-israel`);
      await page.waitForFunction(() => document.documentElement.hasAttribute("data-a11y-large-text"), undefined, { timeout: 5000 }).catch(() => {});
      r.check(`accessibility choices stay on the next page (${name})`, (await read()).on === 4, await read());
      await trigger.click();
      await panel.locator("button:not([aria-pressed]):not([aria-label])").click();
      r.check(`accessibility reset (${name})`, (await read()).on === 0, await read());
      await panel.getByRole("link").click();
      await page.waitForURL("**/en/accessibility", { timeout: 8000 }).catch(() => {});
      r.check(`accessibility statement link (${name})`, page.url().endsWith("/en/accessibility"), page.url());
      r.check(`accessibility tools without browser errors (${name})`, problems.length === 0, problems);
      await context.close();
    }
  },

  async "cookie window"() {
    for (const [name, options] of [["phone", PHONE], ["small phone", { ...PHONE, viewport: { width: 320, height: 568 } }], ["computer", DESKTOP], ["phone on its side", LANDSCAPE]]) for (const locale of ["he", "en"]) {
      const { context, page, problems } = await visitor(options, { consent: null });
      const google = [];
      await context.route(/google|doubleclick/, (route) => { google.push(route.request().url()); return route.abort(); });
      await page.goto(BASE + T[locale].home);
      const card = page.locator(".analytics-consent");
      await card.waitFor({ timeout: 8000 });
      const { width, height } = options.viewport;
      const box = await card.boundingBox();
      r.check(`cookie window fits the screen ${locale} (${name})`, box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, box);
      const tool = await page.locator('button[aria-controls="accessibility-tools"]').boundingBox();
      r.check(`cookie window leaves the accessibility button free ${locale} (${name})`, box.x + box.width <= tool.x || tool.x + tool.width <= box.x || box.y + box.height <= tool.y || tool.y + tool.height <= box.y, { box, tool });
      const sizes = await card.locator("button").evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().height)));
      r.check(`cookie buttons are equal and big enough ${locale} (${name})`, sizes.length === 2 && Math.min(...sizes) >= 44, sizes);
      await card.locator("button").first().click();
      r.check(`declining closes the window ${locale} (${name})`, !(await card.isVisible()));
      await page.reload();
      await page.waitForTimeout(400);
      r.check(`declining is remembered, nothing goes to Google ${locale} (${name})`, !(await card.isVisible()) && google.length === 0 && !(await context.cookies()).some((cookie) => cookie.name.startsWith("_ga")), google);
      await page.locator(".analytics-settings").click();
      r.check(`the choice can be reopened ${locale} (${name})`, await card.isVisible());
      r.check(`cookie window without browser errors ${locale} (${name})`, problems.length === 0, problems);
      await context.close();
    }
  },

  async "measurement after consent"() {
    if (engine !== "chromium") return;
    const { context, page, problems } = await visitor(DESKTOP, { consent: null, leads: answer(201, { ok: true }) });
    const hits = [];
    const blocked = [];
    page.on("console", (message) => { if (/Content[- ]Security[- ]Policy/i.test(message.text())) blocked.push(message.text().slice(0, 250)); });
    // The tag itself loads; what it would report is stopped here, so the statistics stay clean.
    await context.route(/\/g\/collect|google-analytics\.com|analytics\.google\.com/, (route) => { hits.push({ url: route.request().url(), body: route.request().postData() ?? "" }); return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }); });
    await page.goto(`${BASE}/?utm_source=qa&secret=do-not-send`);
    await page.locator(".analytics-consent button").nth(1).click();
    if (!BASE.startsWith(PUBLIC_ORIGIN)) { r.info("measurement", "runs only on the real address"); await context.close(); return; }
    await page.waitForFunction(() => window.google_tag_manager !== undefined, undefined, { timeout: 12_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    r.check("Google tag loads only after consent and within the policy", hits.length > 0 && blocked.length === 0, { hits: hits.length, blocked });
    await page.goto(`${BASE}/#contact`);
    await page.getByLabel(T.he.form.name, { exact: true }).fill("Private Person");
    await page.getByLabel(T.he.form.phone, { exact: true }).fill("050-7654321");
    await page.getByLabel(T.he.form.message, { exact: true }).fill("A private message that stays private.");
    await page.getByRole("checkbox").check();
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: T.he.send }).click();
    await page.getByText(T.he.ok).waitFor({ timeout: 8000 });
    await page.waitForTimeout(6500);
    const everything = decodeURIComponent(hits.map((hit) => `${hit.url} ${hit.body}`).join("\n").replace(/%(?![0-9A-F]{2})/gi, ""));
    r.check("an enquiry is counted", /en=generate_lead/.test(everything), hits.map((hit) => (hit.url + hit.body).match(/en=[a-z_]+/g)).flat());
    r.check("no private detail goes to Google", !/Private|7654321|do-not-send|utm_source|private message/.test(everything), everything.match(/.{40}(Private|7654321|do-not-send|utm_source).{40}/)?.[0]);
    r.info("measurement events", [...new Set(everything.match(/en=[a-z_]+/g))]);
    await page.locator(".analytics-settings").click();
    await page.locator(".analytics-consent button").first().click();
    await page.waitForLoadState("load");
    await page.waitForTimeout(800);
    const count = hits.length;
    await page.goto(`${BASE}/blog`);
    await page.waitForTimeout(1500);
    r.check("withdrawing consent stops the measurement and removes its cookies", hits.length === count && !(await context.cookies()).some((cookie) => cookie.name.startsWith("_ga")), { later: hits.length - count, cookies: (await context.cookies()).map((cookie) => cookie.name) });
    r.check("measurement without browser errors", problems.length === 0, problems);
    await context.close();
  },

  async "enquiry form"() {
    for (const locale of ["he", "en"]) for (const [name, options] of [["phone", PHONE], ["computer", DESKTOP]]) {
      const t = T[locale];
      const where = `${locale} (${name})`;
      let reply = answer(201, { ok: true });
      const { context, page, problems, sent } = await visitor(options, { leads: (route, count) => reply(route, count) });
      await page.goto(`${BASE}${t.home}#contact`);
      const status = page.locator(".contact-form [role=status]");
      const field = (key) => page.getByLabel(t.form[key], { exact: true });
      const send = page.getByRole("button", { name: t.send });
      await settle(page);
      await page.waitForTimeout(600);
      await settle(page);
      const fill = async () => { await field("name").fill("דנה כהן"); await field("phone").fill("+972 50-123-4567"); await field("message").fill("צריך אתר חדש 🙂 \"עם\" <b>חנות</b>"); await page.getByRole("checkbox").check(); };

      await send.click();
      r.check(`empty form names 4 fields and sends nothing ${where}`, (await page.locator(".field-error").count()) === 4 && sent.length === 0 && (await status.textContent()).includes(t.fix), await page.locator(".field-error").allTextContents());
      r.check(`the first field to correct gets the cursor ${where}`, await field("name").evaluate((el) => el === document.activeElement));
      await settle(page);
      const seen = await field("name").evaluate((el) => { const box = el.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, header: document.querySelector(".site-header").getBoundingClientRect().bottom, screen: innerHeight }; });
      r.check(`the field to correct is visible ${where}`, seen.top >= seen.header - 1 && seen.bottom <= seen.screen, seen);

      await fill();
      r.check(`corrected fields lose their errors ${where}`, (await page.locator(".field-error").count()) === 0, await page.locator(".field-error").allTextContents());
      reply = async (route) => { await new Promise((done) => setTimeout(done, 500)); return answer(201, { ok: true })(route); };
      await send.dblclick().catch(() => {});
      await page.getByText(t.ok).waitFor({ timeout: 6000 }).catch(() => {});
      r.check(`a double click sends once ${where}`, sent.length === 1 && (await status.textContent()).includes(t.ok), `${sent.length} sent`);
      r.check(`the message arrives as written ${where}`, sent[0]?.message === "צריך אתר חדש 🙂 \"עם\" <b>חנות</b>" && sent[0]?.phone === "+972 50-123-4567" && sent[0]?.consent === "accepted", sent[0]);
      r.check(`the form empties after sending ${where}`, (await field("name").inputValue()) === "" && !(await page.getByRole("checkbox").isChecked()));

      for (const [label, response, text] of [["too many enquiries", answer(429, { error: "too_many_requests" }), t.many], ["a server error", answer(502, { error: "storage_failed" }), t.failed], ["no connection", (route) => route.abort("internetdisconnected"), t.failed]]) {
        await fill();
        reply = response;
        await send.click();
        await page.waitForFunction((needle) => document.querySelector(".contact-form [role=status]").textContent.includes(needle), text, { timeout: 5000 }).catch(() => {});
        r.check(`${label}: explained, with the phone number, and the text is kept ${where}`, (await status.textContent()).includes(text) && (await status.locator("a[href^='tel:']").count()) === 1 && (await field("name").inputValue()) === "דנה כהן" && await send.isEnabled(), await status.textContent());
      }
      r.check(`form without browser errors ${where}`, problems.length === 0, problems);
      await context.close();
    }
  },

  async "phone numbers as people write them"() {
    const { context, page, sent } = await visitor(PHONE, { leads: answer(201, { ok: true }) });
    await page.goto(`${BASE}/#contact`);
    for (const [name, value] of [["050-1234567", "050-1234567"], ["0501234567", "0501234567"], ["050 123 4567", "050 123 4567"], ["+972501234567", "+972501234567"], ["(050) 123-4567", "(050) 123-4567"], 
      ["pasted from iPhone contacts (hidden direction marks)", "\u202d050-123-4567\u202c"], ["pasted from WhatsApp (hidden direction marks)", "\u2066+972 50-123-4567\u2069"], ["with a long dash", "050–123–4567"], ["with a slash", "050/1234567"]]) {
      const before = sent.length;
      await page.getByLabel(T.he.form.name, { exact: true }).fill("דנה כהן");
      await page.getByLabel(T.he.form.phone, { exact: true }).fill(value);
      await page.getByLabel(T.he.form.message, { exact: true }).fill("אני צריך אתר חדש לעסק.");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: T.he.send }).click();
      await page.waitForTimeout(120);
      r.check(`phone accepted: ${name}`, sent.length === before + 1, await page.locator(".field-error").allTextContents());
    }
    for (const [name, value] of [["only dashes", "-------"], ["seven spaces and dots", ". . . . ."]]) {
      const before = sent.length;
      await page.getByLabel(T.he.form.name, { exact: true }).fill("דנה כהן");
      await page.getByLabel(T.he.form.phone, { exact: true }).fill(value);
      await page.getByLabel(T.he.form.message, { exact: true }).fill("אני צריך אתר חדש לעסק.");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: T.he.send }).click();
      await page.waitForTimeout(120);
      r.check(`phone without digits is refused: ${name}`, sent.length === before);
    }
    await context.close();
  },

  async "keyboard only"() {
    for (const locale of ["he", "en"]) {
      const { context, page } = await visitor(DESKTOP);
      await page.goto(BASE + T[locale].home);
      let key = "Tab";
      await page.addStyleTag({ content: "html { scroll-behavior: auto !important }" });
      await page.keyboard.press(key);
      await page.waitForFunction(() => document.activeElement.getBoundingClientRect().top >= 0, undefined, { timeout: 2000 }).catch(() => {});
      // Safari's engine skips links on Tab unless Option is held.
      if (engine === "webkit" && !(await page.evaluate(() => document.activeElement.className.includes("skip-link")))) { key = "Alt+Tab"; await page.reload(); await page.addStyleTag({ content: "html { scroll-behavior: auto !important }" }); await page.keyboard.press(key); await page.waitForTimeout(350); }
      const skip = await page.evaluate(() => ({ text: document.activeElement.textContent, top: document.activeElement.getBoundingClientRect().top, link: document.activeElement.className }));
      r.check(`the first stop is a visible skip link ${locale}`, skip.link.includes("skip-link") && skip.top >= 0, skip);
      const unseen = [], unmarked = [];
      const order = [];
      let stops = 0;
      for (; stops < 140; stops += 1) {
        await page.keyboard.press(key);
        await page.waitForTimeout(engine === "chromium" ? 12 : 20);
        const stop = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body || el === document.documentElement) return null;
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const at = document.elementFromPoint(Math.min(Math.max(box.left + box.width / 2, 1), innerWidth - 2), Math.min(Math.max(box.top + Math.min(box.height / 2, 200), 1), innerHeight - 2));
          return {
            name: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 28) || el.getAttribute("name")}"`,
            seen: box.bottom > 0 && box.top < innerHeight && Boolean(at) && (el.contains(at) || at.contains(el) || Boolean(at.closest("label")?.contains(el))),
            marked: (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 1) || style.boxShadow !== "none",
          };
        });
        // Firefox has no browser bar to go to here, so it stays on the last stop.
        if (!stop || (stop.name === order.at(-1) && stops > 45)) break;
        order.push(stop.name);
        if (!stop.seen) unseen.push(stop.name);
        if (!stop.marked) unmarked.push(stop.name);
      }
      r.check(`Tab goes through the whole page and out ${locale}`, stops > 45 && stops < 140, `${stops} stops, last: ${order.at(-1)}`);
      r.check(`the focused control is never hidden ${locale}`, unseen.length === 0, unseen);
      r.check(`the focused control is always marked ${locale}`, unmarked.length === 0, unmarked);
      await context.close();
    }
  },

  async "blog cards, back button, project links, missing page"() {
    const { context, page, problems } = await visitor(PHONE);
    await page.goto(BASE);
    const card = page.locator(".post-card").first();
    await card.scrollIntoViewIfNeeded();
    await settle(page);
    const from = await page.evaluate(() => scrollY);
    const excerpt = await card.locator(".post-excerpt").boundingBox();
    await page.mouse.click(excerpt.x + excerpt.width / 2, excerpt.y + excerpt.height / 2);
    await page.waitForURL("**/blog/*", { timeout: 8000 }).catch(() => {});
    r.check("a tap anywhere on a blog card opens the guide", /\/blog\/.+/.test(page.url()), page.url());
    await page.goBack();
    await page.waitForTimeout(350);
    const early = await page.evaluate(() => scrollY);
    await page.waitForTimeout(2400);
    const back = await page.evaluate(() => scrollY);
    r.check("the back button returns to the same place", new URL(page.url()).pathname === "/" && Math.abs(back - from) < 60, { from, back });
    r.info("the back button returns at once, without rolling the page", { from, afterThirdOfASecond: early, later: back });
    await context.route(/ld-event-design|shel-yah|arrival-confirmations/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>x</title>" }));
    for (const link of await page.locator("a.case-study-label").all()) {
      const opened = context.waitForEvent("page", { timeout: 6000 }).catch(() => null);
      await link.scrollIntoViewIfNeeded();
      await settle(page);
      await link.click();
      const tab = await opened;
      r.check(`project link opens a new tab ${await link.getAttribute("href")}`, Boolean(tab) && (await tab.evaluate(() => window.opener)) === null);
      await tab?.close();
    }
    for (const [path, home] of [["/no-such-page", "/"], ["/en/no-such-page", "/en"], ["/blog/no-such-post", "/"]]) {
      await page.goto(BASE + path);
      await page.locator(`main a.button[href="${home}"]`).first().click();
      await page.waitForURL((url) => url.pathname === home, { timeout: 8000 }).catch(() => {});
      r.check(`the 404 page leads home ${path}`, new URL(page.url()).pathname === home, page.url());
    }
    r.check("browsing without browser errors", problems.filter((text) => !/404/.test(text)).length === 0, problems);
    await context.close();
  },

  async "moving strips"() {
    const { context, page } = await visitor(DESKTOP);
    await page.goto(BASE);
    const running = (target) => target.evaluate(() => document.getAnimations().filter((item) => item.playState === "running" && item.effect.getComputedTiming().activeDuration > 1).map((item) => `${item.animationName ?? item.transitionProperty} on ${item.effect.target.className}`));
    const moving = () => page.evaluate(async () => { const el = document.querySelector(".marquee-track"); const a = el.getBoundingClientRect().left; await new Promise((done) => setTimeout(done, 350)); return Math.abs(el.getBoundingClientRect().left - a) > 0.5; });
    r.check("the strips move", await moving());
    await page.locator(".marquee-strip").first().scrollIntoViewIfNeeded();
    await page.locator(".marquee-strip").first().hover();
    await page.waitForTimeout(100);
    r.info("the strips stop under the mouse", !(await moving()));
    await context.close();
    const calm = await visitor({ ...DESKTOP, reducedMotion: "reduce" });
    await calm.page.goto(BASE);
    await calm.page.waitForTimeout(400);
    r.check("no movement for visitors who asked their device for less", (await running(calm.page)).length === 0, await running(calm.page));
    await calm.context.close();
  },

  async "without JavaScript"() {
    const context = await browser.newContext({ ...PHONE, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(BASE);
    r.check("the page reads without JavaScript", await page.locator("h1").isVisible() && await page.locator("#contact-title").isVisible());
    r.info("form without JavaScript", { method: await page.locator(".contact-form").getAttribute("method"), action: await page.locator(".contact-form").getAttribute("action") });
    await context.close();
  },
};

const wanted = process.argv[3];
await pool(Object.entries(flows).filter(([name]) => !wanted || name.includes(wanted)), Number(process.env.WORKERS ?? 4), async ([name, run]) => {
  try { await run(); } catch (error) { r.check(`${name}: ran to the end`, false, error.message.split("\n").slice(0, 3).join(" ").slice(0, 400)); }
});
await browser.close();
r.done();
