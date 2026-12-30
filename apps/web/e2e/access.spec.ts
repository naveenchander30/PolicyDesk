import { generateKeyPairSync } from "node:crypto";
import { type BrowserContext, expect, test } from "@playwright/test";
import { AGENT, answerRenewals, CLIENT, createToken, FIRST_PORT, POLICY, PUBLIC_KEY, SUPABASE_URL } from "./fake-supabase";
import { signIn } from "./sign-in";

const FROM_THIS_SITE = { headers: { Origin: `http://localhost:${FIRST_PORT}` } };
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (text: string) => JSON.parse(Buffer.from(text, "base64url").toString());

async function sessionCookie(context: BrowserContext) {
  const cookies = await context.cookies();
  return cookies.find(({ name }) => name.endsWith("-auth-token"))!;
}

async function readSession(context: BrowserContext) {
  return decode((await sessionCookie(context)).value.replace("base64-", ""));
}

async function changeSession(context: BrowserContext, changes: object) {
  const value = `base64-${encode({ ...(await readSession(context)), ...changes })}`;
  await context.addCookies([{ ...(await sessionCookie(context)), value }]);
}

test("signing in shows the agent's records", async ({ page }) => {
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL("/today");

  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await expect(page.getByRole("main")).toContainText(CLIENT.name);
});

test("a bookmark of the earlier dashboard opens Today", async ({ page }) => {
  await page.goto("/dashboard");
  await signIn(page);
  await expect(page).toHaveURL("/today");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/late|due/);
});

test("a wrong password shows the reason", async ({ page }) => {
  await page.goto("/login");
  await signIn(page, "wrong-password");

  await expect(page.getByText("Invalid login credentials")).toBeVisible();
  await expect(page).toHaveURL("/login");
});

test("a signed-out visitor returns to the page they asked for", async ({ page }) => {
  await page.goto("/payments?view=overdue");
  await expect(page).toHaveURL(/\/login\?/);

  await signIn(page);
  await expect(page).toHaveURL("/payments?view=overdue");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Payments");
});

test("a phone finds the server without signing in, and learns only what every page shows", async ({ page, request }) => {
  await page.goto("/phone");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("PolicyDesk on your phone");
  const answer = await request.get("/api/connect");
  expect(await answer.json()).toEqual({ app: "policydesk", version: 1, supabaseUrl: SUPABASE_URL, publicKey: PUBLIC_KEY });
});

test("anybody can read the privacy policy", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy policy" }).click();
  await expect(page).toHaveURL("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy policy");
});

test("the browser is told to protect every page, and no page breaks its own rules", async ({ page, request }) => {
  for (const path of ["/", "/login", "/privacy", "/api/connect", "/no-such-page"]) {
    const headers = (await request.get(path)).headers();
    expect(headers).toMatchObject({
      "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "same-origin",
      "strict-transport-security": "max-age=31536000"
    });
    expect(headers["x-powered-by"]).toBeUndefined();
  }

  const refused: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
  });
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL("/today");
  for (const path of ["/clients", `/clients/${CLIENT.id}`, "/policies", `/policies/${POLICY.id}`, "/payments", "/due", "/commission", "/messages", "/reminders", "/import", "/settings", "/phone", "/privacy", "/"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  expect(refused).toEqual([]);

  // Code that got into a page as text does not run.
  await page.evaluate(() => {
    const picture = document.createElement("img");
    picture.setAttribute("onerror", "window.wasRun = true");
    picture.src = "/no-such-picture.png";
    document.body.append(picture);
  });
  await expect.poll(() => refused.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => "wasRun" in window)).toBe(false);
});

test("nothing works without signing in", async ({ page }) => {
  for (const path of [
    "/today",
    "/reminders",
    "/clients",
    `/clients/${CLIENT.id}`,
    "/policies",
    `/policies/${POLICY.id}`,
    "/payments",
    "/insurance-types",
    "/insurance-types/new",
    "/messages",
    "/settings"
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(`/login?redirect=${encodeURIComponent(path)}`);
  }

  const reminders = await page.request.post("/api/reminders/send", FROM_THIS_SITE);
  expect(reminders.status()).toBe(401);
});

test("an edited session cookie does not get in", async ({ page, context }) => {
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL("/today");

  const session = await readSession(context);

  async function openWith(token: string) {
    await changeSession(context, { access_token: token });
    await page.goto("/clients");
  }

  // Taking the cookie apart and putting it together again changes nothing, so
  // what keeps the others out is the edit.
  await openWith(session.access_token);
  await expect(page).toHaveURL("/clients");

  const [header, claims, signature] = session.access_token.split(".");
  const someoneElse = { ...decode(claims), sub: AGENT.id.replace("1", "2") };
  for (const forged of [
    `${header}.${encode(someoneElse)}.${signature}`,
    `${encode({ alg: "none", typ: "JWT" })}.${encode(someoneElse)}.`,
    createToken(someoneElse, generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey)
  ]) {
    await openWith(forged);
    await expect(page).toHaveURL("/login?redirect=%2Fclients");

    const reminders = await page.request.post("/api/reminders/send", FROM_THIS_SITE);
    expect(reminders.status()).toBe(401);
  }
});

test("signing out ends access, also with the Back button", async ({ page, context }) => {
  await page.goto("/clients");
  await signIn(page);
  await expect(page.getByRole("main")).toContainText(CLIENT.name);
  await page.getByRole("link", { name: "Policies", exact: true }).click();
  await expect(page).toHaveURL("/policies");

  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await context.cookies()).toEqual([]);

  await page.goBack();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText(POLICY.policy_number)).toHaveCount(0);

  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login\?/);
});

test("a signed-in agent stays signed in while the server does not answer", async ({ page, context }) => {
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL("/today");

  await answerRenewals(false);
  try {
    // The session has to be renewed, which only the server can do. It stops
    // answering first, or a link loading in the background could still renew it.
    await changeSession(context, { expires_at: Math.floor(Date.now() / 1000) - 60 });
    const response = await page.goto("/clients");
    expect(response!.status()).toBe(503);
    await expect(page).toHaveURL("/clients");
    await expect(page.getByRole("heading")).toHaveText("Could not reach the server");
    await expect(page.getByText("You are still signed in.")).toBeVisible();
  } finally {
    await answerRenewals(true);
  }

  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByRole("main")).toContainText(CLIENT.name);
  await expect(page).toHaveURL("/clients");
});
