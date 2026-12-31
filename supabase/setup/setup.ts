import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { backUp, checkAccess, count, inWords, look, quote, type Sql, type State, total } from "./database.ts";
import { asOne, type Migration, OWN_TABLES, readSql } from "./migrations.ts";
import { RECOVERY_LINK, RECOVERY_MAIL } from "./recovery-mail.ts";
import { compare, save, valueOf } from "./settings-files.ts";
import { dashboard, type Project, Refused, type Row, type Supabase, TOKEN_PAGE } from "./supabase.ts";
import { askYes, choose, Stop, type Terminal } from "./terminal.ts";
import { chooseWays, GOOGLE_RETURNS, inUse } from "./ways-to-sign-in.ts";

const NEW_PROJECT_NAME = "PolicyDesk";
const REGION = { code: "ap-south-1", name: "Mumbai" };
const LOCAL_ADDRESS = "http://localhost:3000";
const RECOVERY_SUBJECT = "Choose a new password for PolicyDesk";
const SHORTEST_PASSWORD = 10;
const USUAL_TYPES = [["Motor", "motor"], ["Two-wheeler", "motor"], ["Health", "health"], ["Life", "life"]];

export type Options = {
  terminal: Terminal;
  /** Asked for once, and connects to Supabase with it. */
  connect: (token: string) => Supabase;
  token?: string;
  /** The folder of PolicyDesk. */
  folder: string;
  /** Only looks. */
  isCheck?: boolean;
  /** Adds an account although there is one. */
  withAccount?: boolean;
  /** Asks how people may sign in: with Google, a password or both. */
  withSignIn?: boolean;
  /** The https address of the web app, once it is online. */
  address?: string;
  pause?: (ms: number) => Promise<unknown>;
};

const wait = (ms: number) => new Promise((resume) => setTimeout(resume, ms));

/** What is left for the person to do, in one sentence each. */
type ToDo = string[];

/** Finishes what is missing in a project and says what is already right. Safe to run at any time. Returns whether all is well. */
export async function setUp({ terminal, connect, folder, pause = wait, ...options }: Options): Promise<boolean> {
  const { say } = terminal;
  const isCheck = options.isCheck ?? false;
  const toDo: ToDo = [];

  say(isCheck ? "PolicyDesk check. Nothing is changed." : "PolicyDesk setup. It finishes what is missing and deletes nothing. You can run it again at any time.");
  const webFile = join(folder, "apps/web/.env.local");
  // Once it is known, it stays, so that Google also leads there when somebody leaves it out.
  const known = valueOf(compare(webFile, {}).text, "SITE_URL");
  const address = options.address !== undefined ? webAddress(options.address) : known?.startsWith("https://") ? webAddress(known) : null;
  const { supabase, projects } = await signIn(terminal, connect, options.token);
  const project = await chooseProject(terminal, supabase, projects, compare(webFile, {}).text, isCheck, pause);
  say(`\nProject: ${project.name} (${project.ref})`);

  const sql: Sql = (query) => supabase.sql(project.ref, query);
  const keys = await supabase.keys(project.ref);
  let state = await look(sql);
  await refuseForeign(terminal, state, isCheck);

  // Sign-up is closed before the tables are there, so that nobody else can ever be the first account.
  say("\n1  Accounts");
  if (options.withSignIn && !isCheck) await chooseWays(terminal, supabase, project.ref, sql);
  await setSignIn(terminal, supabase, project.ref, address, isCheck, toDo);
  if (await addAccount(terminal, supabase, project.ref, keys.secretKey, state, isCheck, options.withAccount ?? false, toDo)) state = await look(sql);

  say("\n2  Database");
  const isReady = await updateDatabase(terminal, sql, project.ref, state, folder, isCheck, toDo);
  if (isReady) await addUsualTypes(terminal, sql, state.accounts, isCheck);

  say("\n3  Settings of the apps on this computer");
  const url = supabase.projectUrl(project.ref);
  await writeSettings(terminal, folder, url, keys.publicKey, address, isCheck, toDo);
  if (address) await checkAddress(say, address, url, toDo);

  say("");
  if (toDo.length === 0) {
    say(isCheck ? "Everything is right." : "Done. PolicyDesk is ready.");
  } else {
    say(isCheck ? "This is not right yet:" : "Done, except for this:");
    toDo.forEach((one) => say(`  - ${one}`));
  }
  if (!isCheck) {
    say(`\nThe access token is not saved anywhere. You can delete it now: ${TOKEN_PAGE}`);
    if (!address) say("Next: npm start opens PolicyDesk on this computer. To use it on your phone as well, put it online: docs/online.md");
  }
  return toDo.length === 0;
}

function webAddress(text: string): string {
  const typed = URL.canParse(text) ? new URL(text) : null;
  if (!typed || (typed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(typed.hostname))) {
    throw new Stop(`"${text}" is not the address of a web app. It looks like https://policydesk.example`);
  }
  return typed.origin;
}

async function signIn({ say, askHidden }: Terminal, connect: Options["connect"], given?: string) {
  if (!given) {
    say(`
Supabase keeps the database and the accounts. If you have none, make a free account first: https://supabase.com
Then make an access token, which lets this setup work in your account:

  ${TOKEN_PAGE}

Choose "Generate new token", any name, full access and the shortest time. It is used only now and not saved.`);
  }
  for (let attempt = 1; ; attempt++) {
    const token = given ?? (await askHidden("\nPaste the access token (it stays invisible): "));
    if (!given && !/^sbp_\w{20,}$/.test(token)) {
      if (attempt === 5) throw new Stop("Stopped. Run the same command again when you have the token.");
      say(token.startsWith("sb_") || token.startsWith("eyJ")
        ? "That is a key of a project. The access token is on the page above and begins with sbp_."
        : "That is not an access token. It begins with sbp_ and has more than 40 characters.");
      continue;
    }
    const supabase = connect(token);
    try {
      return { supabase, projects: await supabase.projects() };
    } catch (error) {
      if (!(error instanceof Refused) || error.status !== 401 || given || attempt === 5) throw error;
      say(error.message);
    }
  }
}

async function chooseProject(
  terminal: Terminal, supabase: Supabase, projects: Project[], settings: string, isCheck: boolean, pause: (ms: number) => Promise<unknown>
): Promise<Project> {
  const { say } = terminal;
  const usedUrl = valueOf(settings, "NEXT_PUBLIC_SUPABASE_URL");
  const used = projects.find(({ ref }) => supabase.projectUrl(ref) === usedUrl);
  if (usedUrl && !used) say(`apps/web/.env.local names ${usedUrl}, and this token does not reach that project. Choose another one, or stop with Ctrl+C.`);

  const named = projects.filter(({ name }) => name === NEW_PROJECT_NAME);
  let project = used ?? (!usedUrl && named.length === 1 ? named[0] : null);
  if (!project) {
    if (isCheck && projects.length === 0) throw new Stop("There is no Supabase project yet. Run: npm run setup");
    if (projects.length > 0) {
      const options: { label: string; value: Project | null }[] = projects.map((one) => ({ label: `${one.name} (${one.region})`, value: one }));
      const makeNew = { label: "Make a new one", value: null };
      // One that has the name is most likely the one. Otherwise nobody should press Enter into another project.
      options.sort((a, b) => Number(b.label.startsWith(NEW_PROJECT_NAME)) - Number(a.label.startsWith(NEW_PROJECT_NAME)));
      if (!isCheck) options.splice(named.length, 0, makeNew);
      project = await choose(terminal, "\nWhich Supabase project is for PolicyDesk?", options);
    }
    project ??= await makeProject(terminal, supabase);
  }

  const paused = ["INACTIVE", "PAUSING", "PAUSE_FAILED"];
  if (paused.includes(project.status)) {
    throw new Stop(`Supabase has paused the project ${project.name}, because nobody used it. Press "Restore" here, wait until it is there, then run this again: https://supabase.com/dashboard/project/${project.ref}`);
  }
  for (let tries = 0; !project.status.startsWith("ACTIVE"); tries++) {
    if (tries === 0) say("Supabase is preparing the project. This takes a minute or two.");
    if (tries === 60) throw new Stop("The project is still not ready. Wait a few minutes, then run this again.");
    await pause(5000);
    project = (await supabase.projects()).find(({ ref }) => ref === project!.ref) ?? project;
  }
  return project;
}

async function makeProject(terminal: Terminal, supabase: Supabase): Promise<Project> {
  const { say } = terminal;
  const organizations = await supabase.organizations();
  if (organizations.length === 0) throw new Stop("Your Supabase account has no organisation yet. Open https://supabase.com/dashboard/new once, then run this again.");
  const organization = organizations.length === 1
    ? organizations[0]
    : await choose(terminal, "\nIn which organisation?", organizations.map((value) => ({ label: value.name, value })));
  const { plan } = await supabase.organization(organization.slug);
  const isFree = plan === "free";
  say(isFree
    ? `\nA new project "${NEW_PROJECT_NAME}" in ${REGION.name}, in your free organisation "${organization.name}". It costs nothing. Supabase pauses a free project after a week without use, and allows two of them.`
    : `\nA new project "${NEW_PROJECT_NAME}" in ${REGION.name}, in the organisation "${organization.name}". That is a paid plan, and Supabase charges for every project in it: https://supabase.com/pricing`);
  if (!(await askYes(terminal, "Make it?", isFree))) throw new Stop("Nothing was made.");
  try {
    // Nobody needs this password: PolicyDesk does not use it, and the dashboard can set another one.
    return await supabase.createProject({ name: NEW_PROJECT_NAME, organization_slug: organization.slug, region: REGION.code, db_pass: randomBytes(24).toString("base64url") });
  } catch (error) {
    if (error instanceof Refused && error.status === 0) throw new Stop("No answer came. The project may be there all the same: run this again, and choose it if it is in the list.");
    throw error;
  }
}

/** Another app's project must not get PolicyDesk's tables without a clear yes. */
async function refuseForeign(terminal: Terminal, { counts, others }: State, isCheck: boolean) {
  if (counts || others.length === 0) return;
  terminal.say(`This project has tables of something else: ${others.slice(0, 8).join(", ")}${others.length > 8 ? " and more" : ""}.`);
  if (others.some((table) => OWN_TABLES.has(table))) {
    throw new Stop("Some have the names that PolicyDesk uses, so it cannot be in the same project. Choose another one, or make a new one.");
  }
  if (isCheck || !(await askYes(terminal, "Put PolicyDesk beside them?", false))) throw new Stop("Nothing was changed. Run this again and choose another project, or make a new one.");
}

async function setSignIn(terminal: Terminal, supabase: Supabase, ref: string, address: string | null, isCheck: boolean, toDo: ToDo) {
  const { say } = terminal;
  const now = await supabase.signInSettings(ref);
  const allowed = String(now.uri_allow_list ?? "").split(",").map((one) => one.trim()).filter(Boolean);
  const site = address ?? LOCAL_ADDRESS;
  const needed = [`${site}/api/auth/callback`, ...(now.external_google_enabled === true ? GOOGLE_RETURNS.map((path) => site + path) : [])];
  const missing = needed.filter((one) => !allowed.includes(one));
  const siteUrl = address ?? (String(now.site_url ?? "") || LOCAL_ADDRESS);
  const wanted: Row = {
    disable_signup: true,
    // The sign-in page is on the internet, where programs try short passwords all day.
    password_min_length: Math.max(Number(now.password_min_length) || 0, SHORTEST_PASSWORD),
    site_url: siteUrl,
    ...(missing.length > 0 && { uri_allow_list: [...allowed, ...missing].join(",") })
  };
  const changes = Object.fromEntries(Object.entries(wanted).filter(([key, value]) => now[key] !== value));
  const isOpen = now.disable_signup !== true;

  if (isCheck) {
    if (isOpen) toDo.push(`Anybody can make an account in this project. Run npm run setup, or switch it off here: ${dashboard(ref, "auth/providers")}`);
    else say("   Only you can add accounts.");
    if (missing.length > 0 && address) toDo.push(`Signing in through a link or Google does not lead to ${address} yet. Run: npm run setup -- --address ${address}`);
  } else {
    if (Object.keys(changes).length > 0) await supabase.changeSignInSettings(ref, changes);
    say(isOpen ? "   Closed sign-up: only you can add accounts." : "   Only you can add accounts.");
  }

  say(`   People sign in with ${inUse(now)}.`);
  if (now.external_email_enabled === false) return; // No password, so nobody forgets one.

  const text = String(now.mailer_templates_recovery_content ?? "");
  // Somebody may have translated it. What counts is where the link leads.
  let hasOwnText = text.includes(RECOVERY_LINK);
  if (!hasOwnText && !isCheck && (isUsualText(text) || (await askForText(terminal, text)))) {
    try {
      await supabase.changeSignInSettings(ref, { mailer_subjects_recovery: RECOVERY_SUBJECT, mailer_templates_recovery_content: RECOVERY_MAIL });
      hasOwnText = true;
      say("   The mail for a forgotten password now has PolicyDesk's text.");
    } catch (error) {
      // Free projects may change it only with a mail server of their own.
      if (!(error instanceof Refused) || error.status === 0 || error.status >= 500) throw error;
    }
  }
  if (now.smtp_host) {
    say("   Forgotten password: a link is sent by your mail server.");
  } else {
    // Supabase sends mails by itself only to people of the same Supabase organisation, two in an hour.
    say(`   Forgotten password: Supabase sends the link, but only to people of your Supabase organisation. For others, add a mail server: ${dashboard(ref, "auth/smtp")}`);
  }
  if (!hasOwnText) say("   The link works only in the browser that asked for it.");
}

/** Supabase's own text, which nobody has written for this project. */
function isUsualText(text: string): boolean {
  const words = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return /^(Reset Password( Follow this link to reset the password for your user: Reset Password)?)?$/i.test(words);
}

/** Another app in the same project may need its own text. */
async function askForText(terminal: Terminal, text: string): Promise<boolean> {
  terminal.say(`   The mail for a forgotten password has a text that is not from PolicyDesk:\n\n${text}\n`);
  return askYes(terminal, "   Replace it with PolicyDesk's text? Without it, the link works only in the browser that asked for it.", false);
}

/** Returns whether there is a new account. */
async function addAccount(
  terminal: Terminal, supabase: Supabase, ref: string, secretKey: string | null, { accounts }: State, isCheck: boolean, isWanted: boolean, toDo: ToDo
): Promise<boolean> {
  const { say, ask, askHidden } = terminal;
  if (accounts.length > 0) {
    say(`   ${accounts.length === 1 ? "Account" : `${accounts.length} accounts`}: ${accounts.slice(0, 10).join(", ")}${accounts.length > 10 ? " and more" : ""}`);
    if (!isWanted) return false;
  }
  const page = dashboard(ref, "auth/users");
  if (isCheck) {
    toDo.push(`There is no account to sign in with. Run npm run setup, or add one here: ${page}`);
    return false;
  }
  if (!secretKey) {
    toDo.push(`Add your account here with "Add user": ${page}`);
    return false;
  }
  say(`   ${accounts.length === 0 ? "Your account" : "Another account"} for PolicyDesk. The same one works on the computer and on the phone.`);
  for (;;) {
    const email = await ask("   Email: ");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      say("   That is not an email address.");
      continue;
    }
    const password = await askHidden(`   Password, at least ${SHORTEST_PASSWORD} characters (it stays invisible): `);
    if (password.length < SHORTEST_PASSWORD || Buffer.byteLength(password) > 72) {
      say(`   Use ${SHORTEST_PASSWORD} to 72 characters.`);
      continue;
    }
    if ((await askHidden("   The same password again: ")) !== password) {
      say("   The two are not the same.");
      continue;
    }
    try {
      await supabase.createAccount(ref, secretKey, email, password);
      say(`   Added ${email}.`);
      return true;
    } catch (error) {
      if (!(error instanceof Refused) || error.status === 0 || error.status >= 500) throw error;
      say(`   Supabase refused: ${error.message}`);
    }
  }
}

/** Returns whether the database is complete and safe. */
async function updateDatabase(terminal: Terminal, sql: Sql, ref: string, before: State, folder: string, isCheck: boolean, toDo: ToDo): Promise<boolean> {
  const { say } = terminal;
  const { missing, counts } = before;
  if (counts && total(counts) > 0) say(`   ${inWords(counts)}.`);

  if (missing.length === 0) {
    say("   The tables are complete.");
  } else if (isCheck) {
    toDo.push(counts ? `The database is older than this PolicyDesk: ${missing.length} updates are missing. Run: npm run setup` : "The database has no PolicyDesk tables yet. Run: npm run setup");
    if (!counts) return false;
  } else {
    let owner: string | null = null;
    if (total(counts) > 0) {
      say(`   There are records already. ${missing.length === 1 ? "One update is" : `${missing.length} updates are`} missing. They keep every record. Do this when nobody is using PolicyDesk.`);
      const hasNoOwners = missing.some(({ number }) => number === "002");
      if (hasNoOwners) owner = await chooseOwner(terminal, before.accounts);
      if (await askYes(terminal, "   Save a copy of all records to a file first?", true)) await saveCopy(say, sql, folder, hasNoOwners ? await idOf(sql, owner) : null);
      if (!(await askYes(terminal, "   Update the database now?", true))) throw new Stop("The database was not changed.");
    }
    await run(say, sql, missing, owner);
    const after = await count(sql);
    say(`   The tables are complete.${total(after) > 0 ? ` ${inWords(after)}.` : ""}`);
    const lost = Object.entries(counts ?? {}).filter(([table, number]) => after[table] < number);
    if (lost.length > 0) {
      throw new Stop(`There are fewer ${lost.map(([table]) => table.replace("_", " ")).join(" and ")} than before. Somebody may have deleted them in the same moment. Compare with your copy before you go on.`);
    }
  }

  if (!isCheck) await switchOnNightly(say, sql, missing);
  const { isSafe, problems, checked } = await checkAccess(sql);
  if (isSafe) {
    say(`   Access: all ${checked} tables, functions and folders are protected. Every agent sees only their own records.`);
    return !isCheck || missing.length === 0;
  }
  say("   Access: not everything is protected.");
  problems.forEach(({ object, verdict }) => toDo.push(`${object}: ${verdict.replace(/^[A-Z]+: /, "")}`));
  toDo.push(`To put the access rules right, paste all of supabase/policydesk.sql here and press Run. It keeps every record: ${dashboard(ref, "sql/new")}`);
  return false;
}

async function chooseOwner(terminal: Terminal, accounts: string[]): Promise<string | null> {
  if (accounts.length === 0) throw new Stop("Nobody could own the records. Add an account first, then run this again.");
  if (accounts.length === 1) {
    terminal.say(`   All of them will belong to ${accounts[0]}.`);
    return null;
  }
  return choose(terminal, "   From now on every record belongs to one account. Whose are these?", accounts.map((value) => ({ label: value, value })));
}

/** The account with this email, or the only one there is. */
async function idOf(sql: Sql, email: string | null): Promise<string> {
  const [{ id }] = await sql<{ id: string }>(`select id from auth.users ${email ? `where email = ${quote(email)}` : ""} order by created_at limit 1`);
  return id;
}

async function saveCopy(say: Terminal["say"], sql: Sql, folder: string, futureOwner: string | null) {
  const text = await backUp(sql, futureOwner);
  const path = join(folder, `policydesk-backup-${new Date().toISOString().slice(0, 19).replace(/\D/g, "-")}.sql`);
  try {
    writeFileSync(path, text, { mode: 0o600, flag: "wx" });
  } catch (error) {
    throw new Stop(`The copy could not be saved, so the database was not changed. Run this again.\n${(error as Error).message}`);
  }
  say(`   Saved ${relative(folder, path)}. It holds your clients' data, so keep it safe.`);
}

/** Each file runs as a whole or not at all, so a failure leaves the database as the last finished one made it. */
async function run(say: Terminal["say"], sql: Sql, missing: Migration[], owner: string | null) {
  for (const { number, title, sql: text } of missing) {
    const setting = owner && number === "002" ? `set policydesk.owner_email = ${quote(owner)};\n` : "";
    try {
      await sql(setting + asOne(text));
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      if (error.status !== 0) {
        throw new Stop(`Update ${number} (${title}) was refused, and nothing of it was saved. Everything before it is. The database says:\n   ${error.message}`);
      }
      // The answer can be lost after the work was done. The database knows.
      const isDone = await look(sql).then((state) => !state.missing.some((one) => one.number === number), () => null);
      if (isDone === null) throw new Stop(`The connection was lost during update ${number}. It was saved completely or not at all. Run this again when you are online: it goes on from there.`);
      if (!isDone) throw new Stop(`The connection was lost during update ${number}, and nothing of it was saved. Run this again: it goes on from there.`);
    }
    say(`   ${number}  ${title}`);
  }
  // The data API reads the tables only now and then.
  await sql("notify pgrst, 'reload schema'");
}

/** New instalments then appear at night, also when nobody opens PolicyDesk. Without it the apps create them. */
async function switchOnNightly(say: Terminal["say"], sql: Sql, justRun: Migration[]) {
  try {
    const [{ installed }] = await sql<{ installed: boolean }>("select exists (select 1 from pg_extension where extname = 'pg_cron') as installed");
    if (!installed) await sql("create extension if not exists pg_cron");
    const [{ planned }] = await sql<{ planned: boolean }>("select exists (select 1 from cron.job where jobname = 'policydesk-instalments') as planned");
    if (!planned) await sql(asOne(readSql("migrations/007_instalments.sql")));
    if (!planned || justRun.length > 0) say("   The next payments of each policy are created every night.");
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    say("   The next payments of each policy are created when PolicyDesk is opened. (The extension pg_cron could not be switched on.)");
  }
}

async function addUsualTypes(terminal: Terminal, sql: Sql, accounts: string[], isCheck: boolean) {
  // With several accounts it is not for the setup to say who sells what.
  if (isCheck || accounts.length !== 1) return;
  const [{ found }] = await sql<{ found: number }>("select count(*)::int as found from public.insurance_types");
  if (found > 0) return;
  if (!(await askYes(terminal, `   Add the usual insurance types: ${USUAL_TYPES.map(([name]) => name).join(", ")}?`, true))) return;
  await sql(`insert into public.insurance_types (name, category, owner_id)
    select t.name, t.category, u.id from (values ${USUAL_TYPES.map((row) => `(${row.map(quote).join(", ")})`).join(", ")}) as t (name, category), auth.users u
    where not exists (select 1 from public.insurance_types)`);
  terminal.say("   Added them. You can rename them and add more under More > Insurance types.");
}

async function writeSettings(terminal: Terminal, folder: string, url: string, publicKey: string, address: string | null, isCheck: boolean, toDo: ToDo) {
  const { say } = terminal;
  const web = compare(join(folder, "apps/web/.env.local"), {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey,
    ...(address?.startsWith("https:") && { SITE_URL: address })
  });
  // Encrypts the access to a WhatsApp number. Another one would make every saved access useless.
  if (!valueOf(web.text, "POLICYDESK_SECRET_KEY")) web.changes.push({ key: "POLICYDESK_SECRET_KEY", from: null, to: randomBytes(32).toString("base64") });
  const phone = compare(join(folder, "apps/phone/.env.local"), { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_ANON_KEY: publicKey });

  for (const file of [web, phone]) {
    const name = relative(folder, file.path).replaceAll("\\", "/");
    if (file.changes.length === 0) {
      say(`   ${name} is right.`);
      continue;
    }
    const replaced = file.changes.filter(({ from }) => from !== null);
    if (isCheck) {
      toDo.push(`${name} ${file.text === "" ? "is missing" : `has other values for ${file.changes.map(({ key }) => key).join(", ")}`}. Run: npm run setup`);
      continue;
    }
    if (replaced.length > 0) {
      say(`   ${name} has other values:`);
      replaced.forEach(({ key, from, to }) => say(`     ${key}\n       now  ${from}\n       new  ${to}`));
      if (!(await askYes(terminal, "   Use the new ones?", true))) {
        toDo.push(`${name} still has its earlier values, so the app on this computer uses those.`);
        continue;
      }
    }
    save(file);
    say(`   Saved ${name}.`);
  }
}

/** Asks the web app itself which database it uses. */
async function checkAddress(say: Terminal["say"], address: string, url: string, toDo: ToDo) {
  try {
    const answer = await fetch(`${address}/api/connect`, { signal: AbortSignal.timeout(20_000) });
    const { app, supabaseUrl } = (await answer.json()) as Record<string, unknown>;
    if (app !== "policydesk") throw new Error();
    if (supabaseUrl !== url) toDo.push(`${address} uses another database: ${supabaseUrl}. Correct its settings and publish it again: docs/online.md`);
    else say(`   ${address} is online and uses this database.`);
  } catch {
    toDo.push(`${address} does not answer as PolicyDesk. Open it in a browser and compare with docs/online.md`);
  }
}
