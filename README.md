# PolicyDesk Web

Insurance agency management dashboard — manage clients, policies, payments, and send WhatsApp payment reminders.

Built with **Next.js 16** (App Router), **Supabase Auth**, plain CSS, and a Stitch-generated dark theme.

## Features

- **Auth** — Supabase email/password login. Each agent sees only their own records
- **Dashboard** — Overdue payments, pending payments, paid this month, clients and active policies, each linked to its list
- **Clients** — Add, edit, search by name, email or phone number, and see what a client owes across all policies
- **Policies** — Add and edit, linked to a client and an insurance type
- **Insurance Types** — Add and rename the categories you sell, such as Motor or Health
- **Payments** — Unpaid, overdue and paid lists. "Mark paid" records the full amount and today's date, and can be undone for a few seconds
- **WhatsApp Reminders** — The dashboard shows who would be messaged and what they would be told, then sends on your click (requires Meta WABA setup)

Amounts are in rupees, and every date is a day in India. Records cannot be deleted in the app, and there is no sign-up or password reset page: accounts are managed in Supabase.

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 App Router |
| Auth | Supabase (email/password) |
| Database | Supabase (PostgreSQL) |
| Styling | Plain CSS (dark theme via Stitch tokens) |
| Testing | Vitest + React Testing Library, PGlite for the database rules, Playwright for the browser |

## Getting Started

You need Node.js 22.12 or newer and a [Supabase](https://supabase.com) project.

### 1. Set up the database

In the Supabase dashboard, open the SQL Editor. Paste the whole content of each file into a new query and run it, in this order:

1. `supabase/check-access.sql` only reads. It shows for each table who can reach it. A new project has no tables yet, so it returns no rows.
2. `supabase/migrations/001_initial_schema.sql` creates the tables.
3. `supabase/migrations/002_agent_access_rules.sql` gives every record an owner and lets agents reach only their own.
4. `supabase/migrations/003_payment_rules.sql` refuses payments that cannot be right.
5. `supabase/check-access.sql` again. All five tables must now say `PROTECTED`.

Do not stop after `001`: on many projects its tables are open to anyone who has the public key, and that key is part of the web page.

All these files can safely be run again. `002` and `003` either finish completely or change nothing.

**If agents already use the apps:** bring out the new web and phone apps together with `003`. Older phone apps cannot mark payments as paid after it.

**If the tables already have records:** back them up first, then follow the same steps. With one user account, `002` gives it every existing record. With several accounts, or none, it stops with a message, because it cannot know whose the records are. Create the missing account if there is none. If there are several, add this line above everything else in the file, with the right email, and run it again:

```sql
set policydesk.owner_email = 'agent@example.com';
```

`003` also sets old "overdue" payments back to "pending", because overdue is now worked out from the due date, and fills in the missing amount on old payments marked as paid. It keeps older records that break its rules, but such a record has to be corrected the next time it is changed.

### 2. Create the accounts

Under Authentication > Users, add a user with an email and a password for each agent. The app has no sign-up page, but Supabase accepts sign-ups from anyone with the public key unless you turn them off: under Authentication > Sign In / Providers, switch off "Allow new users to sign up".

An account that still owns records cannot be deleted.

### 3. Run the app

```bash
# Install
npm install

# Environment
cp .env.example .env.local
# Fill in: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY

# Dev
npm run dev

# Production
npm run build
npm start
```

Then open http://localhost:3000. The two Supabase settings become part of the build, so build again after changing them.

### 4. WhatsApp reminders (optional)

Fill in `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` in `.env.local`. In WhatsApp Manager, create a message template named `payment_reminder_detail` in English (language code `en`), with two variables in its body: the client's name, and one line that lists the payments. It can be used once Meta has approved it.

A client is due a reminder when a payment on an active policy is overdue or due within the next 7 days, unless one of those payments had a reminder in the last 3 days.

## Tests

```bash
npm test
npm run typecheck
npm run lint
npm run test:e2e
```

`npm test` includes a check of the database rules: it runs the real migration files in a Postgres inside the test process, and a second agent then tries to reach the records of the first. It needs no Docker and no Supabase project.

`npm run test:e2e` builds the app and drives it in a real browser against a small stand-in for Supabase, so it also needs no project. It uses ports 3130 and 3131. Install its browser once with `npx playwright install chromium`, or use the Chrome you have with `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Its build points at the stand-in, so run `npm run build` again before you start or deploy the real app.

## Project Structure

```
src/app/             — Next.js App Router pages
  (app)/dashboard    — Dashboard page
  (app)/clients      — Client list + detail pages
  (app)/policies     — Policy list + detail pages
  (app)/payments     — Payments page
  (app)/insurance-types — Insurance types page
  (auth)/login       — Login page
  api/reminders      — WhatsApp reminder API route
src/components/      — Shared components (app-shell, toasts, amount field)
src/features/        — Feature modules with their database queries (clients, policies, payments, ...)
src/lib/             — Supabase client, reminder logic, rules for money and dates
src/proxy.ts         — Sends visitors who are not signed in to the login page
supabase/            — Migrations, access check and database tests
e2e/                 — Browser tests
docs/database-contract.md — Tables and rules shared with the phone app
```

## Dark Theme

All tokens defined in `src/app/globals.css` as CSS custom properties. Colors from the Stitch "PolicyDesk Insurance Manager" dark variant: background `#0b1326`, surface `#171f33`, primary `#adc6ff`, tertiary `#ffb786`.
