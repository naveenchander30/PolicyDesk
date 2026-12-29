import { expect, test } from "@playwright/test";
import { AGENT, signedIn, sql } from "./servers";

test("the database creates the next payments by itself", async () => {
  expect(await sql("select schedule || ' ' || command from cron.job where jobname = 'policydesk-instalments'")).toBe("0 19 * * * select public.ensure_instalments()");
  const { client } = await signedIn(AGENT);
  const type = await client.from("insurance_types").insert({ name: "Nightly" }).select("id").single();
  const person = await client.from("clients").insert({ name: "Night Client", phone: "+91 00000 00002" }).select("id").single();
  const policy = await client.from("policies").insert({
    client_id: person.data!.id, insurance_type_id: type.data!.id, policy_number: "NIGHT-1", status: "active",
    frequency: "monthly", premium_amount: 1000, due_date: new Date().toISOString().slice(0, 10), auto_instalments: true
  }).select("id").single();
  expect(policy.error).toBeNull();
  // As it was before the first payment, so that only the job can create it.
  await sql(`
    alter table public.policies disable trigger user;
    delete from public.payments where policy_id = '${policy.data!.id}';
    update public.policies set instalments_from = due_date where id = '${policy.data!.id}';
    alter table public.policies enable trigger user`);

  await sql("select cron.alter_job(jobid, schedule => '2 seconds') from cron.job where jobname = 'policydesk-instalments'");
  await expect.poll(async () => (await client.from("payments").select("id").eq("policy_id", policy.data!.id)).data!.length).toBeGreaterThan(0);
  await sql("select cron.alter_job(jobid, schedule => '0 19 * * *') from cron.job where jobname = 'policydesk-instalments'");
  expect(await sql("select count(*) from cron.job_run_details where status = 'failed'")).toBe("0");
});
