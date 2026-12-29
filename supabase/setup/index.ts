// npm run setup                         sets everything up, or finishes what is missing
// npm run setup -- --check              only looks, and says what is wrong
// npm run setup -- --account            adds another account
// npm run setup -- --address https://…  tells Supabase where the web app is, once it is online

import { join } from "node:path";
import { parseArgs } from "node:util";
import { setUp } from "./setup.ts";
import { connect, Refused, SUPABASE } from "./supabase.ts";
import { realTerminal, Stop } from "./terminal.ts";

/** For trying the setup against a stand-in. The token must never go to another computer, so only this one is possible. */
function addresses() {
  const { POLICYDESK_TEST_API: api, POLICYDESK_TEST_PROJECT: project } = process.env;
  if (!api || !project) return SUPABASE;
  for (const address of [api, project]) if (new URL(address).hostname !== "127.0.0.1") throw new Stop("A stand-in has to be at 127.0.0.1.");
  return { api, projectUrl: () => project };
}

try {
  let values;
  try {
    ({ values } = parseArgs({ options: { check: { type: "boolean" }, account: { type: "boolean" }, address: { type: "string" } } }));
  } catch (error) {
    throw new Stop(`${(error as Error).message}\nPossible are --check, --account and --address https://...`);
  }
  const isRight = await setUp({
    terminal: realTerminal(),
    connect: (token) => connect(token, addresses()),
    token: process.env.SUPABASE_ACCESS_TOKEN || undefined,
    folder: join(import.meta.dirname, "../.."),
    isCheck: values.check,
    withAccount: values.account,
    address: values.address
  });
  if (values.check && !isRight) process.exitCode = 1;
} catch (error) {
  process.exitCode = 1;
  if (error instanceof Refused && error.status === 403) {
    console.error(`\nThis access token is not allowed to do that. Make one with full access, or with the permissions that docs/setup.md lists.\n${error.message}`);
  } else if (error instanceof Refused) {
    console.error(`\n${error.message}\nRun the same command again: it goes on where it stopped.`);
  } else if (error instanceof Stop) {
    console.error(`\n${error.message}`.replace("\n\n", "\n"));
  } else {
    throw error;
  }
}
