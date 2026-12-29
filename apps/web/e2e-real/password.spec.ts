import { type Browser, expect, type Page, test } from "@playwright/test";
import { APP_URL, asOwner, HAS_OWN_TEXT, MAIL_URL } from "./servers";

const NEW_PASSWORD = "a-new-password-of-mine";

async function askForLink(browser: Browser, email: string): Promise<Page> {
  const { error } = await asOwner().auth.admin.createUser({ email, password: "the-forgotten-one", email_confirm: true });
  expect(error).toBeNull();
  const page = await (await browser.newContext()).newPage();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /link/i }).click();
  await expect(page.getByText(/If there is an account/)).toBeVisible();
  return page;
}

async function linkFor(email: string): Promise<string> {
  let link = "";
  await expect.poll(async () => {
    const { messages } = await (await fetch(`${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages.length === 0) return "";
    const { HTML } = await (await fetch(`${MAIL_URL}/api/v1/message/${messages[0].ID}`)).json();
    link = /href="([^"]+)"/.exec(HTML)?.[1].replaceAll("&amp;", "&") ?? "";
    return link;
  }).not.toBe("");
  return link;
}

async function choosePassword(page: Page) {
  const fields = page.locator("input[type=password]");
  for (let i = 0; i < (await fields.count()); i++) await fields.nth(i).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: /password/i }).last().click();
}

test("the emailed link works in another browser, once, and also after a scanner has opened it", async ({ browser }) => {
  test.skip(!HAS_OWN_TEXT, "This is about PolicyDesk's own mail.");
  const email = "forgetful@example.test";
  await askForLink(browser, email);
  const link = await linkFor(email);
  expect(link.startsWith(`${APP_URL}/api/auth/callback?token_hash=`)).toBe(true);
  // A mail scanner looks at every link first.
  await fetch(link, { redirect: "manual" });

  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(link);
  await expect(elsewhere).toHaveURL("/reset-password");
  await choosePassword(elsewhere);
  await expect(elsewhere.getByText(`The password for ${email} is changed.`)).toBeVisible();

  const later = await (await browser.newContext()).newPage();
  await later.goto(link);
  await choosePassword(later);
  await expect(later.getByText(/This link no longer works/)).toBeVisible();

  await later.goto("/login");
  await later.getByLabel("Email").fill(email);
  await later.getByLabel("Password").fill("the-forgotten-one");
  await later.getByRole("button", { name: "Log in" }).click();
  await expect(later.getByText(/password.*(wrong|incorrect|not right)|Invalid login/i)).toBeVisible();
  await later.getByLabel("Password").fill(NEW_PASSWORD);
  await later.getByRole("button", { name: "Log in" }).click();
  await expect(later).toHaveURL("/today");
});

test("the link of Supabase's own mail works in the browser that asked for it, and says so in another", async ({ browser }) => {
  test.skip(HAS_OWN_TEXT, "Only with REAL_MAIL=supabase.");
  const email = "forgetful-too@example.test";
  const page = await askForLink(browser, email);
  const link = await linkFor(email);
  expect(link).toContain("/auth/v1/verify?");
  await page.goto(link);
  await expect(page).toHaveURL("/reset-password");
  await choosePassword(page);
  await expect(page.getByText(`The password for ${email} is changed.`)).toBeVisible();

  const second = "forgetful-again@example.test";
  await askForLink(browser, second);
  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(await linkFor(second));
  await expect(elsewhere).toHaveURL("/forgot-password?problem=link");
});
