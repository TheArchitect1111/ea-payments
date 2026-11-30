import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, type Browser, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const origin = "https://tb3.online";
const out = "artifacts/tb3/public-smoke";
const timeout = 60000;

async function visit(page: Page, pathname: string) {
  const response = await page.goto(origin + pathname, { waitUntil: "domcontentloaded", timeout });
  assert.ok(response, `No response for ${pathname}`);
  assert.ok(response.status() < 500, `${pathname} returned HTTP ${response.status()}`);
  return response;
}

test("TB3 public homepage and 14-card Coming Soon collection load without broken product images", { timeout: 180000 }, async () => {
  const browser: Browser = await chromium.launch();
  try {
    await mkdir(out, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await visit(page, "/");
    await page.locator("#enter-site-btn").click({ timeout: 12000 });
    await page.locator("#tarris-splash-intro").waitFor({ state: "hidden", timeout: 13000 });
    await page.locator("#merch").scrollIntoViewIfNeeded({ timeout: 15000 });
    const cards = page.locator("article[data-product-id]");
    assert.equal(await cards.count(), 14, "The storefront must show 14 products");
    assert.match(await page.locator("#merch").innerText(), /COMING SOON|RELEASE IN PREPARATION/i);
    assert.equal(await page.locator("#merch").getByRole("button", { name: /checkout|buy now|pay now|add to cart/i }).count(), 0, "Public checkout must remain unavailable");
    for (const card of await cards.all()) {
      const name = await card.getAttribute("data-product-id") ?? "unnamed product";
      const img = card.locator("img");
      await img.scrollIntoViewIfNeeded();
      await img.evaluate(async (image: HTMLImageElement) => {
        if (!image.complete) await new Promise<void>((resolve) => {
          image.addEventListener("load", () => resolve(), { once: true });
          image.addEventListener("error", () => resolve(), { once: true });
          setTimeout(resolve, 12000);
        });
      });
      assert.ok(await img.evaluate((image: HTMLImageElement) => image.naturalWidth > 0), `Broken product image: ${name}`);
    }
    await page.locator("#merch").scrollIntoViewIfNeeded();
    await page.screenshot({ path: out + "/desktop-merch.png", fullPage: false });
    console.log("PUBLIC_STOREFRONT: 14/14 images, Coming Soon, no checkout confirmed");
  } finally { await browser.close(); }
});

test("TB3 mobile public shop has no accidental horizontal overflow", { timeout: 120000 }, async () => {
  const browser = await chromium.launch();
  try {
    await mkdir(out, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1, hasTouch: true });
    await visit(page, "/tarris");
    await page.locator("#enter-site-btn").click({ timeout: 12000 });
    await page.locator("#tarris-splash-intro").waitFor({ state: "hidden", timeout: 13000 });
    await page.locator("#merch-store article[data-product-id]").first().scrollIntoViewIfNeeded({ timeout: 15000 });
    const firstMobileImage = page.locator("#merch-store article[data-product-id] img").first();
    await firstMobileImage.evaluate(async (img: HTMLImageElement) => {
      if (!img.complete) await Promise.race([
        new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        }),
        new Promise<void>(resolve => setTimeout(resolve, 12000)),
      ]);
    });
    assert.ok(await firstMobileImage.evaluate((img: HTMLImageElement) => img.naturalWidth > 0), "Visible mobile product image failed to load");
    const overflow = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
    console.log("MOBILE_WIDTH:", JSON.stringify(overflow));
    assert.ok(overflow.content <= overflow.viewport + 8, `Horizontal overflow: ${JSON.stringify(overflow)}`);
    await page.screenshot({ path: out + "/mobile-merch.png", fullPage: false });
  } finally { await browser.close(); }
});

test("TB3 booking form renders and unsigned visitor cannot enter private HQ", { timeout: 120000 }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await visit(page, "/tarris/book");
    assert.ok(await page.locator("form").count() > 0 || await page.getByText(/Book Tarris|Speaking|Brand Partnership/i).count() > 0, "Booking page form absent");
    const privateResponse = await visit(page, "/tarris/future");
    const finalUrl = new URL(page.url());
    console.log("HQ_UNSIGNED:", JSON.stringify({ status: privateResponse.status(), finalPath: finalUrl.pathname }));
    assert.ok(!finalUrl.pathname.startsWith("/tarris/future"), "Unsigned visitor reached private HQ");
    assert.ok(/\/portal\/login|\/tarris/.test(finalUrl.pathname), "Expected safe private-HQ redirect");
  } finally { await browser.close(); }
});
