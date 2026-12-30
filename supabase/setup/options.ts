import { parseArgs } from "node:util";
import { Stop } from "./terminal.ts";

export type Wanted = { isCheck: boolean; withAccount: boolean; withSignIn: boolean; address?: string };

/**
 * What was asked for behind "npm run setup --". Without the two dashes, npm keeps the words for itself and only leaves
 * them in the environment. Some versions of it do that in Windows PowerShell with the two dashes as well.
 */
export function readOptions(words: string[], env: Record<string, string | undefined>): Wanted {
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({
      args: words, allowPositionals: true, options: { check: { type: "boolean" }, account: { type: "boolean" }, "sign-in": { type: "boolean" }, address: { type: "string" } }
    }));
  } catch (error) {
    throw new Stop(`${(error as Error).message}\nPossible are --check, --account, --sign-in and --address https://...`);
  }
  const kept = env.npm_config_address;
  // npm takes the address itself for a word of its own.
  const address = values.address ?? (kept === "true" ? positionals.shift() ?? "" : kept);
  if (positionals.length > 0) throw new Stop(`"${positionals[0]}" is not known here.\nPossible are --check, --account, --sign-in and --address https://...`);
  return {
    isCheck: values.check ?? env.npm_config_check === "true",
    withAccount: values.account ?? env.npm_config_account === "true",
    withSignIn: values["sign-in"] ?? env.npm_config_sign_in === "true",
    address
  };
}
