import { expect, type Page, test } from "@playwright/test";
import { CLIENT, INSURANCE_TYPE, POLICY, SUPABASE_URL } from "./fake-supabase";
import { signIn } from "./sign-in";

const MAIN_PAGES = ["/today", "/clients", "/policies", "/payments", "/messages", "/insurance-types"];
const OTHER_PAGES = [
  "/clients/new",
  `/clients/${CLIENT.id}`,
  `/clients/${CLIENT.id}/edit`,
  `/clients/${CLIENT.id}/policies/new`,
  `/policies/${POLICY.id}`,
  `/policies/${POLICY.id}/edit`,
  `/policies/${POLICY.id}/payments/new`,
  "/insurance-types/new",
  `/insurance-types/${INSURANCE_TYPE.id}/edit`,
  `/policies/${POLICY.id}/payments/d0000000-0000-4000-8000-000000000000/edit`,
  "/import",
  "/due",
  "/commission",
  "/commission/rates",
  "/reminders",
  "/settings"
];

// The widest gap allowed between the content and the edge of the space it has.
const GAP = 40;

/** Opens a page and waits for its content. An error page also has a heading, but its layout proves nothing. */
async function open(page: Page, path: string) {
  await page.goto(path);
  const heading = page.getByRole("main").getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await expect(heading, path).not.toHaveText(/could not be loaded|not found/i);
}

/** Opens a page and measures what is in it, without the menu. */
async function measure(page: Page, path: string) {
  await open(page, path);

  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll("main *")]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0);
    const edges = {
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)),
      top: Math.min(...boxes.map((box) => box.top)),
      screen: document.documentElement.clientWidth
    };
    window.scrollTo(10_000, 0);
    return { ...edges, scrollsSidewaysBy: window.scrollX };
  });
}

// Each test opens every page, which takes a while on a busy computer.
test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL("/today");
});

for (const width of [1024, 1280, 1920]) {
  test(`at ${width} px the content fills the space below the menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });

    for (const path of [...MAIN_PAGES, ...OTHER_PAGES]) {
      const { left, right, top, screen, scrollsSidewaysBy } = await measure(page, path);
      const menu = (await page.getByRole("banner").boundingBox())!;

      expect.soft(menu.height, `${path}: height of the menu`).toBeLessThanOrEqual(80);
      expect.soft(top, `${path}: top edge`).toBeGreaterThanOrEqual(menu.y + menu.height);
      expect.soft(left, `${path}: left edge`).toBeLessThanOrEqual(GAP);
      expect.soft(scrollsSidewaysBy, `${path}: scrolls sideways`).toBe(0);
      // Forms are narrower on purpose.
      if (MAIN_PAGES.includes(path)) {
        expect.soft(right, `${path}: right edge`).toBeGreaterThanOrEqual(screen - GAP);
      }
    }
  });
}

for (const width of [360, 390, 820]) {
  test(`at ${width} px the content uses the full width and no page scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });

    for (const path of [...MAIN_PAGES, ...OTHER_PAGES]) {
      const { left, right, screen, scrollsSidewaysBy } = await measure(page, path);

      // Together, the bar on top and the tabs at the bottom of a phone leave most of the screen to the content.
      const bar = (await page.getByRole("banner").boundingBox())!;
      const links = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;

      expect.soft(bar.height + (width < 760 ? links.height : 0), `${path}: height of the menu`).toBeLessThanOrEqual(125);
      expect.soft(left, `${path}: left edge`).toBeLessThanOrEqual(GAP);
      expect.soft(scrollsSidewaysBy, `${path}: scrolls sideways`).toBe(0);
      if (MAIN_PAGES.includes(path)) {
        expect.soft(right, `${path}: right edge`).toBeGreaterThanOrEqual(screen - GAP);
      }
    }
  });
}

test("on a phone the menu is at the bottom, and the end of a page can be scrolled above it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/today");

  const menu = page.getByRole("navigation", { name: "Main navigation" });
  const box = (await menu.boundingBox())!;
  expect(box.y + box.height).toBe(844);

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const end = await page.evaluate(() => {
    const texts = [...document.querySelectorAll("main p, main button, main li")];
    return Math.max(...texts.map((element) => element.getBoundingClientRect()).filter((b) => b.height > 0).map((b) => b.bottom));
  });
  expect(end).toBeLessThanOrEqual(box.y);
});

for (const width of [360, 390, 820]) {
  test(`at ${width} px all five figures are on the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, "/today");

    const figures = page.getByRole("navigation", { name: "Figures" }).getByRole("link");
    await expect(figures).toHaveCount(5);
    for (const figure of await figures.all()) {
      const box = (await figure.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });
}

test("no page asks another server for its fonts", async ({ page }) => {
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    if (!["localhost", new URL(SUPABASE_URL).hostname].includes(new URL(request.url()).hostname)) elsewhere.push(request.url());
  });
  await open(page, "/today");

  expect(elsewhere).toEqual([]);
  const loaded = await page.evaluate(async () => [...(await document.fonts.ready)].filter((font) => font.status === "loaded").length);
  expect(loaded).toBeGreaterThanOrEqual(4);
});
