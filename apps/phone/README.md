# PolicyDesk App

Mobile companion to PolicyDesk Web — manage clients, policies, and payments on the go.

Built with **Expo 56**, **React Native Paper** (Material Design 3), and **Supabase Auth**.

## Features

- **Auth** — Supabase email/password login. The app stays signed in after it is closed, and each agent sees only their own records. Signing out affects this phone only and works without a connection
- **Dashboard** — Overdue payments, pending payments, paid this month, clients and active policies, each linked to its list
- **Clients** — Add, edit, search by name or email, and see a client's policies and what they owe
- **Policies** — Add and edit, linked to a client and an insurance type, with a status filter
- **Payments** — Unpaid, overdue and paid lists. "Mark paid" records the full amount and today's date, and can be undone for a few seconds

Amounts are in rupees, and every date is a day in India.

Some things are not in the phone app: insurance types and WhatsApp reminders are in the web app, records cannot be deleted, and there is no sign-up or password reset page. The app cannot show or save records without a connection. In a browser it does not use the address bar: Back leaves the app, and a reload opens the dashboard again.

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | Expo 56 (React Native) |
| Auth | Supabase (email/password) |
| Database | Supabase (PostgreSQL) |
| UI Kit | React Native Paper (MD3) |
| Navigation | React Navigation (bottom tabs + native stacks) |
| Testing | Jest + React Native Testing Library |

## Getting Started

You need Node.js 22.13 or newer (with Node.js 24, at least 24.3).

### 1. Set up the database

The phone app and the web app share one Supabase project. The database files and the steps for running them are in the web repo, PolicyDesk-web: see "Set up the database" and "Create the accounts" in its README. Do that first: without the access rules, anyone with the public key can reach every record, and that key is part of the app.

An agent signs in with the same email and password as in the web app. The web app is also where you add insurance types, and a policy needs one.

### 2. Run the app

```bash
# Install the exact versions from package-lock.json
npm ci

# Environment
cp .env.example .env.local
# Fill in: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY

# Start the Expo dev server
npm start
```

Then press `w` for a browser or `a` for an Android emulator. `npm start` can only be reached from this computer. For a phone in the same network, run `npx expo start --lan` instead and open it in Expo Go, in a version that supports SDK 56.

The two Supabase settings become part of the app. After changing them, start or build once with `--clear`; otherwise Expo reuses the old ones from its cache without saying so:

```bash
npx expo start --clear
npx expo export --platform web --clear
```

### 3. Build it for the browser

```bash
npx expo export --platform web
```

This writes a website to `dist/`.

## Tests

```bash
npm test
npm run typecheck
npm run lint
```

`npm test` runs every test twice, once as the Android app and once as the iOS app. It needs no phone and no Supabase project.

## Project Structure

```
src/
  screens/           — Login screen
  features/          — Feature modules with their database queries
    dashboard/       — The five figures
    clients/         — List, detail and form screens
    policies/        — List, detail and form screens
    payments/        — List and form screens, "Mark paid" and undo
    insurance-types/ — Query for the types a policy can have
  components/        — Shared components (auth gate, form fields)
  navigation/        — Bottom tabs, each with its own stack
  lib/               — Supabase client, rules for money and dates, error messages
  theme.ts           — Dark theme colours
docs/database-contract.md — Tables and rules shared with the web app
```

## Theme

Custom dark theme (`src/theme.ts`) extending `MD3DarkTheme` with Stitch tokens: background `#0b1326`, surface `#171f33`, primary `#adc6ff`, tertiary `#ffb786`.
