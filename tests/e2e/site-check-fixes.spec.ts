import { expect, test } from "@playwright/test";

test("Hebrew text renders in the site's own font", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const client = await page.context().newCDPSession(page);
  await client.send("DOM.enable");
  await client.send("CSS.enable");
  const { root } = await client.send("DOM.getDocument");

  for (const selector of ["h1", ".hero-copy > p", ".button-primary"]) {
    const { nodeId } = await client.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await client.send("CSS.getPlatformFontsForNode", { nodeId });
    const heebo = fonts.find((font) => font.familyName.startsWith("Heebo"));
    expect(heebo?.isCustomFont, `${selector}: ${JSON.stringify(fonts)}`).toBe(true);
  }
});

test("the form names the fields to correct and sends nothing", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/leads", (route) => {
    requests += 1;
    return route.fulfill({ status: 201, contentType: "application/json", body: '{"ok":true}' });
  });
  await page.goto("/#contact");
  await page.getByLabel("שם מלא *").fill("לקוח בדיקה");
  await page.getByLabel("טלפון *").fill("הטלפון שלי");
  await page.getByLabel("אימייל").fill("a@b");
  await page.getByLabel("כמה מילים על הפרויקט *").fill("אני צריך אתר חדש לעסק.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /שליחת הפרטים/ }).click();

  const phone = page.getByLabel("טלפון *");
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAccessibleDescription(/מספר טלפון תקין/);
  await expect(page.getByLabel("אימייל")).toHaveAccessibleDescription(/אינה תקינה/);
  await expect(page.locator(".field-error")).toHaveCount(2);
  await expect(page.getByRole("status")).toContainText("השדות המסומנים");
  expect(requests).toBe(0);

  await phone.fill("050-1234567");
  await expect(page.locator(".field-error")).toHaveCount(1);
  await page.getByLabel("אימייל").fill("");
  await page.getByRole("button", { name: /שליחת הפרטים/ }).click();
  await expect(page.getByRole("status")).toContainText("הפרטים התקבלו");
  expect(requests).toBe(1);
});

test("the form explains when too many leads were sent", async ({ page }) => {
  await page.route("**/api/leads", (route) =>
    route.fulfill({ status: 429, contentType: "application/json", body: '{"error":"too_many_requests"}' }),
  );
  await page.goto("/en#contact");
  await page.getByLabel("Full name *").fill("Test visitor");
  await page.getByLabel("Phone *").fill("050-1234567");
  await page.getByLabel("A few words about the project *").fill("A new website for my business.");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Send details/ }).click();
  await expect(page.getByRole("status")).toContainText("Too many requests");
});

test("every response forbids framing and the pages run within the policy", async ({ page, request }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) blocked.push(message.text());
  });
  for (const path of ["/", "/en", "/admin", "/blog/website-cost-israel", "/api/health"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    if (!path.startsWith("/api/")) await page.goto(path);
  }
  expect(blocked).toEqual([]);
});

test("no visible text is smaller than 12 pixels", async ({ page }) => {
  for (const path of ["/", "/en", "/blog", "/blog/website-cost-israel", "/services/website-development", "/privacy", "/admin"]) {
    await page.goto(path);
    const small = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const found = new Set<string>();
      while (walker.nextNode()) {
        const element = walker.currentNode.parentElement;
        if (!walker.currentNode.nodeValue?.trim() || !element?.checkVisibility()) continue;
        const size = parseFloat(getComputedStyle(element).fontSize);
        if (size < 12) found.add(`${element.tagName}.${element.className} ${size}px`);
      }
      return [...found];
    });
    expect(small, path).toEqual([]);
  }
});

test("a phone does not zoom into the form fields", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("mobile"));
  await page.goto("/#contact");
  const sizes = await page
    .locator(".form-field :is(input:not([type=checkbox]), select, textarea)")
    .evaluateAll((fields) => fields.map((field) => parseFloat(getComputedStyle(field).fontSize)));
  expect(sizes).toHaveLength(6);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
});

test("the labels in the drawings stay inside their frames", async ({ page }) => {
  for (const path of ["/", "/en"]) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".capability > *, .signal-card-head > *, .mock-browser-bar > span")]
        .filter((label) => label.checkVisibility())
        .filter((label) => {
          const text = document.createRange();
          text.selectNodeContents(label);
          const inner = text.getBoundingClientRect();
          const frame = label.closest(".capability, .signal-card, .mock-browser-bar")!.getBoundingClientRect();
          return inner.left < frame.left + 4 || inner.right > frame.right - 4 || label.scrollWidth > label.clientWidth + 1;
        })
        .map((label) => label.textContent),
    );
    expect(outside, path).toEqual([]);
  }
});

test.describe("before a cookie choice", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the consent window leaves the accessibility button free", async ({ page }) => {
    for (const path of ["/", "/en"]) {
      await page.goto(path);
      const consent = page.locator(".analytics-consent");
      await expect(consent).toBeVisible();
      const window = (await consent.boundingBox())!;
      const button = (await page.locator('button[aria-controls="accessibility-tools"]').boundingBox())!;
      const apart =
        window.x + window.width <= button.x ||
        button.x + button.width <= window.x ||
        window.y + window.height <= button.y;
      expect(apart, `${path}: ${JSON.stringify({ window, button })}`).toBe(true);
    }
  });
});

for (const { path, lang, title, home } of [
  { path: "/no-such-page", lang: "he", title: "העמוד לא נמצא", home: "/" },
  { path: "/blog/no-such-post", lang: "he", title: "העמוד לא נמצא", home: "/" },
  { path: "/en/blog/no-such-post", lang: "en", title: "Page not found", home: "/en" },
]) {
  test(`${path} answers 404 with the site's own page`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator(`main a[href="${home}"]`).first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  });
}
