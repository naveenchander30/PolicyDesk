import { expect, type Page, test } from "@playwright/test";
import { addDays, dayInIndia } from "@policydesk/shared/dates";
import { dueRange } from "@policydesk/shared/due-list";
import { NEW_AGENT } from "./fake-supabase";
import { signIn } from "./sign-in";

// One story, because every step needs the one before. The last one takes everything back.
test.describe.configure({ mode: "serial", timeout: 60_000 });

const FILE = "My clients.csv";
const dayFirst = (day: string) => day.split("-").reverse().join("/");
const inDays = (days: number) => dayFirst(addDays(dayInIndia(), days));
const LINES = [
  "Book of the agency,,,,,,",
  "Party Name,Mob No,Class,Policy No,Prem,Mode,FUP",
  `Meena Kulkarni,+91-9000000001,Motor,FH-1,"12,000",Yly,${inDays(5)}`,
  `Imran Qureshi,9000000002,Health,FH-2,"8,500/-",Yly,${inDays(-4)}`,
  "Joseph Pinto,9000000003,Motor,FH-3,7000,Yly,31/02/2027",
  "TOTAL,,,,27500,,"
];

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await signIn(page, NEW_AGENT.password, NEW_AGENT.email);
  await expect(page).toHaveURL("/today");
});

test.afterAll(() => page.context().close());

const press = (name: string | RegExp) => page.getByRole("button", { name }).click();

test("a file is checked, and only its good rows are added", async () => {
  await page.getByRole("link", { name: "Import your Excel file" }).click();
  await page.locator("input[type=file]").setInputFiles({ name: FILE, mimeType: "text/csv", buffer: Buffer.from(LINES.join("\r\n")) });
  await expect(page.getByRole("heading", { name: `Check ${FILE}` })).toBeVisible();
  await expect(page.getByText(/"31\/02\/2027" is not a day in the calendar/)).toBeVisible();
  await press("Leave out all 2 rows");
  await press("Add 2 clients, 2 policies and 2 insurance types");
  await expect(page.getByText(`Added 2 clients, 2 policies and 2 insurance types from ${FILE}.`)).toBeVisible();
});

test("its policies get their payments, late ones only after a yes", async () => {
  await press("Create the coming payments");
  await expect(page.getByText(/Payments are created for 1 policy\./)).toBeVisible();
  await press("Imran Qureshi has not paid. Add it as late");
  await expect(page.getByText(/Payments are created for 2 policies\./)).toBeVisible();

  await page.getByRole("link", { name: "See Today" }).click();
  const main = page.getByRole("main");
  await expect(main).toContainText("Meena Kulkarni");
  await expect(main).toContainText("Imran Qureshi");
  await expect(main).toContainText("days left to pay late");
});

test("a payment is marked as paid and corrected", async () => {
  await page.goto("/clients?q=FH-2");
  await page.getByRole("link", { name: "Imran Qureshi" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Imran Qureshi");
  await press(/^Mark .*paid/);
  await expect(page.getByText(/^Marked ₹8,500 from Imran Qureshi as paid/)).toBeVisible();

  await page.getByRole("link", { name: "View policy" }).click();
  await page.getByRole("link", { name: /^Edit .* due/ }).click();
  await page.getByLabel("Amount received (₹)").fill("8,000");
  await press("Save changes");
  await expect(page.getByText("Payment corrected.")).toBeVisible();
  await page.getByText("Changes to payments").click();
  await expect(page.getByRole("main")).toContainText("₹8,500 → ₹8,000");
});

test("the due list names whom to ask", async () => {
  await page.goto("/due");
  // Which of the two weeks it is depends on today.
  const isThisWeek = addDays(dayInIndia(), 5) <= dueRange("week", dayInIndia()).until;
  await page.getByRole("link", { name: isThisWeek ? "This week" : "Next week" }).click();
  await expect(page.getByRole("row", { name: /Meena Kulkarni/ })).toContainText("₹12,000");
  await page.getByRole("link", { name: "By person" }).click();
  await expect(page.getByRole("button", { name: "Message Meena Kulkarni on WhatsApp" })).toBeVisible();
});

test("the whole import can be taken back, after a look at what is lost", async () => {
  await page.goto("/import");
  await press(`Undo the import of ${FILE}`);
  await expect(page.getByRole("alertdialog")).toContainText(/payments? w/);
  await press("Remove it all anyway");
  await expect(page.getByText(`Everything from ${FILE} was removed.`)).toBeVisible();
  await page.goto("/clients?q=FH-1");
  await expect(page.getByText(/fits "FH-1"/)).toBeVisible();
});
