# Set up PolicyDesk

`npm run setup` does everything on this page. Read on if you want to know what it does, if it stops, or if you prefer to do it by hand.

You need Node.js 22.13 or newer (with Node.js 24, at least 24.3) and a free account at [Supabase](https://supabase.com), which keeps the database, the accounts and the files.

## With the command

```bash
npm run setup
```

It asks for four things:

1. **An access token**, which lets it work in your Supabase account. Make one on the page [Access Tokens](https://supabase.com/dashboard/account/tokens). The command uses it once and saves it nowhere, so you can delete it afterwards.
2. **Which project**, if you have several. If there is none for PolicyDesk, it offers to make one in Mumbai.
3. **The email and password** you want to sign in with. The same account works in the web app and in the Android app.
4. **A yes** before it changes a database that has records.

Then it

- switches off sign-up, so that only you can add accounts,
- makes the tables and access rules, or adds the ones that are missing,
- checks who can reach what,
- adds the insurance types Motor, Two-wheeler, Health and Life, if you say yes,
- has the next payments of each policy created every night,
- writes the settings of both apps to `apps/web/.env.local` and `apps/phone/.env.local`. Settings that are there already stay, and it shows you what is different.

You can run it again at any time. If the connection breaks, the database is as the last finished step left it, and the next run goes on from there.

| Command | What it does |
|---|---|
| `npm run setup` | Sets up, or finishes what is missing |
| `npm run setup -- --check` | Changes nothing and says what is not right |
| `npm run setup -- --account` | Adds an account for another agent |
| `npm run setup -- --sign-in` | Chooses how people sign in: a password, Google, or [Google only](#sign-in-with-google) |
| `npm run setup -- --address https://...` | Tells Supabase the address of your web app, for Google and for the link in the mail about a forgotten password |

### Sign in with Google

You decide which Google accounts get in. Everybody else is refused, also with a genuine Google account. Several Google accounts can open the same PolicyDesk account, and then see the same clients.

1. **Make a client at Google.** Open the [Google Cloud console](https://console.cloud.google.com/auth/overview), make a project, press "Get started" and fill in the app name and your email. As the audience choose "External". Under [Clients](https://console.cloud.google.com/auth/clients) create one of the type "Web application". Under "Authorised redirect URIs" add the address that the next command shows you, which looks like `https://<your project>.supabase.co/auth/v1/callback`.
2. **Switch Google on.** Run this, choose "Google only", and enter the client ID and the client secret:

   ```bash
   npm run setup -- --sign-in
   ```

   The password still works for now, or you would lock yourself out.
3. **Connect your accounts.** Sign in to PolicyDesk with your password, open **Settings**, and press "Connect a Google account" for each one that may get in.
4. **Switch the password off.** Try Google once, run the command again, and choose "Google only" again.

To take an account out, press "Remove" beside it in Settings. If PolicyDesk moves to another address, run `npm run setup -- --address https://...`, so that Google leads there.

Google calls a new app "Testing". Under [Audience](https://console.cloud.google.com/auth/audience) you can leave it like that and list the same accounts as test users. Google itself then stops everybody else, which makes a second lock.

If you ever lose your Google accounts, run the command and choose "Google or a password".

### A token with fewer rights

A token with full access is the shortest way. If you choose the permissions yourself, it needs these:

| Permission | Access |
|---|---|
| Organizations, Projects, Organization settings | Read |
| Organization projects | Read and write, only to make a new project |
| Database | Read and write |
| API keys, API key secrets | Read |
| Project settings, Auth config | Read and write |

## Update PolicyDesk

1. Get the new version: `git pull`, or download it again and copy your two `.env.local` files into the new folder.
2. Run `npm run setup`. It counts your records before and after, and offers to save a copy to a file.
3. Bring out the new web app: on your computer, stop the old one with Ctrl+C and run `npm start`, or [as you put it online](online.md#update).

Do this when nobody is using PolicyDesk. Each step holds the tables for a moment, and a request that comes in then can fail. If the web app is newer than the database, every page says so and names the command.

**From a version before the Messages screen:** older phone apps cannot mark payments as paid any more, so update them on the same day. WhatsApp reminders stop until each agent connects their number again and records which clients agreed to messages. [WhatsApp messages](whatsapp.md) has the steps.

## By hand

### 1. The database

In the Supabase dashboard, open the SQL Editor, paste the whole content of [`supabase/policydesk.sql`](../supabase/policydesk.sql) into a new query and run it. It makes everything or changes nothing, it can run again, and it keeps every record.

At the end it lists each table, function and folder. Every line must say `PROTECTED`, and `channel_secrets` must say `SEALED`. A line with `CHECK` can be about something that Supabase or an extension added. Read what it does before you leave it. You can run the list alone with [`supabase/check-access.sql`](../supabase/check-access.sql).

To have the next payments created every night, switch on the extension `pg_cron` under Database > Extensions before you run the file. Without it the apps create them when they are opened.

The file is made from the files in [`supabase/migrations`](../supabase/migrations), which you can also run one by one, in the order of their numbers. Do not stop after `001`: anyone with the public key could then reach every record.

**If there are records already,** save a copy first. Two of the updates touch them:

- `002` gives every record an owner. With one account, all records belong to it. With several it stops, because it cannot know whose they are. Add this line above everything else, with the right email, and run it again:

  ```sql
  set policydesk.owner_email = 'agent@example.com';
  ```

- `003` turns old "overdue" payments back into "pending", because overdue is worked out from the due date, and fills in the missing amount of payments that were marked as paid. It keeps older records that break its rules. Such a record has to be corrected the next time it is changed.

### 2. The accounts

1. Under Authentication > Sign In / Providers, switch off "Allow new users to sign up". Otherwise anyone with the public key can make an account.
2. Under Authentication > Users, add a user with an email and a password for each agent.

An account that still owns records cannot be deleted.

### 3. The settings

```bash
cp apps/web/.env.example apps/web/.env.local
```

Fill in the address of your project and its public key, called "publishable" or "anon". Supabase shows both when you press "Connect" at the top of the project. Never use the secret key: the settings become part of the web page. Connecting a WhatsApp Business number also needs `POLICYDESK_SECRET_KEY`, made with `openssl rand -base64 32`.

`npm start` then opens PolicyDesk on this computer. In it, add at least one insurance type under **More > Insurance types**, because a policy needs one.

## Forgotten passwords

PolicyDesk sends a link to choose a new password. The setup prepares it. Supabase itself sends such mails only to people in your Supabase organisation, and two in an hour, so agents outside it need a mail server of your own: add it under Authentication > SMTP and run `npm run setup` again.

By hand:

1. Under Authentication > URL Configuration, set the Site URL to the address of your web app and add `https://<your address>/api/auth/callback` to the Redirect URLs. Write the full address without `*`, so that a link can never lead anywhere else.
2. With your own mail server, use this link under Authentication > Email Templates > Reset Password:

   ```html
   <a href="{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>
   ```

   It also works when the mail is opened on another device, and a mail scanner does not use it up. The link in Supabase's own mail works only in the browser that asked for it. New free projects cannot change the mail without a mail server of their own.
