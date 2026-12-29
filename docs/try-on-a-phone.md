# Try the app on an Android phone

This takes about twenty minutes. You need the phone, the computer with this folder, and both on the same Wi-Fi. The app runs inside **Expo Go**, a free app that opens apps which are still being made. Nothing is put in the Play Store.

## Once

1. **Database.** Run the files in `supabase/migrations` in your Supabase project, in the order given in the [README](../README.md#1-set-up-the-database), all of them up to `012`. Without the last ones, clients and policies cannot be opened or saved.
2. **An account to play with.** In Supabase, under Authentication > Users, add a second user, for example `test@` your own domain. Every agent sees only their own records, so nothing you do with it touches your real clients.
3. **Settings.** Copy `apps/phone/.env.example` to `apps/phone/.env.local`. Fill in the project URL and the public key ("anon" or "publishable"). Supabase shows both when you press "Connect" at the top of your project. Never use the secret key here.
4. **Packages.** In this folder, run `npm ci`.
5. **Expo Go on the phone.** This app needs Expo Go for **SDK 56**. The one in the Play Store can be made for another version. Open <https://expo.dev/go> on the phone, choose SDK 56 and Android, and install the file. Android asks once whether the browser may install apps.

## Each time

1. On the computer:

   ```bash
   cd apps/phone
   npx expo start --lan --clear
   ```

2. Open Expo Go on the phone, press "Scan QR code" and point it at the code on the computer. The first start takes a minute or two.
3. Sign in with the test account. Add an insurance type in the web app first, because a policy needs one. Then add a client, a policy, and two payments: one due last week and one due next week. Add a second policy with "Create the payments for me" switched on, and read what it says under "When you save" before you save it.
4. When you are finished, press Ctrl+C on the computer.

If the phone does not connect, both are probably not in the same Wi-Fi, or the computer's firewall blocks port 8081. If the phone says the project needs another version of Expo Go, repeat step 5 above.

## What to check

These seven things could not be tried without a real phone. For each one, note "fine", or what you saw, with a screenshot if you can.

1. **Keyboard.** Open "Add client" and tap "Notes", the lowest field. Can you see what you type, and reach the button below it? Do the same with "Days to pay late" in "Add policy", the longest form.
2. **Back.** Press or swipe Back while the "Add" list is open, while the calendar is open, and while the green "Paid" screen is showing. Each time only that should close. You should never be thrown out of the app.
3. **Edges of the screen.** Look at the clock and battery at the top, and at the bar at the bottom, on Today, on the green "Paid" screen and in Clients. Can you read them, and is nothing hidden behind them? Try it in the phone's light and dark setting.
4. **Read aloud.** Switch on TalkBack (Settings > Accessibility). Does it read a client's name, amount and "days late"? Can you reach "Undo" after "Mark paid" before it goes away? In Clients, does the menu of a row offer "Edit"?
5. **Large letters and less movement.** Set the letters to the largest size and switch on "Remove animations". Is every word still there, and does the drawing appear at once?
6. **Speed.** Open a client, and scroll quickly through Clients and Payments. Does anything stutter or stay empty? An older, cheaper phone tells us the most.
7. **Small things.** Is the ₹ sign there everywhere? Can you read the calendar in dark? Change between light and dark while the app is open: does all of it change? On a client's page, press the phone number: do "Call" and "Open WhatsApp" open the right app with the right number?

## What is in Expo Go

Expo Go can only open apps whose built-in parts it already has. All parts this app uses are in Expo Go for SDK 56, so nothing has to be built:

| Used for | Package |
|---|---|
| Fonts and status bar | `expo-font`, `expo-status-bar` |
| Staying signed in | `@react-native-async-storage/async-storage` |
| Calendar | `@react-native-community/datetimepicker` |
| Drawings | `react-native-svg` |
| Swiping, moving between screens, edges of the screen | `react-native-gesture-handler`, `react-native-screens`, `react-native-safe-area-context` |

Everything else is plain JavaScript. Expo Go is meant for trying things out. For daily use the app should be built and installed as an app of its own.
