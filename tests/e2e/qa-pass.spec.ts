import { expect, test } from "@playwright/test";

// One test for each fault that the check of the live site in December 2026 found.

test.describe("sizes set by the test itself", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium");
  });

  test("every menu link shows on a phone held sideways", async ({ page }) => {
    for (const path of ["/", "/en"]) {
      for (const [width, height] of [[667, 375], [844, 390], [932, 430]]) {
        await page.setViewportSize({ width, height });
        await page.goto(path);
        await page.locator(".mobile-menu-button").click();
        for (const link of await page.locator(".mobile-menu-panel a").all()) {
          await expect(link, `${path} ${width}x${height}`).toBeInViewport({ ratio: 1 });
        }
      }
    }
  });

  test("a menu taller than the screen scrolls to its last link", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 300 });
    await page.goto("/");
    await page.locator(".mobile-menu-button").click();
    const last = page.locator(".mobile-menu-panel a").last();
    await expect(last).not.toBeInViewport();
    await page.keyboard.press("Shift+Tab");
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 1 });
  });

  test("turning a tablet with the menu open does not lock the page", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto("/");
    await page.locator(".mobile-menu-button").click();
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
    await page.setViewportSize({ width: 1366, height: 768 });
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
  });

  test("a visible scroll bar moves nothing and hides nothing", async ({ playwright, launchOptions, baseURL }) => {
    const browser = await playwright.chromium.launch({ ...launchOptions, ignoreDefaultArgs: ["--hide-scrollbars"] });
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await page.addInitScript(() => localStorage.setItem("public-analytics-consent-v1", "denied"));
    const left = async () => (await page.locator(".site-header .brand").boundingBox())!.x;
    for (const path of ["/", "/en"]) {
      await page.setViewportSize({ width: 1000, height: 800 });
      await page.goto(baseURL + path);
      expect(await page.evaluate(() => innerWidth - document.documentElement.clientWidth)).toBeGreaterThan(0);
      const before = await left();
      await page.locator(".mobile-menu-button").click();
      await expect(page.locator(".mobile-menu-panel")).toBeVisible();
      expect(Math.abs((await left()) - before), path).toBeLessThan(1);

      await page.setViewportSize({ width: 600, height: 800 });
      await page.goto(baseURL + path);
      const hero = await page.locator(".hero-copy").evaluate((element) => {
        const box = element.getBoundingClientRect();
        return { start: box.left, end: document.documentElement.clientWidth - box.right };
      });
      expect(Math.abs(hero.start - hero.end), path).toBeLessThan(1);
    }
    await browser.close();
  });

  test("the scroll hint is free of the accessibility button", async ({ page }) => {
    for (const [width, height] of [[1366, 768], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      for (const path of ["/", "/en"]) {
        await page.goto(path);
        const cue = (await page.locator(".scroll-cue").boundingBox())!;
        const button = (await page.locator('button[aria-controls="accessibility-tools"]').boundingBox())!;
        const apart = cue.x + cue.width <= button.x || button.x + button.width <= cue.x;
        expect(apart, `${path} ${width}: ${JSON.stringify({ cue, button })}`).toBe(true);
      }
    }
  });

  test("blog, service and legal pages stand in one readable column", async ({ page }) => {
    for (const width of [1366, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["/blog", "/en/blog", "/blog/website-cost-israel", "/services/website-development", "/privacy", "/en/accessibility"]) {
        await page.goto(path);
        const { start, widest } = await page.locator("main.legal-page").evaluate((main) => {
          const rtl = getComputedStyle(main).direction === "rtl";
          const parts = [...main.querySelectorAll(".legal-back, .breadcrumbs, h1, section")].map((part) => part.getBoundingClientRect());
          return { start: parts.map((box) => Math.round(rtl ? box.right : box.left)), widest: Math.max(...parts.map((box) => box.width)) };
        });
        expect(widest, `${path} ${width}`).toBeLessThanOrEqual(850);
        expect(Math.max(...start) - Math.min(...start), `${path} ${width}: ${start}`).toBeLessThanOrEqual(1);
      }
    }
  });

  test("the footer's sentence is not squeezed into a tall column", async ({ page }) => {
    await page.goto("/");
    for (const width of [700, 1024, 1366, 1500, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const lines = await page.locator("footer p").first().evaluate((element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight));
      expect(lines, `${width}`).toBeLessThan(2.5);
    }
  });

  test("a phone number stays on one line", async ({ page }) => {
    const lines = (number: Element) => {
      const text = document.createRange();
      text.selectNodeContents(number);
      return new Set([...text.getClientRects()].map((box) => Math.round(box.top))).size;
    };
    for (const width of [320, 344, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/privacy", "/accessibility", "/en/privacy", "/en/accessibility"]) {
        await page.goto(path);
        const link = page.locator('main a[href="tel:+972587170978"]').first();
        await expect(link).toHaveText("058-7170978");
        expect(await link.evaluate(lines), `${path} ${width}`).toBe(1);
      }
    }
  });

  test("the English page mirrors the lines of the Hebrew one", async ({ page }) => {
    const sides = async (path: string, mirror: boolean) => {
      await page.goto(path);
      return page.evaluate((mirror) => [".brand-copy", ".project-copy", ".process-grid li", ".service-card", ".post-grid > li"].map((selector) => {
        const style = getComputedStyle(document.querySelectorAll(selector)[selector.endsWith("li") ? 1 : 0]);
        const [start, end] = mirror ? (["Left", "Right"] as const) : (["Right", "Left"] as const);
        return [selector, style[`padding${start}`], style[`padding${end}`], style[`border${start}Width`], style[`border${end}Width`]].join(" ");
      }), mirror);
    };
    for (const width of [390, 1366]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await sides("/en", true), `${width}`).toEqual(await sides("/", false));
    }
  });

  test("text enlarged in the browser's settings is never cut", async ({ page }) => {
    const client = await page.context().newCDPSession(page);
    for (const percent of [150, 200]) {
      await client.send("Page.setFontSizes", { fontSizes: { standard: 0.16 * percent } });
      for (const width of [320, 390, 1366]) {
        await page.setViewportSize({ width, height: 800 });
        for (const path of ["/", "/en", "/blog/website-cost-israel", "/services/website-development", "/privacy", "/admin"]) {
          await page.goto(path);
          await page.evaluate(() => document.fonts.ready);
          const cut = await page.evaluate(() => {
            const found = new Set<string>();
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
              const element = walker.currentNode.parentElement!;
              if (!walker.currentNode.nodeValue?.trim() || !element.checkVisibility()) continue;
              if (element.closest("script, option, .visually-hidden, .honeypot, .marquee-strip, .skip-link, [aria-hidden=true]")) continue;
              const text = document.createRange();
              text.selectNodeContents(walker.currentNode);
              for (const box of text.getClientRects()) {
                if (box.width > 2 && (box.left < -1 || box.right > document.documentElement.clientWidth + 1)) found.add(element.textContent!.trim().slice(0, 40));
              }
            }
            return [...found];
          });
          expect(cut, `${path} ${width}px ${percent}%`).toEqual([]);
        }
      }
    }
  });
});

test("the last menu link brings its title to the top of a phone", async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("mobile"));
  await page.goto("/");
  await page.locator(".mobile-menu-button").click();
  await page.locator('.mobile-menu-panel a[href="#about"]').click();
  const title = page.locator("#about h2");
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => (await title.boundingBox())!.y / page.viewportSize()!.height, { timeout: 4000 })
    .toBeLessThan(0.5);
});

test("'back' returns to the same place without rolling the page", async ({ page }) => {
  await page.goto("/");
  const card = page.locator(".post-card a").first();
  await card.scrollIntoViewIfNeeded();
  let from = -1;
  await expect.poll(async () => {
    const before = from;
    from = await page.evaluate(() => scrollY);
    return from > 0 && from === before;
  }, { intervals: [200] }).toBe(true);
  await card.click();
  await page.waitForURL("**/blog/*");
  await page.evaluate(() => {
    const places: number[] = [];
    addEventListener("scroll", () => places.push(Math.round(scrollY)));
    Object.assign(window, { places });
  });
  await page.goBack();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(from, -1);
  // Rolling would pass through many places on the way.
  const places = await page.evaluate(() => (window as unknown as { places: number[] }).places);
  expect(new Set(places.filter((place) => Math.abs(place - from) > 5 && place > 5)).size).toBeLessThanOrEqual(1);
});

test("the movement switch stops every endless animation", async ({ page }) => {
  await page.goto("/");
  await page.locator('button[aria-controls="accessibility-tools"]').click();
  const endless = () => page.evaluate(() => document.getAnimations()
    .filter((item) => item.playState === "running" && item.effect?.getComputedTiming().iterations === Infinity).length);
  expect(await endless()).toBeGreaterThan(0);
  await page.getByRole("button", { name: /הפחתת תנועה/ }).click();
  await expect.poll(endless).toBe(0);
});

test("the field to correct is in view and marked for the keyboard", async ({ page }) => {
  await page.goto("/#contact");
  await page.getByRole("button", { name: /שליחת הפרטים/ }).click();
  const name = page.getByLabel("שם מלא *");
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport({ ratio: 1 });
  const header = (await page.locator(".site-header").boundingBox())!;
  expect((await name.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);

  await page.getByLabel("אימייל").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(".contact-form select")).toBeFocused();
  await expect(page.locator(".contact-form select")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("checkbox")).toBeFocused();
  await expect(page.getByRole("checkbox")).toHaveCSS("outline-style", "solid");
});

test("an email address is typed from left to right in Hebrew too", async ({ page }) => {
  for (const path of ["/", "/admin"]) {
    await page.goto(path);
    await expect(page.locator('input[type="email"]').first(), path).toHaveCSS("direction", "ltr");
  }
});

test("Windows high contrast shows the edge of the send button", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await expect(page.locator(".submit-button")).toHaveCSS("border-top-width", "1px");
});

test.describe("before the visitor answers the consent strip", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a phone held sideways still shows the page", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium");
    for (const path of ["/", "/en"]) {
      for (const [width, height] of [[667, 375], [844, 390], [932, 430]]) {
        await page.setViewportSize({ width, height });
        await page.goto(path);
        const strip = (await page.locator(".analytics-consent").boundingBox())!;
        const button = (await page.locator('button[aria-controls="accessibility-tools"]').boundingBox())!;
        const header = (await page.locator(".site-header").boundingBox())!;
        expect(strip.y - header.height, `${path} ${width}x${height}`).toBeGreaterThan(100);
        expect(strip.x + strip.width <= button.x || button.x + button.width <= strip.x, `${path} ${width}x${height}`).toBe(true);
      }
    }
  });

  test("nothing that the keyboard reaches hides under it", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const path of ["/", "/blog/website-cost-israel"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("style", /--consent-room/);
      const hidden = await page.evaluate(() => {
        const strip = document.querySelector(".analytics-consent")!;
        return [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary")]
          .filter((element) => {
            element.focus();
            const { left, top, width, height } = element.getBoundingClientRect();
            return document.activeElement === element && !strip.contains(element)
              && strip.contains(document.elementFromPoint(left + width / 2, top + height / 2));
          })
          .map((element) => element.outerHTML.slice(0, 80));
      });
      expect(hidden, path).toEqual([]);
    }
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, storageState: { cookies: [], origins: [] } });

  test("the form offers the phone and keeps the details out of the address", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".contact-form")).toHaveAttribute("method", "post");
    await expect(page.locator('.contact-form a[href="tel:+972587170978"]')).toBeVisible();
  });
});
