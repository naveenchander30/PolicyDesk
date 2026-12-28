import { expect, type Page, test } from "@playwright/test";
import { CLIENT, INSURANCE_TYPE, POLICY } from "./fake-supabase";
import { signIn } from "./sign-in";

const MAIN_PAGES = ["/dashboard", "/clients", "/policies", "/payments", "/messages", "/insurance-types"];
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
  "/settings"
];

// The widest gap allowed between the content and the edge of the space it has.
const GAP = 40;

/** Opens a page and measures what is in it, without the menu. */
async function measure(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();

  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll("main *")]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0);
    const edges = {
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)),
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
  await expect(page).toHaveURL("/dashboard");
});

for (const width of [1024, 1280, 1920]) {
  test(`at ${width} px the content fills the space right of the sidebar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });

    for (const path of [...MAIN_PAGES, ...OTHER_PAGES]) {
      const { left, right, screen, scrollsSidewaysBy } = await measure(page, path);
      const sidebar = (await page.getByRole("complementary").boundingBox())!;

      expect.soft(left, `${path}: left edge`).toBeGreaterThanOrEqual(sidebar.x + sidebar.width);
      expect.soft(left, `${path}: left edge`).toBeLessThanOrEqual(sidebar.x + sidebar.width + GAP);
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

      // The menu is a low bar on top here, which leaves the screen to the content.
      const menu = (await page.getByRole("complementary").boundingBox())!;

      expect.soft(menu.height, `${path}: height of the menu`).toBeLessThanOrEqual(110);
      expect.soft(left, `${path}: left edge`).toBeLessThanOrEqual(GAP);
      expect.soft(scrollsSidewaysBy, `${path}: scrolls sideways`).toBe(0);
      if (MAIN_PAGES.includes(path)) {
        expect.soft(right, `${path}: right edge`).toBeGreaterThanOrEqual(screen - GAP);
      }
    }
  });
}
