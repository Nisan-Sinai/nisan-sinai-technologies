// The header on the blog and service pages: same place and same links as on the home page, menu, keyboard, "back".
//   node header.mjs <places|paths|menu> <engine>
import { createRequire } from "node:module";
import { BASE, PAGES, pool, reporter } from "./lib.mjs";
const [part = "places", engine = "chromium"] = process.argv.slice(2);
const playwright = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const TAB = engine === "webkit" ? "Alt+Tab" : "Tab", BACKTAB = engine === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab";
// PATHS="/privacy /en/privacy" checks only these pages.
const ONLY = process.env.PATHS?.split(" ");
const INNER = ONLY ?? PAGES.filter((path) => path !== "/" && path !== "/en");
const r = reporter(`header-${part}-${engine}`);
const browser = await playwright[engine].launch();
const open = async (path, viewport, extra = {}) => {
  const context = await browser.newContext({ viewport, ...extra });
  await context.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
  const page = await context.newPage();
  page.on("pageerror", (error) => r.check(`no script error ${path}`, false, String(error).slice(0, 200)));
  await page.goto(BASE + path);
  if (extra.javaScriptEnabled !== false) await page.waitForFunction(() => history.state?.__NA, undefined, { timeout: 20_000 });
  return page;
};
const still = async (page) => { let was = -1, times = 0; for (let i = 0; i < 40 && times < 3; i += 1) { const now = await page.evaluate(() => scrollY); times = now === was ? times + 1 : 0; was = now; await page.waitForTimeout(80); } return Math.round(was); };
const wait = async (page, test, arg) => page.waitForFunction(test, arg, { timeout: 6000 }).then(() => true, () => false);

if (part === "places") {
  // Same box for every part of the header, on every page and width.
  const parts = () => {
    const box = (selector) => [...document.querySelectorAll(`.site-header ${selector}`)].map((el) => { const b = el.getBoundingClientRect(); return b.width ? [b.left, b.top, b.width, b.height].map((v) => Math.round(v)).join(" ") : "-"; });
    const header = document.querySelector(".site-header").getBoundingClientRect(), first = document.querySelector("main.legal-page > *")?.getBoundingClientRect();
    return { same: { header: [header.left, header.top, header.width, header.height].map(Math.round).join(" "), brand: box(".brand"), mark: box(".brand-mark"), nav: box(".desktop-nav a"), lang: box(".language-switch"), cta: box(".header-cta"), menu: box(".mobile-menu-button") },
      gap: first ? Math.round(first.top - header.bottom) : null, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  };
  await pool([320, 344, 360, 390, 430, 600, 681, 768, 820, 1024, 1100, 1250, 1251, 1280, 1366, 1440, 1920], 4, async (width) => {
    for (const prefix of ["", "/en"]) {
      const page = await open(prefix || "/", { width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      const home = await page.evaluate(parts);
      for (const path of INNER.filter((p) => p.startsWith("/en") === Boolean(prefix))) {
        await page.goto(BASE + path); await page.evaluate(() => document.fonts.ready);
        const here = await page.evaluate(parts);
        r.check(`same header as on the home page ${path} ${width}`, JSON.stringify(here.same) === JSON.stringify(home.same), JSON.stringify(here.same) === JSON.stringify(home.same) ? "" : { home: home.same, here: here.same });
        r.check(`the text starts below the header ${path} ${width}`, here.gap >= 12 && here.gap <= 64, String(here.gap));
        r.check(`nothing wider than the screen ${path} ${width}`, here.wide <= 0, String(here.wide));
      }
      await page.context().close();
    }
  });
}

if (part === "paths") {
  // Every link of the wide menu, and "back".
  await pool(ONLY ?? ["/blog", "/blog/website-cost-israel", "/services/website-development", "/en/blog", "/en/blog/website-cost-israel", "/en/services/custom-business-software"], 3, async (path) => {
    const page = await open(path, { width: 1366, height: 800 });
    let loads = 0; page.on("request", (request) => { if (request.isNavigationRequest()) loads += 1; });
    const links = await page.locator(".site-header .brand, .desktop-nav a, .header-cta").evaluateAll((all) => all.map((a) => a.getAttribute("href")));
    for (const href of links) {
      await page.evaluate(() => scrollTo({ top: 500, behavior: "instant" }));
      const was = await still(page);
      const own = href.startsWith("#");
      await page.locator(`.site-header a[href="${href}"]`).first().click();
      const arrived = await wait(page, (to) => location.pathname + location.hash === to, own ? path + href : href);
      await still(page);
      const now = await page.evaluate((id) => { const target = id && document.getElementById(id); return { url: location.pathname + location.hash, top: target ? Math.round(target.getBoundingClientRect().top) : null, y: Math.round(scrollY), header: Math.round(document.querySelector(".site-header").getBoundingClientRect().bottom), end: Math.round(document.documentElement.scrollHeight - innerHeight - scrollY) }; }, href.split("#")[1] ?? "");
      r.check(`${href} leads to its place ${path}`, arrived && (own || now.top === null ? now.y === 0 : (now.top >= now.header - 1 && now.top <= now.header + 12) || now.end <= 1), JSON.stringify(now));
      await page.goBack();
      const back = await wait(page, ([to, place]) => location.pathname + location.hash === to && document.querySelector("main.legal-page") && Math.abs(scrollY - place) < 4, [path, was]);
      r.check(`back from ${href} ${path}`, back, JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.hash, y: scrollY, inner: Boolean(document.querySelector("main.legal-page")) }))) + ` was ${was}`);
    }
    r.check(`the site is not loaded again ${path}`, loads === 0, String(loads));
    await page.context().close();
  });
  // Home, a link of the menu, another page, "back", "forward".
  for (const viewport of [{ width: 1366, height: 800 }, { width: 390, height: 844 }]) for (const [home, prefix] of [["/", ""], ["/en", "/en"]]) for (const [section, link] of [["#blog", `#blog a[href^="${prefix}/blog/"]`], ["#services", `.services-section a[href^="${prefix}/services/"]`], ["#projects", `#blog a[href^="${prefix}/blog/"]`]]) {
    const name = `${home}${section} ${viewport.width}`;
    const page = await open(home, viewport);
    if (viewport.width < 1000) await page.locator(".mobile-menu-button").click();
    await page.locator(`${viewport.width < 1000 ? ".mobile-menu-panel" : ".desktop-nav"} a[href="${section}"]`).click();
    await wait(page, (hash) => location.hash === hash, section);
    const place = await still(page);
    r.check(`the page moves to the section ${name}`, place > 300, String(place));
    await page.locator(link).first().scrollIntoViewIfNeeded(); const from = await still(page);
    await page.locator(link).first().click();
    await wait(page, () => document.querySelector("main.legal-page"));
    await still(page); await page.goBack();
    const back = await wait(page, ([hash, y]) => location.hash === hash && document.querySelector(".hero") && Math.abs(scrollY - y) < 4, [section, from]);
    r.check(`back returns to the section ${name}`, back, JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.hash, y: scrollY, home: Boolean(document.querySelector(".hero")) }))) + ` was ${from}`);
    await page.goBack(); r.check(`and back again to the top ${name}`, await wait(page, () => location.hash === "" && document.querySelector(".hero") && scrollY < 4), JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.hash, y: scrollY }))));
    await page.goForward(); r.check(`forward to the section ${name}`, await wait(page, ([hash, y]) => location.hash === hash && Math.abs(scrollY - y) < 4, [section, from]), JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.hash, y: scrollY }))) + ` was ${from}`);
    await page.goForward(); r.check(`forward to the page ${name}`, await wait(page, () => document.querySelector("main.legal-page")));
    await page.context().close();
  }
  // A link pressed before the site's code has loaded, and two steps back at once.
  const context = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  await context.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
  const page = await context.newPage(); let slow = true;
  await page.route("**/_next/static/**/*.js", async (route) => { if (slow) await new Promise((done) => setTimeout(done, 2500)); await route.continue(); });
  await page.goto(BASE + "/", { waitUntil: "commit" });
  await page.locator('.desktop-nav a[href="#blog"]').click();
  r.info("pressed before the code ran", await page.evaluate(() => ({ url: location.pathname + location.hash, note: Boolean(history.state?.__NA) })));
  await wait(page, () => history.state?.__NA); slow = false; await still(page);
  await page.locator('#blog a[href^="/blog/"]').first().click(); await wait(page, () => document.querySelector("main.legal-page")); await still(page);
  await page.evaluate(() => history.go(-2));
  r.check("two steps back at once", await wait(page, () => location.pathname === "/" && document.querySelector(".hero")), JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.hash, home: Boolean(document.querySelector(".hero")) }))));
  await context.close();
}

if (part === "menu") {
  await pool(ONLY ?? ["/blog", "/blog/website-cost-israel", "/services/website-development", "/en/blog", "/en/blog/website-cost-israel", "/en/services/custom-business-software"], 3, async (path) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 820, height: 1180 }]) {
      const name = `${path} ${viewport.width}`;
      const page = await open(path, viewport);
      const button = page.locator(".mobile-menu-button"), panel = page.locator(".mobile-menu-panel");
      await button.click(); await panel.waitFor();
      const seen = await page.evaluate(() => [...document.querySelectorAll(".mobile-menu-panel a")].map((a) => { const b = a.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { text: a.textContent, ok: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth && b.height >= 44 && a.contains(top) }; }));
      r.check(`every link of the open menu is in view and can be pressed ${name}`, seen.length >= 7 && seen.every((s) => s.ok), JSON.stringify(seen.filter((s) => !s.ok)));
      r.check(`the first link has the focus ${name}`, await page.evaluate(() => document.activeElement === document.querySelector(".mobile-menu-panel a")));
      await page.keyboard.press(BACKTAB);
      r.check(`the keyboard stays inside the open menu ${name}`, await page.evaluate(() => document.activeElement === [...document.querySelectorAll(".mobile-menu-panel a")].at(-1)));
      await page.keyboard.press("Escape");
      r.check(`Escape closes the menu ${name}`, (await panel.count()) === 0 && await button.evaluate((el) => el === document.activeElement));
      await button.click(); await panel.waitFor(); await page.mouse.click(viewport.width / 2, viewport.height - 12); await page.waitForTimeout(100);
      r.check(`a press outside closes the menu ${name}`, (await panel.count()) === 0);
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await button.click(); await panel.waitFor(); await panel.locator('a[href$="#pricing"]').click();
      const there = await wait(page, () => location.hash === "#pricing" && document.querySelector(".hero"));
      await still(page);
      const place = await page.evaluate(() => { const t = document.getElementById("pricing")?.getBoundingClientRect().top, h = document.querySelector(".site-header").getBoundingClientRect(); return { top: Math.round(t), header: Math.round(h.bottom), locked: getComputedStyle(document.body).overflow }; });
      r.check(`a link of the menu leads to its section ${name}`, there && place.top >= place.header - 1 && place.top <= place.header + 12 && place.locked !== "hidden" && (await panel.count()) === 0, JSON.stringify(place));
      await page.context().close();
    }
    // The keyboard: the skip link, the header in its order, and nothing under the header on the way back up.
    const page = await open(path, { width: 1366, height: 768 }, { reducedMotion: "reduce" });
    const focus = () => page.evaluate(() => { const el = document.activeElement; const b = el.getBoundingClientRect(); return { text: (el.textContent.trim() || el.getAttribute("title") || "").slice(0, 24), cls: el.className || el.closest("nav")?.className || el.tagName, top: Math.round(b.top), bottom: Math.round(b.bottom), inMain: Boolean(el.closest("main")) }; });
    const order = [];
    for (let i = 0; i < 13; i += 1) { await page.keyboard.press(TAB); order.push(await focus()); if (order.at(-1).inMain) break; }
    r.check(`the keyboard goes through the header first, then the text ${path}`, order[0]?.cls === "skip-link" && order[1]?.cls === "brand" && order.slice(2, 9).every((o) => o.cls === "desktop-nav") && order[9]?.cls === "language-switch" && order[10]?.cls === "header-cta" && order[11]?.inMain, JSON.stringify(order.map((o) => o.cls)));
    await page.goto(BASE + path); await page.waitForFunction(() => history.state?.__NA);
    await page.keyboard.press(TAB); await page.keyboard.press("Enter"); await page.waitForTimeout(150); await page.keyboard.press(TAB);
    r.check(`the skip link passes over the header ${path}`, (await focus()).inMain, JSON.stringify(await focus()));
    const stops = await page.locator("main.legal-page a, footer a").count();
    for (let i = 0; i < stops - 1; i += 1) await page.keyboard.press(TAB);
    const under = [];
    for (let i = 0; i < stops - 2; i += 1) { await page.keyboard.press(BACKTAB); await page.waitForTimeout(engine === "chromium" ? 15 : 40); const f = await focus(); if (f.inMain && f.top < 84) under.push(f); }
    r.check(`going back up, the focus is never under the header ${path}`, under.length === 0, JSON.stringify(under.slice(0, 3)));
    await page.context().close();
    // Without JavaScript the logo and the wide menu still lead home.
    const plain = await open(path, { width: 1366, height: 768 }, { javaScriptEnabled: false });
    await plain.locator('.desktop-nav a[href$="#faq"]').click(); await plain.waitForURL(/#faq$/);
    r.check(`without JavaScript a menu link leads to the home page ${path}`, (await plain.locator("#faq").count()) === 1 && (await plain.locator(".hero").count()) === 1);
    await plain.context().close();
  });
}
await browser.close();
r.done();
