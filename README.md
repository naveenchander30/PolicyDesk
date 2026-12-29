# PolicyDesk

PolicyDesk is for independent insurance agents in India. It shows who owes what, what is late, and who to remind.

It has two apps on one Supabase database: a **web app** for the desk (`apps/web`) and a **phone app** for the way (`apps/phone`).

![Today in the web app: the money that is late, and the days on which more is due](docs/images/today.png)

![Three screens of the phone app: Today, a payment that was just marked as paid, and a client](docs/images/phone.png)

## What it does

| | Web | Phone |
|---|---|---|
| **Today** | What is late and what is due in the next 30 days, with "Mark paid" beside each payment. Late payments are sorted by how many days are usually left to pay them | The same. The late payments are sorted by date |
| **Clients** | Add, edit and delete. Search by name, phone, policy or vehicle number. Families with one contact | Add and edit. Search by name, email, phone or policy number. Shows the family. Calls, or opens WhatsApp |
| **Policies** | Add, edit and renew, with insurer and vehicle number. PDF files are kept with the policy | Add, edit and renew |
| **Payments** | Entered by hand, or created from the premium and how often it is paid. Correct, delete and bring back, with a history of every change | The same |
| **Import and export** | Reads your own Excel or CSV file and shows every problem before anything is saved. An import can be taken back. Everything can be exported | – |
| **Due lists** | This or next week or month, by day or by person, to print or to send to yourself | – |
| **Commission** | What each insurer should pay by your rates, next to what came in | Only a warning in the policy form, when a change there alters what to expect |
| **WhatsApp, without setup** | Opens your own WhatsApp with a ready text | Opens the chat. For a policy that ends soon, with a ready text |
| **WhatsApp Business number** | A chat with each client, and reminders to many clients after you have seen who gets what | – |
| **Insurance types** | Add and rename | – |
| **Password** | "Forgot your password?" sends a link. Can be changed in Settings | "Forgot your password?" sends the same link, which opens the web app |

Every policy is a drawing. It has one band for each full year paid, or a dot in the middle before the first one, and an outer ring that closes when the current payment is paid.

Each agent sees only their own records. Amounts are in rupees, and every date is a day in India. The time that is left to pay late is a guide to the usual rules ([docs/grace-periods.md](docs/grace-periods.md)) and can be set for each policy. It never says that somebody is insured.

The phone app needs a connection to show or save records. There are no accounts for staff yet ([docs/staff-accounts.md](docs/staff-accounts.md)).

| A client | A chat | An import |
|---|---|---|
| ![A client with a drawing of each policy](docs/images/client.png) | ![A chat, with the open payments beside it](docs/images/chat.png) | ![An import, with the problems found in the file](docs/images/import.png) |

## Not tested for real yet

The tests cover both apps and the database rules. These parts have only run against stand-ins, so try them before you rely on them:

- **WhatsApp with Meta.** Sending, receiving and reminders were tried with a stand-in for WhatsApp, not with a real number.
- **A real phone.** The phone app was tried in a browser, and its tests run as Android and as iOS. [Try the app on an Android phone](docs/try-on-a-phone.md) lists what to look at.
- **Supabase Storage.** Received pictures and the PDF files of policies were only tested with a stand-in for the file folders.
- **Password mail.** The pages behind the link are tested, but no mail was sent.

## Setup

You need Node.js 22.13 or newer (with Node.js 24, at least 24.3) and a [Supabase](https://supabase.com) project. Install everything once, in this folder:

```bash
# Install the exact versions from package-lock.json
npm ci
```

### 1. Set up the database

Do this first: without the access rules, anyone with the public key can reach every record, and that key is part of both apps.

Run the files at a quiet time, when nobody uses the apps: each one holds the tables for a moment, and a request that comes in then can fail. In the Supabase dashboard, open the SQL Editor. Paste the whole content of each file into a new query and run it, in this order:

1. `supabase/check-access.sql` only reads. It shows for every table, view and file folder who can reach it, and which functions skip the access rules. A new project has no tables yet, so it returns hardly any rows.
2. `supabase/migrations/001_initial_schema.sql` creates the tables.
3. `supabase/migrations/002_agent_access_rules.sql` gives every record an owner and lets agents reach only their own.
4. `supabase/migrations/003_payment_rules.sql` refuses payments that cannot be right.
5. `supabase/migrations/004_messages.sql` adds connections, conversations, messages and permissions, and a private folder for received files.
6. `supabase/migrations/005_corrections.sql` keeps a history of changed and deleted payments, and lets a client be deleted with everything that belongs to them.
7. `supabase/migrations/006_import.sql` lets spreadsheets be imported completely or not at all, and taken back.
8. `supabase/migrations/007_instalments.sql` creates the payments of a policy from its premium, frequency and first due date, when an agent switches that on. If you switch on the extension `pg_cron` first (Database > Extensions), it also runs every night.
9. `supabase/migrations/008_grace_periods.sql` notes what kind of insurance a type is, for the usual time to pay late.
10. `supabase/migrations/009_search.sql` adds vehicle numbers and one search over clients and policies.
11. `supabase/migrations/010_commission.sql` adds insurers, commission rates, and the commission to expect and received.
12. `supabase/migrations/011_families.sql` puts clients together as families, and lists what is due.
13. `supabase/migrations/012_policy_files.sql` keeps PDF files with a policy, in a second private folder.
14. `supabase/check-access.sql` again. Every line must now say `PROTECTED`, and `channel_secrets` must say `SEALED`. A `CHECK` can also be about something that did not come from these files, such as a function that Supabase or an extension added. Read what it does before you leave it.

Do not stop after `001`: on many projects its tables are open to anyone who has the public key.

All these files can safely be run again, also one of them alone. From `002` on, each one either finishes completely or changes nothing.

**If agents already use the apps:** run all files up to `012` first, then bring out the new web and phone apps on the same day. Both need all of them. Older phone apps cannot mark payments as paid after `003`.

WhatsApp reminders stop with the new version, until three things are done: `POLICYDESK_SECRET_KEY` is set on the web server, each agent connects their number again in Settings, and it is recorded under **More > Payment reminders** which clients agreed to be messaged. [WhatsApp messages](docs/whatsapp.md) has the steps.

**If the tables already have records:** back them up first, then follow the same steps. With one user account, `002` gives it every existing record. With several accounts, or none, it stops with a message, because it cannot know whose the records are. Create the missing account if there is none. If there are several, add this line above everything else in the file, with the right email, and run it again:

```sql
set policydesk.owner_email = 'agent@example.com';
```

`003` also sets old "overdue" payments back to "pending", because overdue is now worked out from the due date, and fills in the missing amount on old payments marked as paid. It keeps older records that break its rules, but such a record has to be corrected the next time it is changed.

### 2. Create the accounts

Under Authentication > Users, add a user with an email and a password for each agent. The same account works in both apps. The apps have no sign-up page, but Supabase accepts sign-ups from anyone with the public key unless you turn them off: under Authentication > Sign In / Providers, switch off "Allow new users to sign up".

An account that still owns records cannot be deleted.

**Forgotten passwords:** PolicyDesk emails a link to choose a new one. In Supabase:

1. Under Authentication > URL Configuration, set the Site URL to the address of your web app and add `https://<your address>/api/auth/callback` to the Redirect URLs. Use the full address without `*`, so that a link can never lead anywhere else.
2. Under Authentication > Email Templates > Reset Password, use this link, so that it also works when the mail is opened on another device, and is not used up by a mail scanner:

   ```html
   <a href="{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>
   ```

   With Supabase's own template the link works only in the browser that asked for it.
3. Supabase's built-in mail service is only for trying things out and sends very few mails. Connect your own mail server under Authentication > SMTP before agents rely on it.

### 3. Run the web app

```bash
cp apps/web/.env.example apps/web/.env.local
# Fill in: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY

npm run dev:web
```

Then open http://localhost:3000. Add at least one insurance type here: a policy needs one, and the phone app cannot add them.

### 4. Run the phone app

```bash
cp apps/phone/.env.example apps/phone/.env.local
# Fill in: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY

npm run dev:phone
```

Then press `w` for a browser or `a` for an Android emulator. This server can only be reached from this computer. For a phone in the same network, run `npx expo start --lan` in `apps/phone` instead and open it in Expo Go, in a version that supports SDK 56. [Try the app on an Android phone](docs/try-on-a-phone.md) goes through it step by step.

After changing the two settings, start once with `--clear`; otherwise Expo reuses the old ones from its cache without saying so:

```bash
npm run dev:phone -- --clear
```

### 5. WhatsApp Business number (optional)

"Message on WhatsApp" works without any setup. The Messages screen and sending reminders in one go need a number on Meta's official WhatsApp Cloud API and `POLICYDESK_SECRET_KEY` in `apps/web/.env.local`. [docs/whatsapp.md](docs/whatsapp.md) explains how to connect one, how to try it without Meta, who may be messaged, and what is stored.

## Build

```bash
npm run build                      # both apps
npm run build -w policydesk-web    # the web app; start it with: npm start -w policydesk-web
npm run build -w policydesk-app    # the phone app as a website, in apps/phone/dist/
```

The Supabase settings become part of each build, so build again after changing them. The phone app's build script passes `--clear`, so that it never uses old settings from Expo's cache. Do the same when you call `npx expo export` yourself.

## Tests

```bash
npm test
npm run typecheck
npm run lint
npm run test:e2e
```

`npm test` runs the tests of every part:

- The web app and the shared rules, with Vitest.
- The phone app, with Jest. Its tests run twice, once as the Android app and once as the iOS app. They need no phone.
- The database. The tests run the real migration files in a Postgres inside the test process, and a second agent then tries to reach the records of the first.

None of them need Docker or a Supabase project.

`npm run test:e2e` builds the web app and drives it in a real browser against a small stand-in for Supabase, so it also needs no project. A stand-in for WhatsApp plays the clients. It uses ports 3130 to 3132, or three others from `E2E_PORT` on. Install its browser once with `npx playwright install chromium` in `apps/web`, or use the Chrome you have with `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Its build points at the stand-in, so build the web app again before you start or deploy it.

To run a command for one part only, add `-w` and its name: `policydesk-web`, `policydesk-app`, `@policydesk/shared` or `@policydesk/database`.

## Structure

```
apps/web/
  src/app/           — Next.js App Router pages, and the routes for messages, reminders, settings and WhatsApp's deliveries
  src/components/    — Shared components (app-shell, policy drawing, toasts, amount field)
  src/features/      — Feature modules with their database queries (clients, policies, payments, ...)
  src/lib/           — Supabase client, rules for messages and reminders, theme; whatsapp/ knows Meta's formats
  demo/whatsapp.ts   — Stand-in for WhatsApp, for the demo and the tests
  src/proxy.ts       — Sends visitors who are not signed in to the login page
  e2e/               — Browser tests
apps/phone/
  src/screens/       — Login screen
  src/features/      — Feature modules with their screens and database queries
  src/components/    — Shared components (auth gate, buttons, text, form fields, policy drawing)
  src/navigation/    — Bottom tabs, each with its own stack
  src/lib/           — Supabase client, animation and screen reader settings
  src/theme.ts       — Light and dark colours, and fonts
  assets/fonts/      — Fonts, with their licences
packages/shared/     — Rules for money, dates, imports, due lists and commission, the drawings and colours, and all texts they produce (`texts.ts`, ready for a translation)
supabase/            — Migrations, access check and database tests
docs/database-contract.md — Tables and rules both apps rely on
docs/plan-screens.md — What the screens of the web app show, and the functions and routes behind them
docs/grace-periods.md — The usual time to pay late, with sources
docs/staff-accounts.md — Why there are no staff accounts yet, and how to build them
docs/whatsapp.md     — Connecting a number, message rules, what is stored
docs/try-on-a-phone.md — How to try the phone app, and what to check
```

There is one `package-lock.json`, but each part has its own `node_modules`: the web app and the phone app need different versions of React, and `.npmrc` keeps npm from mixing them. Add a package to one part with, for example, `npm install <package> -w policydesk-web`.

## Design

Both apps are flat and printed: square corners, thin rules, two typefaces and no cards. Only what carries data is drawn. Everything else is a plain list, table or form.

Both follow the light or dark setting of the device. Their colours are in `packages/shared/src/tokens.ts`. In the web app, `apps/web/src/lib/theme.ts` turns them into CSS custom properties. The fonts are part of each app, in `apps/web/src/app/fonts/` and `apps/phone/assets/fonts/` with their licences, so nobody asks another company's server for them.

The drawings are worked out in `packages/shared/src/rosette.ts` (one policy) and `ribbon.ts` (money by day). They return SVG paths and a description in words for screen readers, and need no browser. The phone app draws them with `react-native-svg`. An insurance type always gets the same pattern from its name.

The icon and the picture that other apps show for a link are `icon.svg`, `apple-icon.png` and `opengraph-image.png` in `apps/web/src/app/`. Set `SITE_URL` when you build the app, so that the picture has a full address.

A phone needs one font file for each weight, so the ones in `apps/phone/assets/fonts/` were cut from the variable fonts of the web app. Hanken Grotesk has no rupee sign; the one in these files comes from Inter, which has the same licence.

For somebody who asked their phone for less movement, every drawing is finished from the start. The size of the letters follows the phone's setting.

## Licence

PolicyDesk is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0). The full text is in [`LICENSE`](LICENSE).

Copyright (C) 2026 Naveen Chander

You may use, change and share PolicyDesk, but if you pass it on, or let others use your changed version over a network, you must offer them its complete source code under this same licence.
