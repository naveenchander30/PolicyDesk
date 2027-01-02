# Get the Android app

You need the address at which you open PolicyDesk in the browser, and the way you sign in there. The computer is not needed.

1. **Install.** On the phone, open the [newest release](https://github.com/naveenchander30/PolicyDesk/releases/latest), press `PolicyDesk.apk` and install it. Android asks once whether the browser may install apps.
2. **Connect.** Open PolicyDesk and enter the address, for example `policydesk.example.com`. Or open "Phone app" in the menu of your PolicyDesk, in the browser of the phone, and press "Open in PolicyDesk". The app shows the address and connects only after "Yes, connect".
3. **Sign in** in the same way as in the browser. Google opens in the browser, asks once whether you started this in the app, and leads back.

The app is not in the Play Store, but it tells you on Today when a newer version is out. Press **Update**, then **Install** when Android asks. The first time, Android also asks whether PolicyDesk may install apps: allow it, go back and press Update again. You stay signed in. Version 1.0.0 cannot do this yet, so install the next one over it by hand.

The app needs a connection, and says so when there is none.

## If something is wrong

- **"… does not answer".** Open the same address in the phone's browser. If it does not open there either, the address or the connection is wrong.
- **"There is no PolicyDesk at …".** The address leads to something else, or the web app is older than the phone app. Update the web app.
- **Another address.** Sign out and press "Use another address". The app removes everything it has stored on the phone. Your records stay on the server.
- **An address that begins with `http://`.** The app accepts it only in your own network, for example `http://192.168.1.5:3000`, and warns you: others in the same network could read everything. Use it only to try things out.

## What to check

Eight things show only on a real phone. For each one, note "fine", or what you saw, with a screenshot if you can.

1. **Keyboard.** Open "Add client" and tap "Notes", the lowest field. Can you see what you type, and reach the button below it? Do the same with "Days to pay late" in "Add policy", the longest form.
2. **Back.** Press or swipe Back after pressing Add on Today, while its choices are open, while the calendar is open, and while the green "Paid" screen is showing. Each time only that should close. You should never be thrown out of the app.
3. **Edges of the screen.** Look at the clock and battery at the top, and at the bar at the bottom, on Today, on the green "Paid" screen and in Clients. Can you read them, and is nothing hidden behind them? Try it in the phone's light and dark setting.
4. **Read aloud.** Switch on TalkBack (Settings > Accessibility). Does it read a client's name, amount and "days late"? Can you reach "Undo" after "Mark paid" before it goes away? In Clients, does the menu of a row offer "Edit"?
5. **Large letters and less movement.** Set the letters to the largest size and switch on "Remove animations". Is every word still there, and does the drawing appear at once?
6. **Speed.** Open a client, and scroll quickly through Clients and Payments. Does anything stutter or stay empty? An older, cheaper phone tells us the most.
7. **Small things.** Is the ₹ sign there everywhere? Can you read the calendar in dark? Change between light and dark while the app is open: does all of it change? On a client's page, press the phone number: do "Call" and "Open WhatsApp" open the right app with the right number?
8. **Icon and link.** Is the icon whole in the shape your phone cuts it to? With "Themed icons" switched on, does it take the colour of the others? Open "Phone app" in the web app, in the browser of the phone, and press "Open in PolicyDesk": does the app open and ask before it connects? Press it again while you are signed in: does the app stay as it is?

To try these, use a second account: `npm run setup -- --account` adds one. Every agent sees only their own records, so nothing you do with it touches your real clients.

## For developers: without a file

The app also runs inside **Expo Go**, a free app that opens apps which are still being made. All built-in parts this app uses are in Expo Go for SDK 56. The one in the Play Store can be made for another version, so open <https://expo.dev/go> on the phone, choose SDK 56 and Android, and install that file.

```bash
npm ci
cd apps/phone
npx expo start --lan --clear
```

Scan the code with Expo Go, on the same Wi-Fi, and enter the address of your PolicyDesk. If the phone does not connect, allow port 8081 in the computer's firewall. "Open in PolicyDesk" cannot open Expo Go, only the installed app.

With the two settings of `apps/phone/.env.example` in `apps/phone/.env.local`, the app belongs to that one project and never asks for an address.

How the file is made is in [Release the Android app](release.md).
