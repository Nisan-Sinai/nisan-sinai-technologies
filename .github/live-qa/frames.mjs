// Every place that is painted after "back" to an address with a section.
import { createRequire } from "node:module";
const pw = createRequire(process.env.PW_FROM ?? "/tmp/")("playwright");
const browser = await pw[process.argv[2] || "chromium"].launch();
for (const viewport of [{ width: 1366, height: 800 }, { width: 390, height: 844 }]) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
  const page = await context.newPage(); await page.goto((process.env.BASE_URL || "http://127.0.0.1:3100") + "/"); await page.waitForTimeout(800);
  if (viewport.width < 1000) await page.locator(".mobile-menu-button").click();
  await page.locator(`${viewport.width < 1000 ? ".mobile-menu-panel" : ".desktop-nav"} a[href="#services"]`).click(); await page.waitForTimeout(1300);
  const card = page.locator('#blog a[href^="/blog/"]').first(); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  const from = await page.evaluate(() => Math.round(scrollY));
  await card.click(); await page.waitForURL("**/blog/*"); await page.waitForTimeout(600);
  await page.evaluate(() => { window.seen = []; const look = () => { const now = `${document.querySelector(".hero") ? "home" : "guide"} ${Math.round(scrollY)}`; if (window.seen.at(-1) !== now) window.seen.push(now); }; (function tick() { requestAnimationFrame(() => { setTimeout(look, 0); tick(); }); })(); });
  await page.waitForTimeout(100); await page.goBack(); await page.waitForTimeout(1200);
  console.log(viewport.width, "left from", from, "painted:", JSON.stringify(await page.evaluate(() => window.seen)));
  await context.close();
}
await browser.close();
