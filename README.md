<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo-dark.svg">
  <img src="brand/logo-light.svg" alt="PolicyDesk" height="72">
</picture>

PolicyDesk shows independent insurance agents in India who owes a premium, what is late, and who to remind.

<a href="#try-it"><kbd>&nbsp;<br>&nbsp; Try it &nbsp;<br>&nbsp;</kbd></a> &nbsp;
<a href="#set-it-up"><kbd>&nbsp;<br>&nbsp; Set it up &nbsp;<br>&nbsp;</kbd></a> &nbsp;
<a href="https://github.com/naveenchander30/PolicyDesk/releases/latest"><kbd>&nbsp;<br>&nbsp; Get the Android app &nbsp;<br>&nbsp;</kbd></a>

<p>
  <a href="docs/video/policydesk.mp4"><img src="docs/video/policydesk.webp" width="100%" alt="The PolicyDesk video: a late premium is found, marked as paid, and five clients are reminded on WhatsApp with one click"></a>
  <br><a href="docs/video/policydesk.mp4">Watch it with sound</a> (26 seconds). Every client in the video and the pictures is invented.
</p>

## What it does

### See what is late

**Today** lists the late premiums with the days left to pay them, and what is due in the next 30 days. One click marks a payment as paid.

![Today: the money that is late, and the days on which more is due](docs/images/today.png)

### Know every client

Each client has their policies, payments, documents and family in one place. You find them by name, phone, policy or vehicle number. Every policy is a drawing: one band for each full year paid, and an outer ring that closes when the current premium is paid.

| All clients | One client |
|---|---|
| ![The list of clients](docs/images/clients.png) | ![A client with a drawing of each policy](docs/images/client.png) |

### Keep track of payments

The payments of a policy are created from the premium and how often it is paid. You can correct each one, and the history shows every change. Due lists for a week or a month can be printed or sent to yourself.

| Payments | What is due |
|---|---|
| ![The list of payments](docs/images/payments.png) | ![A list of what is due, by day](docs/images/due.png) |

### Remind everyone at once

PolicyDesk finds every client whose payment is late or due in the next 7 days, and shows you who gets what. One click sends each of them their own WhatsApp message, with their policy, the amount and the date. A long list goes out 25 at a time.

![Bulk reminders: five clients are ready, with one button that sends all five](docs/images/reminders.png)

Nobody is asked too often: clients you reminded in the last 3 days are left out, and so are those who have not agreed to messages. You see whether each message was delivered and read, and the answers arrive in the same place.

| Everyone got their own reminder | A client answers |
|---|---|
| ![The conversations after sending, with one reminder open and marked as read](docs/images/reminded.png) | ![A chat, with the open payments beside it](docs/images/chat.png) |

This needs a [WhatsApp Business number from Meta](docs/meta-account.md), and Meta charges for each reminder. Without one, "Message on WhatsApp" opens your own WhatsApp with the text ready, one client at a time and free.

### Bring your own Excel file, and decide who gets in

Your own file is fine, whatever its columns are called. PolicyDesk finds most of them by itself, asks about the others once, and remembers the answer for your next file. Everything is checked before it is saved, and an import can be taken back. You can export everything at any time.

You choose how people sign in: with a password, with Google, or [with Google only](docs/setup.md#sign-in-with-google). Only the Google accounts that you connected get in.

| An import | Signing in |
|---|---|
| ![An import, with the problems found in the file](docs/images/import.png) | ![The page for signing in](docs/images/sign-in.png) |

### Take it with you

The Android app has the same clients, policies and payments, and calls or messages a client with one tap. It needs a connection.

![Three screens of the Android app: Today, a payment that was just marked as paid, and a client](docs/images/phone.png)

### And also

- **Commission** compares what each insurer should pay with what came in.
- **Documents**: PDF files are kept with their policy.
- **Families** are kept together, with one person as their contact.
- **Light and dark**, as your device is set.

[What each app can do](docs/features.md) has the full list.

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

Two things you can add whenever you like: [signing in with Google](docs/setup.md#sign-in-with-google), and [a WhatsApp Business number](docs/meta-account.md).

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
| [Getting a WhatsApp Business number from Meta](docs/meta-account.md) | [Design](docs/design.md) |
| [WhatsApp messages](docs/whatsapp.md) | [Releasing the Android app](docs/release.md) |
| [Days to pay late](docs/grace-periods.md) | |

Checked against Supabase's own servers for the database, sign-in, files and mail, in a real browser. Still to come: a real WhatsApp Business number and a real Android phone.

## Licence

PolicyDesk is free software under the [GNU Affero General Public License, version 3 only](LICENSE). Copyright (C) 2026 Naveen Chander.

You may use, change and share it. If you pass it on, or let others use your changed version over a network, you must offer them its complete source code under the same licence.
