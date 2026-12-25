import { expect, test, type Page } from "@playwright/test";

// The logo and the menu at the top of the pages around the home page.

const LANGUAGES = [
  { home: "/", prefix: "", other: "/en" },
  { home: "/en", prefix: "/en", other: "" },
];
const INNER_PAGES = ["/blog", "/blog/website-cost-israel", "/services/website-development", "/privacy", "/accessibility"];

const menuOf = (page: Page) => page.locator(".desktop-nav a")
  .evaluateAll((links) => links.map((link) => ({ label: link.textContent, href: link.getAttribute("href")! })));

/** Follows a link of the menu, wide or behind the button. */
async function followMenu(page: Page, href: string) {
  const button = page.locator(".mobile-menu-button");
  const narrow = await button.isVisible();
  if (narrow) await button.click();
  await page.locator(`${narrow ? ".mobile-menu-panel" : ".desktop-nav"} a[href="${href}"]`).click();
}

/** Where the page stands, once it has stopped moving. */
async function restingPlace(page: Page) {
  let place = -1;
  await expect.poll(async () => {
    const before = place;
    place = await page.evaluate(() => Math.round(scrollY));
    return place === before;
  }, { intervals: [200] }).toBe(true);
  return place;
}

test("every inner page carries the menu of the home page", async ({ page }) => {
  for (const { home, prefix, other } of LANGUAGES) {
    await page.goto(home);
    const homeMenu = await menuOf(page);
    expect(homeMenu.length).toBeGreaterThan(5);
    for (const { href } of homeMenu) await expect(page.locator(href), href).toHaveCount(1);

    for (const path of INNER_PAGES) {
      await page.goto(prefix + path);
      const expected = homeMenu.map(({ label, href }) => ({
        label,
        href: href !== "#blog" ? home + href : path === "/blog" ? "#blog-content" : `${prefix}/blog`,
      }));
      expect(await menuOf(page), prefix + path).toEqual(expected);
      await expect(page.locator(".site-header .brand")).toHaveAttribute("href", home);
      await expect(page.locator(".site-header .brand img")).toBeVisible();
      await expect(page.locator(".header-cta")).toHaveAttribute("href", `${home}#contact`);
      await expect(page.locator(".language-switch")).toHaveCount(1);
      await expect(page.locator(".language-switch")).toHaveAttribute("href", other + path);
    }
  }
});

test("the menu marks the part of the site the visitor is in", async ({ page }) => {
  for (const [path, label, value] of [
    ["/blog", "בלוג", "page"],
    ["/blog/website-cost-israel", "בלוג", "true"],
    ["/services/website-development", "שירותים", "true"],
    ["/en/blog", "Blog", "page"],
    ["/en/services/custom-business-software", "Services", "true"],
  ]) {
    await page.goto(path);
    const marked = page.locator(".desktop-nav [aria-current]");
    await expect(marked, path).toHaveText([label]);
    await expect(marked, path).toHaveAttribute("aria-current", value);
    await expect(marked, path).toHaveCSS("text-decoration-line", "underline");
  }

  // The two policies are not in the menu.
  await page.goto("/privacy");
  await expect(page.locator(".desktop-nav a")).not.toHaveCount(0);
  await expect(page.locator(".desktop-nav [aria-current]")).toHaveCount(0);
});

test("a menu link leads from a guide to the home page, and 'back' to the same line", async ({ page }) => {
  await page.goto("/blog/website-cost-israel");
  await page.evaluate(() => scrollTo({ top: 600, behavior: "instant" }));
  const from = await restingPlace(page);
  expect(from).toBeGreaterThan(300);

  await followMenu(page, "/#faq");
  await page.waitForURL("**/#faq");
  await expect(page.locator(".mobile-menu-panel")).toHaveCount(0);
  await restingPlace(page);
  const header = (await page.locator(".site-header").boundingBox())!;
  const section = (await page.locator("#faq").boundingBox())!;
  expect(section.y).toBeGreaterThanOrEqual(header.height - 1);
  expect(section.y).toBeLessThan(header.height + 24);

  await page.goBack();
  await expect(page.locator("#post-content")).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(from, -1);
});

for (const { home, prefix } of LANGUAGES) {
  test(`'back' from a guide returns to ${home} after a link of its menu`, async ({ page }) => {
    await page.goto(home);
    await followMenu(page, "#services");
    const section = await restingPlace(page);
    const card = page.locator(`#blog a[href^="${prefix}/blog/"]`).first();
    await card.evaluate((link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
    const from = await restingPlace(page);
    expect(from).toBeGreaterThan(section + 1000);

    await card.click();
    await expect(page.locator("#post-content")).toBeVisible();
    await page.goBack();
    await expect(page.locator("#post-content")).toHaveCount(0);
    await expect(page.locator("#blog")).toBeInViewport();
    // To the line itself, not to the section in the address.
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(from, -1);
  });
}

test("on the blog page its own menu link leads to the top", async ({ page }) => {
  await page.goto("/blog");
  await page.evaluate(() => scrollTo({ top: 500, behavior: "instant" }));
  await followMenu(page, "#blog-content");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test("the header covers no text and leaves room to read", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium");
  for (const [width, height, stays] of [[390, 844, true], [820, 1180, true], [1366, 768, true], [844, 390, false]] as const) {
    await page.setViewportSize({ width, height });
    for (const path of [...INNER_PAGES, "/en/blog"]) {
      await page.goto(path);
      const header = page.locator(".site-header");
      const { height: bar } = (await header.boundingBox())!;
      const first = (await page.locator("main.legal-page > *").first().boundingBox())!;
      expect(first.y, `${path} ${width}x${height}`).toBeGreaterThanOrEqual(bar);
      expect(first.y, `${path} ${width}x${height}`).toBeLessThan(bar + 80);

      await page.evaluate(() => scrollTo({ top: 700, behavior: "instant" }));
      if (stays) await expect(header, `${path} ${width}x${height}`).toBeInViewport({ ratio: 1 });
      else await expect(header, `${path} ${width}x${height}`).not.toBeInViewport();
    }
  }
});

test("a printed guide has the header on its first page only", async ({ page }) => {
  await page.goto("/blog/website-cost-israel");
  await expect(page.locator(".site-header")).toHaveCSS("position", "fixed");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".site-header")).toHaveCSS("position", "absolute");
});
