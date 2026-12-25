// Sends one marked test enquiry through the contact form of SITE_URL, to prove
// the path from the form to the owner's email. With REHEARSAL=1 the request is
// answered here, so nothing is sent.
import { chromium } from "@playwright/test";

const site = process.env.SITE_URL;
const rehearsal = process.env.REHEARSAL === "1";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ locale: "he-IL", viewport: { width: 1280, height: 900 } });

const problems = [];
page.on("pageerror", (error) => problems.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") problems.push(message.text());
});

// Whatever happens on the page, a second enquiry never leaves this browser.
let sent = 0;
await page.route("**/api/leads", (route) => {
  sent += 1;
  if (sent > 1) return route.abort();
  return rehearsal ? route.fulfill({ status: 201, json: { ok: true } }) : route.continue();
});

await page.goto(site, { waitUntil: "load" });
// Declining keeps the test out of the site's statistics.
await page.getByRole("button", { name: "ללא עוגיות מדידה" }).click();

// The owner's own details, as the site already shows them.
const shown = async (scheme) => {
  const href = await page.locator(`a[href^="${scheme}:"]`).first().getAttribute("href");
  return href.slice(scheme.length + 1);
};

const form = page.locator("form.contact-form");
await form.locator('[name="name"]').fill("ניסן סיני (בדיקה)");
await form.locator('[name="phone"]').fill(await shown("tel"));
await form.locator('[name="email"]').fill(await shown("mailto"));
await form.locator('[name="service"]').selectOption("other");
await form
  .locator('[name="message"]')
  .fill("בדיקה של ההתראות באימייל מהאתר. זו לא פנייה אמיתית, ואפשר להתעלם ממנה.");
await form.locator('[name="consent"]').check();

const answered = page.waitForResponse((response) => response.url().endsWith("/api/leads"));
await form.locator('button[type="submit"]').click();
const status = (await answered).status();

const result = form.locator('[role="status"]');
await result.filter({ hasText: /\S/ }).waitFor({ timeout: 15_000 });
const message = (await result.textContent()).trim();
console.log(JSON.stringify({ rehearsal, status, message, sent, problems }, null, 2));
await browser.close();
process.exitCode = status === 201 && sent === 1 ? 0 : 1;
