// The admin page with invented enquiries. Every request to the database is answered inside the test browser.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { BASE, OUT, pool, reporter } from "./lib.mjs";
const require = createRequire(import.meta.url);
const playwright = require("playwright");
const AXE = process.env.AXE_PATH ?? require.resolve("axe-core/axe.min.js");
const r = reporter("admin");
const shots = `${OUT}/shots`;
mkdirSync(shots, { recursive: true });
const browser = await playwright.chromium.launch();
const SIZES = { phone: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, computer: { viewport: { width: 1366, height: 768 } } };
const lead = (id, extra) => ({ id: `00000000-0000-4000-8000-00000000000${id}`, name: "דנה כהן", business_name: null, phone: "050-1234567", email: null, service: null, message: "צריך אתר חדש לעסק.", status: "new", created_at: "2026-12-24T22:30:00+00:00", ...extra });
const LEADS = [
  lead(1),
  lead(2, { name: "<img src=x onerror=alert(1)>", business_name: "<script>window.hacked=1</script>", message: "<b>bold</b> & \"quotes\"\nשורה שנייה", service: "website", status: "contacted" }),
  lead(3, { name: "John Smith", business_name: "A very long business name ".repeat(4).trim(), email: `${"long.address.".repeat(8)}@example.com`, message: "מילהארוכהמאודבליאףרווח".repeat(20), service: "crm" }),
  lead(4, { status: "closed", service: "something-new" }),
];

async function admin(size, { login = 200, isAdmin = true, status = true } = {}) {
  const context = await browser.newContext({ ...SIZES[size], bypassCSP: true, locale: "he-IL" });
  const calls = [], problems = [];
  await context.route(/supabase\.co/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    calls.push(`${request.method()} ${url.pathname}${url.search}`);
    const reply = (code, body) => route.fulfill({ status: code, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }, body: JSON.stringify(body) });
    if (request.method() === "OPTIONS") return reply(200, {});
    if (url.pathname.endsWith("/settings")) return reply(200, { external: { google: true } });
    if (url.pathname.endsWith("/token")) return login === 200 ? reply(200, { access_token: "qa", refresh_token: "qa" }) : reply(login, { error: "invalid_grant" });
    if (url.pathname.endsWith("/user")) return reply(200, { email: "qa@example.com" });
    if (url.pathname.endsWith("/is_admin")) return reply(200, isAdmin);
    if (url.pathname.endsWith("/set_contact_lead_status")) return typeof status === "number" ? reply(status, {}) : reply(200, status);
    if (url.pathname.endsWith("/contact_leads")) return reply(200, LEADS);
    if (url.pathname.endsWith("/recover")) return reply(200, {});
    return reply(200, {});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("dialog", (dialog) => { problems.push(`dialog ${dialog.message()}`); dialog.dismiss(); });
  await page.goto(`${BASE}/admin`);
  const signIn = async () => { await page.getByLabel("אימייל").fill(" QA@Example.com "); await page.getByLabel("סיסמה", { exact: true }).fill("not-a-real-password"); await page.getByRole("button", { name: "כניסה עם סיסמה" }).click(); };
  return { context, page, calls, problems, signIn };
}
const axe = async (page, where) => {
  await page.addScriptTag({ path: AXE });
  const found = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.filter((item) => item.id !== "label-content-name-mismatch").map((item) => `${item.impact} ${item.id}: ${item.nodes[0].target.join(" ")}`));
  r.check(`axe ${where}`, found.length === 0, found);
};
const fits = async (page, where) => r.check(`fits the screen ${where}`, (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1, await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));

const jobs = Object.keys(SIZES).flatMap((size) => [
  async () => {
    const { context, page, signIn, problems } = await admin(size, { login: 400 });
    await fits(page, `login (${size})`);
    await axe(page, `login (${size})`);
    await page.screenshot({ path: `${shots}/admin-login-${size}.jpg`, type: "jpeg", quality: 75 });
    await signIn();
    r.check(`a wrong password is explained (${size})`, await page.getByText("האימייל או הסיסמה אינם נכונים").waitFor().then(() => true, () => false));
    r.check(`the button works again after a wrong password (${size})`, await page.getByRole("button", { name: "כניסה עם סיסמה" }).isEnabled());
    r.check(`login without errors (${size})`, problems.length === 0, problems);
    await context.close();
  },
  async () => {
    const { context, page, signIn } = await admin(size, { isAdmin: false });
    await signIn();
    await page.locator(".admin-notice-error").waitFor();
    r.check(`an account that is not an admin sees no enquiries (${size})`, !(await page.locator(".admin-lead-card").count()) && (await page.evaluate(() => localStorage.getItem("nisan-admin-session"))) === null, await page.locator(".admin-notice-error").textContent());
    await context.close();
  },
  async () => {
    const { context, page, signIn, problems, calls } = await admin(size);
    await signIn();
    await page.locator(".admin-lead-card").first().waitFor();
    r.check(`all enquiries are listed (${size})`, (await page.locator(".admin-lead-card").count()) === 4 && (await page.locator(".admin-inbox-stats dd").allTextContents()).join() === "4,2", await page.locator(".admin-inbox-stats dd").allTextContents());
    r.check(`code inside an enquiry stays plain text (${size})`, (await page.evaluate(() => window.hacked)) === undefined && (await page.locator(".admin-lead-card img, .admin-lead-card script").count()) === 0 && await page.getByText("<img src=x onerror=alert(1)>").first().isVisible());
    r.check(`the time is Israel time (${size})`, /0?0:30/.test(await page.locator(".admin-lead-card time").first().textContent()), await page.locator(".admin-lead-card time").first().textContent());
    await fits(page, `enquiries (${size})`);
    await axe(page, `enquiries (${size})`);
    await page.screenshot({ path: `${shots}/admin-inbox-${size}.jpg`, type: "jpeg", quality: 75, fullPage: true });
    const search = page.getByRole("searchbox");
    await search.fill("john");
    r.check(`search finds a name (${size})`, (await page.locator(".admin-lead-card").count()) === 1);
    await search.fill("אין כזה");
    r.check(`an empty search explains itself (${size})`, await page.getByText("אין פניות שתואמות").isVisible());
    await page.getByRole("button", { name: "ניקוי חיפוש וסינון" }).click();
    await page.getByRole("button", { name: "חדשות בלבד" }).click();
    r.check(`the new filter works (${size})`, (await page.locator(".admin-lead-card").count()) === 2);
    await page.getByRole("button", { name: "הכול" }).click();
    await page.getByRole("button", { name: "סימון בטיפול" }).first().click();
    await page.waitForTimeout(300);
    r.check(`marking as handled works (${size})`, (await page.locator(".admin-inbox-status").first().textContent()) === "בטיפול" && calls.some((call) => call.includes("set_contact_lead_status")));
    await page.reload();
    await page.locator(".admin-lead-card").first().waitFor();
    r.check(`the sign-in survives a refresh (${size})`, true);
    await page.getByRole("button", { name: "יציאה" }).click();
    r.check(`signing out clears the enquiries (${size})`, await page.getByRole("button", { name: "כניסה עם סיסמה" }).isVisible() && (await page.evaluate(() => localStorage.getItem("nisan-admin-session"))) === null);
    r.check(`admin without errors (${size})`, problems.length === 0, problems);
    await context.close();
  },
  async () => {
    for (const [name, status, text] of [["someone else changed it", false, "הפנייה השתנתה"], ["the save failed", 500, "לא הצלחנו לשמור"]]) {
      const { context, page, signIn } = await admin(size, { status });
      await signIn();
      await page.getByRole("button", { name: "סימון בטיפול" }).first().click();
      r.check(`status change, ${name}: explained (${size})`, await page.getByText(text).waitFor().then(() => true, () => false) && (await page.locator(".admin-inbox-status").first().textContent()) === "חדש");
      await context.close();
    }
  },
  async () => {
    const { context, page } = await admin(size);
    await page.getByRole("button", { name: "שכחתי סיסמה" }).click();
    r.check(`password reset asks for an email first (${size})`, await page.getByText("יש להזין את האימייל").isVisible());
    await page.getByLabel("אימייל").fill("qa@example.com");
    await page.getByRole("button", { name: "שכחתי סיסמה" }).click();
    r.check(`password reset does not reveal who has an account (${size})`, await page.getByText("אם קיים חשבון מתאים").waitFor().then(() => true, () => false));
    await page.goto(`${BASE}/admin#access_token=qa&refresh_token=qa&type=recovery`);
    await page.reload();
    r.check(`the reset link opens the new password form and leaves the address clean (${size})`, await page.getByRole("heading", { name: "בחירת סיסמה חדשה" }).waitFor().then(() => true, () => false) && !page.url().includes("access_token"), page.url());
    await page.locator("input[type=password]").nth(0).fill("0123456789a");
    await page.locator("input[type=password]").nth(1).fill("0123456789b");
    await page.getByRole("button", { name: "שמירת סיסמה חדשה" }).click();
    r.check(`two different passwords are refused (${size})`, await page.getByText("הסיסמאות אינן זהות").isVisible());
    await fits(page, `new password (${size})`);
    await context.close();
  },
]);
await pool(jobs, 5, async (job) => { try { await job(); } catch (error) { r.check("admin run", false, error.message.slice(0, 300)); } });
await browser.close();
r.done();
