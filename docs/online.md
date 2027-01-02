# Put PolicyDesk online

Then you can open it from any computer, and the Android app can find it. These steps use [Netlify](https://www.netlify.com), whose free plan is enough for one agent and is not limited to private use. You need free accounts there and at [GitHub](https://github.com), and `npm run setup` must have finished.

1. On GitHub, [make your own copy](https://github.com/naveenchander30/PolicyDesk/fork) of PolicyDesk with "Create fork".
2. On Netlify, sign in with GitHub, choose **Add new project > Import an existing project > GitHub** and pick your copy. Leave the build settings as they are: they come from the file `netlify.toml`.
3. Before you press Deploy, add three environment variables. Their names and values are the lines of `apps/web/.env.local` in your PolicyDesk folder:

   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `POLICYDESK_SECRET_KEY`. Mark only this one as secret. Netlify stops a build when it finds a secret in the page, and the other two belong there.

   If you [release your own Android app](release.md), add `POLICYDESK_APP_REPOSITORY` with your GitHub repository, such as `you/PolicyDesk`. Otherwise the app looks for updates in this one.

   For the privacy policy at `/privacy`, which anybody can read, also add `POLICYDESK_BUSINESS_NAME` and `POLICYDESK_CONTACT_EMAIL`: your business and the address where clients reach you.

4. Press Deploy. After a few minutes Netlify shows an address such as `https://something.netlify.app`. You can choose another name under Domain management.
5. Tell Supabase the address, so that the mail for a forgotten password leads there:

   ```bash
   npm run setup -- --address https://something.netlify.app
   ```

   It also checks that PolicyDesk answers at this address and uses the right project.

Open the address, sign in, and go to **More > Phone app** to connect your phone.

Checked with Netlify's own build tool. The names of the buttons come from Netlify's documentation, so one may look different on the page.

## Update

1. Run `npm run setup` from the new version of the folder. It brings the database up to date.
2. On GitHub, open your copy and press **Sync fork > Update branch**. Netlify notices it and puts the new version online.

Keep this order. A build never changes the database, not even one for a preview.

## What it costs

Netlify's free plan has 300 credits a month. Putting a new version online takes 15, and visits take a few. When they are used up, the site stops until the next month. You are never charged on this plan.

## Other places

**Vercel** works the same way: import your copy, choose `apps/web` as the root directory and add the same three variables. Its free plan is for private use only. Work for your clients is business use and needs the Pro plan, from $20 a month.

**Your own server** needs Node.js and an address that begins with `https://`:

```bash
npm ci
npm run build -w policydesk-web
npm start -w policydesk-web -- --hostname 127.0.0.1 --port 3000
```

Put a web server in front that

- sets the headers `X-Forwarded-Host` and `X-Forwarded-Proto` itself, and never takes them over from a visitor,
- is the only way in, so that nobody reaches port 3000 from outside,
- lets one visitor send about 10 requests a minute to `/api/auth/`, against programs that try passwords.

PolicyDesk itself sends the headers that keep other sites and foreign code out of its pages, and answers no request that is larger than it has to be.

On your own server or on Vercel, set `SITE_URL` to the address when you build, if other apps should show a picture for a link to it.
