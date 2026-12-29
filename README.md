<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo-dark.svg">
  <img src="brand/logo-light.svg" alt="PolicyDesk" height="72">
</picture>

PolicyDesk shows independent insurance agents in India who owes a premium, what is late, and who to remind.

<a href="#try-it"><kbd>&nbsp;<br>&nbsp; Try it &nbsp;<br>&nbsp;</kbd></a> &nbsp;
<a href="#set-it-up"><kbd>&nbsp;<br>&nbsp; Set it up &nbsp;<br>&nbsp;</kbd></a> &nbsp;
<a href="https://github.com/naveenchander30/PolicyDesk/releases/latest"><kbd>&nbsp;<br>&nbsp; Get the Android app &nbsp;<br>&nbsp;</kbd></a>

![Today in PolicyDesk: the money that is late, and the days on which more is due](docs/images/today.png)

## What it does

- **Today** lists the late premiums with the days left to pay them, and what is due in the next 30 days. One click marks a payment as paid.
- Each **client** has their policies, payments, documents and family in one place. You find them by name, phone, policy or vehicle number.
- **Payments** are created from the premium and how often it is paid. You can correct every change and see who paid what.
- **Reminders** open your own WhatsApp with the text ready. With a WhatsApp Business number you also chat inside PolicyDesk and remind many clients at once.
- **Your Excel file** is read and checked before anything is saved, and an import can be taken back. You can export everything.
- **Commission** compares what each insurer should pay with what came in.

Every policy is a drawing: one band for each full year paid, and an outer ring that closes when the current premium is paid.

| A client | A chat | An import |
|---|---|---|
| ![A client with a drawing of each policy](docs/images/client.png) | ![A chat, with the open payments beside it](docs/images/chat.png) | ![An import, with the problems found in the file](docs/images/import.png) |

The Android app has the same clients, policies and payments, and calls or messages a client with one tap. It needs a connection. Importing, due lists, commission and the chats are in the web app only: [what each app can do](docs/features.md).

![Three screens of the Android app: Today, a payment that was just marked as paid, and a client](docs/images/phone.png)

## Try it

You need [Node.js](https://nodejs.org) 22.13 or newer. [Download PolicyDesk](https://github.com/naveenchander30/PolicyDesk/archive/refs/heads/main.zip), unpack it, open a terminal in its folder and run:

```bash
npm run demo
```

Your browser opens with invented clients, payments and chats. You need no account, nothing is sent to anybody, and the records are gone when you stop it. The first start takes a minute or two, because it installs what it needs.

## Set it up

Your records are kept in a database of your own at Supabase, which is free for this size. You need Node.js and the folder from above.

1. Make a free account at [supabase.com](https://supabase.com).
2. In the PolicyDesk folder, run `npm run setup`. It asks for an access token and says where to get it, then for the email and password you want to sign in with. It does the rest.
3. Run `npm start`, and sign in.

PolicyDesk now works on this computer. To reach it from anywhere, and from the Android app:

4. [Put it online](docs/online.md), for example with a free Netlify account.
5. In PolicyDesk, open **More > Phone app** and point your phone at the code.

You can run `npm run setup` again at any time. It finishes what is missing and deletes nothing. After an update of PolicyDesk it brings the database up to date and offers to save a copy of your records first.

## Good to know

- Every agent sees only their own records. The database enforces this, and `npm run setup -- --check` tells you whether it does.
- Amounts are in rupees, and every date is a day in India.
- The days left to pay late follow the [rules of the regulator](docs/grace-periods.md). The policy document decides, and you can set other days for each policy.
- A free Supabase project is paused after a week in which nobody uses it. You wake it up in the Supabase dashboard.
- There are no accounts for staff. [Why, and how they could be built](docs/staff-accounts.md).

## More

| For using it | For developers |
|---|---|
| [Setting up, updating, and doing it by hand](docs/setup.md) | [Running, testing and the structure of the code](docs/development.md) |
| [Putting it online](docs/online.md) | [What the database guarantees](docs/database-contract.md) |
| [The Android app](docs/try-on-a-phone.md) | [Screens, functions and routes](docs/plan-screens.md) |
| [WhatsApp messages](docs/whatsapp.md) | [Design](docs/design.md) |
| [Days to pay late](docs/grace-periods.md) | [Releasing the Android app](docs/release.md) |

Checked against Supabase's own servers for the database, sign-in, files and mail, in a real browser. Still to come: a real WhatsApp Business number and a real Android phone.

## Licence

PolicyDesk is free software under the [GNU Affero General Public License, version 3 only](LICENSE). Copyright (C) 2026 Naveen Chander.

You may use, change and share it. If you pass it on, or let others use your changed version over a network, you must offer them its complete source code under the same licence.
