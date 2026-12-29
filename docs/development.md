# Development

You need Node.js 22.13 or newer (with Node.js 24, at least 24.3).

```bash
npm ci               # the exact versions from package-lock.json
npm run demo         # everything with invented records, without a project
npm run dev:web      # the web app with your settings, at http://localhost:3000
npm run dev:phone    # the phone app; then press w for a browser or a for an Android emulator
```

`npm run dev:web` and `npm run dev:phone` read `apps/web/.env.local` and `apps/phone/.env.local`, which `npm run setup` writes. The server of the phone app can only be reached from this computer. For a phone in the same network, see [the Android app](try-on-a-phone.md#for-developers-without-a-file). After changing its settings, start it once with `npm run dev:phone -- --clear`. Otherwise Expo goes on using the old ones from its cache without saying so.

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

`npm run test:e2e` builds the web app and drives it in a real browser against the stand-ins of the demo: real tables and access rules in a Postgres inside the process, with a small server for sign-in and files, and one that plays WhatsApp. It uses ports 3130 to 3132, or three others from `E2E_PORT` on. Install its browser once with `npx playwright install chromium` in `apps/web`, or use the Chrome you have with `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Its build points at the stand-in, so build the web app again before you deploy it. `npm start` does that by itself.

### Against Supabase's own servers

```bash
npm run test:real -w policydesk-web
```

This needs Docker and about 4.5 GB for images. It starts Supabase's Postgres, sign-in, data API and Storage with a mailbox that catches every mail, runs the app against them, and removes the containers again. It checks what a stand-in cannot prove: the files of policies and chats, the mail for a forgotten password, and the payments that the database creates at night. It uses the ports 3160 to 3167, or eight others from `REAL_PORT` on. With `REAL_MAIL=supabase` it tries the mail that Supabase sends by itself instead of PolicyDesk's own.

### One part only

To run a command for one part only, add `-w` and its name: `policydesk-web`, `policydesk-app`, `@policydesk/shared` or `@policydesk/database`.

## Structure

```
apps/web/
  src/app/            # Next.js App Router pages, and the routes for messages, reminders, settings and WhatsApp's deliveries
  src/components/     # Shared components (app-shell, policy drawing, toasts, amount field)
  src/features/       # Feature modules with their database queries (clients, policies, payments, ...)
  src/lib/            # Supabase client, rules for messages and reminders, theme; whatsapp/ knows Meta's formats
  demo/               # npm run demo: invented records, and the stand-ins for Supabase and WhatsApp that the tests use too
  start/              # npm start
  src/proxy.ts        # Sends visitors who are not signed in to the login page
  e2e/, e2e-real/     # Browser tests, with the stand-ins and with Supabase's own servers
apps/phone/
  src/screens/        # Login, and connecting to a server
  src/features/       # Feature modules with their screens and database queries
  src/components/     # Shared components (auth gate, buttons, text, form fields, policy drawing)
  src/navigation/     # Bottom tabs, each with its own stack
  src/lib/            # Supabase client, animation and screen reader settings
  src/theme.ts        # Light and dark colours, and fonts
  assets/fonts/       # Fonts, with their licences
packages/shared/      # Rules for money, dates, imports, due lists and commission, the drawings and colours, and all texts they produce (`texts.ts`, ready for a translation)
supabase/             # Migrations, access check and database tests; setup/ is npm run setup, real/ starts Supabase's own servers
brand/                # The logo, and the script that makes every icon from it
```

There is one `package-lock.json`, but each part has its own `node_modules`: the web app and the phone app need different versions of React, and `.npmrc` keeps npm from mixing them. Add a package to one part with, for example, `npm install <package> -w policydesk-web`.

## Changing the database

Add a new file to `supabase/migrations` and never change one that is out. Then

1. run `npm run one-file`, which puts all of them together in `supabase/policydesk.sql`,
2. add a sign by which the setup recognises that your file has run, in `supabase/setup/migrations.ts`,
3. name a table of the newest file in `apps/web/src/lib/database-state.server.ts`, so that the web app can say when the database is too old.

A test fails for each step that is forgotten.
