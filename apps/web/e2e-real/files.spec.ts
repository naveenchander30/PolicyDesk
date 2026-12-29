import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { DEMO } from "../demo/whatsapp";
import { signIn } from "../e2e/sign-in";
import { AGENT, APP_URL, asOwner, asPublic, OTHER, signedIn, sql, WHATSAPP_URL } from "./servers";

// One story against the real Storage server, because every step needs the one before.
test.describe.configure({ mode: "serial" });

const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
const NAME = "Policy of Zoë, 50% & more.pdf";

let page: Page;
let policyId: string;
let agent: Awaited<ReturnType<typeof signedIn>>;

const inFolder = async (bucket = "policy-files") =>
  (await sql(`select coalesce(string_agg(name, ' ' order by name), '') from storage.objects where bucket_id = '${bucket}'`)).split(" ").filter(Boolean);
async function choose(name: string, buffer: Buffer, mimeType = "application/pdf") {
  // Faster than any person, a test could choose a file before the page listens.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("PDF of the policy").setInputFiles({ name, buffer, mimeType });
}

async function addPolicy(client: string, number: string): Promise<{ policy: string; client: string }> {
  const { client: db } = agent;
  const must = async <T>(work: PromiseLike<{ data: T; error: unknown }>) => {
    const { data, error } = await work;
    if (error) throw error;
    return data!;
  };
  const type = await must(db.from("insurance_types").insert({ name: `Motor ${number} ${Date.now()}` }).select("id").single());
  const person = await must(db.from("clients").insert({ name: client, phone: "+91 00000 00001" }).select("id").single());
  const policy = await must(db.from("policies").insert({
    client_id: person.id, insurance_type_id: type.id, policy_number: number, status: "active", frequency: "yearly", premium_amount: 5000
  }).select("id").single());
  return { policy: policy.id, client: person.id };
}

test.beforeAll(async ({ browser }) => {
  agent = await signedIn(AGENT);
  policyId = (await addPolicy("Asha Rao", "REAL-1")).policy;
  page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await signIn(page, AGENT.password, AGENT.email);
  await expect(page).toHaveURL("/today");
  await page.goto(`/policies/${policyId}`);
});
test.afterAll(() => page.context().close());

test("the access check finds everything protected, with Storage and pg_cron there", async () => {
  const lines = (await sql(readFileSync(`${import.meta.dirname}/../../../supabase/check-access.sql`, "utf8"))).split("\n");
  expect(lines.filter((line) => /files of (messages|policies)\|PROTECTED/.test(line))).toHaveLength(2);
  expect(lines.filter((line) => !/PROTECTED|SEALED/.test(line))).toEqual([]);
});

test("a PDF is kept, opens under its own name, and is deleted from the folder too", async () => {
  await choose(NAME, PDF);
  const link = page.getByRole("link", { name: NAME });
  await expect(link).toBeVisible();
  expect(await inFolder()).toHaveLength(1);

  const arriving = page.waitForEvent("download");
  await link.click();
  const download = await arriving;
  expect(download.suggestedFilename()).toBe(NAME.replace(/[%&]/g, (mark) => (download.suggestedFilename().includes(mark) ? mark : "_")));
  expect(readFileSync(await download.path())).toEqual(PDF);

  await page.getByRole("button", { name: `Delete ${NAME}` }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(link).toHaveCount(0);
  expect(await inFolder()).toEqual([]);
});

test("the app and the folder refuse a file of another type or size", async () => {
  await choose("Not a policy.pdf", Buffer.from("just text"));
  await expect(page.getByText(/Not a policy\.pdf was not saved/)).toBeVisible();
  await choose("Large.pdf", Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]));
  await expect(page.getByText(/Large\.pdf was not saved/)).toBeVisible();

  const folder = agent.client.storage.from("policy-files");
  const text = await folder.upload(`${agent.id}/${crypto.randomUUID()}`, Buffer.from("text"), { contentType: "text/plain" });
  expect(text.error?.message).toMatch(/mime type/i);
  const large = await folder.upload(`${agent.id}/${crypto.randomUUID()}`, Buffer.alloc(10 * 1024 * 1024 + 1), { contentType: "application/pdf" });
  expect(large.error?.message).toMatch(/size/i);
  expect(await inFolder()).toEqual([]);
});

test("something that only claims to be a PDF is found out by the server and deleted", async () => {
  const id = crypto.randomUUID();
  expect((await agent.client.from("policy_files").insert({ id, policy_id: policyId, file_name: "Fake.pdf" })).error).toBeNull();
  expect((await agent.client.storage.from("policy-files").upload(`${agent.id}/${id}`, Buffer.from("no pdf"), { contentType: "application/pdf" })).error).toBeNull();
  const answer = await page.request.post(`/api/policies/files/${id}`, { headers: { Origin: APP_URL } });
  expect(answer.status()).toBe(422);
  expect(await inFolder()).toEqual([]);
});

test("another agent and a visitor reach nothing", async () => {
  await page.reload();
  await choose("Mine.pdf", PDF);
  await expect(page.getByRole("link", { name: "Mine.pdf" })).toBeVisible();
  const [path] = await inFolder();
  const other = await signedIn(OTHER);
  for (const client of [other.client, asPublic()]) {
    const folder = client.storage.from("policy-files");
    expect((await folder.download(path)).error).not.toBeNull();
    expect((await folder.createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await folder.list(agent.id)).data ?? []).toEqual([]);
    expect((await folder.upload(path, Buffer.from("%PDF-other"), { contentType: "application/pdf", upsert: true })).error).not.toBeNull();
    await folder.remove([path]);
    expect((await fetch(folder.getPublicUrl(path).data.publicUrl)).ok).toBe(false);
  }
  const mine = await agent.client.storage.from("policy-files").download(path);
  expect(Buffer.from(await mine.data!.arrayBuffer())).toEqual(PDF);
});

test("a client deleted during an upload leaves no file behind", async () => {
  const { policy, client } = await addPolicy("Leaving Client", "REAL-2");
  await page.goto(`/policies/${policy}`);
  await page.route("**/storage/v1/object/policy-files/**", async (route) => {
    expect((await agent.client.from("clients").delete().eq("id", client)).error).toBeNull();
    await route.continue();
  });
  await choose("Late.pdf", PDF);
  await expect(page.getByRole("link", { name: "See the clients" })).toBeVisible();
  await page.unroute("**/storage/v1/object/policy-files/**");
  expect(await inFolder()).toHaveLength(1);
});

test("files that nothing points at any more are cleaned up with the next deletion", async () => {
  const folder = agent.client.storage.from("policy-files");
  const stray = `${agent.id}/${crypto.randomUUID()}`;
  expect((await folder.upload(stray, PDF, { contentType: "application/pdf" })).error).toBeNull();
  const { policy, client } = await addPolicy("Another Client", "REAL-3");
  await page.goto(`/policies/${policy}`);
  await choose("Gone soon.pdf", PDF);
  await expect(page.getByRole("link", { name: "Gone soon.pdf" })).toBeVisible();
  expect(await inFolder()).toHaveLength(3);
  expect((await agent.client.from("clients").delete().eq("id", client)).error).toBeNull();

  await page.goto(`/policies/${policyId}`);
  await page.getByRole("button", { name: "Delete Mine.pdf" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByRole("link", { name: "Mine.pdf" })).toHaveCount(0);
  await expect.poll(() => inFolder()).toEqual([]);
});

test("a picture from WhatsApp is kept in the folder, and goes with its conversation", async () => {
  await page.goto("/settings");
  for (const [label, value] of [["Phone number ID", DEMO.numberId], ["WhatsApp Business account ID", DEMO.accountId], ["Access token", DEMO.accessToken], ["App secret", DEMO.appSecret]]) {
    await page.getByLabel(label).fill(value);
  }
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByLabel("PIN").fill("123456");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("It works: Demo Insurance")).toBeVisible();
  await expect(page.locator(".detail-list code")).toHaveCount(2);
  const [address, token] = await page.locator(".detail-list code").allTextContents();

  const phone = await page.context().newPage();
  await phone.goto(WHATSAPP_URL);
  await phone.getByLabel("Callback URL").fill(address);
  await phone.getByLabel("Verify token").fill(token);
  await phone.getByRole("button", { name: "Verify and save" }).click();
  await expect(phone.getByRole("status")).toHaveText("The address works.");
  await phone.getByLabel("Phone number").fill("919811111111");
  await phone.getByLabel("Attach").selectOption("image");
  await phone.getByRole("button", { name: "Send" }).click();
  await expect(phone.getByRole("status")).toHaveText("Sent.");

  await page.bringToFront();
  await page.goto("/messages");
  await page.getByRole("navigation", { name: "Conversations" }).getByRole("listitem").getByRole("link").first().click();
  const picture = page.getByRole("img", { name: /Picture from the client/ });
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => inFolder("message-files")).toHaveLength(1);
  // Now it comes from the folder.
  await page.reload();
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const [path] = await inFolder("message-files");
  expect((await (await signedIn(OTHER)).client.storage.from("message-files").download(path)).error).not.toBeNull();
  expect((await asOwner().storage.from("message-files").download(path)).error).toBeNull();

  await page.getByRole("button", { name: "Delete conversation" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL("/messages");
  expect(await inFolder("message-files")).toEqual([]);
});
