import type { Page } from "@playwright/test";
import { AGENT } from "./fake-supabase";

/** Fills in and sends the form on the login page. */
export async function signIn(page: Page, password = AGENT.password) {
  await page.getByLabel("Email").fill(AGENT.email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}
