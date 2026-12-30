import { expect, type Page, test } from "@playwright/test";
import { CLIENT, chooseGoogleAccount } from "./fake-supabase";
import { signIn } from "./sign-in";

async function signInWithGoogle(page: Page, account: string, from = "/login") {
  await chooseGoogleAccount(account);
  await page.goto(from);
  await page.getByRole("link", { name: "Continue with Google" }).click();
}

test("only Google accounts that the agent has connected get in, and both see the same clients", async ({ browser }) => {
  const newPage = async () => (await browser.newContext()).newPage();
  const [agent, first, second, stranger] = await Promise.all([newPage(), newPage(), newPage(), newPage()]);

  await chooseGoogleAccount("first@example.test");
  await agent.goto("/login");
  await signIn(agent);
  await expect(agent).toHaveURL("/today");
  await agent.goto("/settings");
  await agent.getByRole("button", { name: "Connect a Google account" }).click();
  await expect(agent.getByRole("listitem").filter({ hasText: "first@example.test" })).toBeVisible();
  await expect(agent).toHaveURL("/settings");
  // The last one cannot be removed.
  await expect(agent.getByRole("button", { name: /^Remove/ })).toHaveCount(0);

  await chooseGoogleAccount("second@example.test");
  await agent.getByRole("button", { name: "Connect another Google account" }).click();
  await expect(agent.getByRole("listitem").filter({ hasText: "second@example.test" })).toBeVisible();

  await signInWithGoogle(first, "first@example.test", `/clients/${CLIENT.id}`);
  await expect(first).toHaveURL(`/clients/${CLIENT.id}`);
  await expect(first.getByRole("heading", { level: 1 })).toContainText(CLIENT.name);
  await signInWithGoogle(second, "second@example.test");
  await expect(second).toHaveURL("/today");

  await signInWithGoogle(stranger, "stranger@example.test");
  await expect(stranger.getByRole("alert").filter({ hasText: "may not use PolicyDesk" })).toBeVisible();
  await stranger.goto("/today");
  await expect(stranger).toHaveURL(/\/login/);

  await agent.getByRole("button", { name: "Remove second@example.test" }).click();
  await expect(agent.getByText("second@example.test is removed. Other devices are signed out within an hour.")).toBeVisible();
  const later = await newPage();
  await signInWithGoogle(later, "second@example.test");
  await expect(later.getByRole("alert").filter({ hasText: "may not use PolicyDesk" })).toBeVisible();
});

test("a code from Google is worth nothing in another browser", async ({ page, request }) => {
  const answer = await request.get("/api/auth/google/callback?code=stolen", { maxRedirects: 0 });
  expect(answer.headers().location).toBe("/login?error=google");
  await page.goto("/api/auth/google/callback?error=access_denied&error_code=signup_disabled&error_description=Call+555-0100");
  await expect(page).toHaveURL("/login?error=google&error_code=signup_disabled");
  await expect(page.locator("body")).not.toContainText("555");
});
