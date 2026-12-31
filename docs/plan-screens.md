# What the screens need

The web app has all of these screens, apart from staff accounts. This says what each one shows, and which functions and routes are behind it, for whoever builds them for the phone. Everything follows the rules of the other screens: a failure says so in plain words and offers another try, and never looks like "nothing here" or zero.

Functions that take `supabase` as their first value work with the client of the browser and of the server.

## Forgotten password

Three places. The proxy already lets `/forgot-password` and `/reset-password` through without a sign-in.

**Sign-in page:** a link "Forgot your password?" to `/forgot-password`.

**`/forgot-password`:** one field for the email address and "Send link".
- `POST /api/auth/forgot-password` with `{ email }`. It takes 2 seconds on purpose, so show "Sending...".
- 200: show `message` as it is, in place of the form. It never says whether an account exists, and the screen must not either.
- 400, 403, 503: show `error` and keep the form.
- With `?problem=link` in the address: "This link no longer works. It may be old or already used, or it was opened in another browser. Ask for a new one." above the form.

**`/reset-password`:** a new password (`autocomplete="new-password"`, a button to show it) and "Save password". Hint: "Use at least 10 characters."
- `POST /api/auth/password` with `{ password }`.
- 200: "The password for asha@example.com is changed." with the `email` from the answer, so that the agent sees whose it was, and a link to the dashboard. When `othersSignedOut` is false, add "Other devices may still be signed in."
- the answer also has `signedIn`. It is nearly always true, and the agent goes on to the dashboard. When it is false, link to the sign-in page instead: "Sign in with your new password." A link changes the password once. Another try needs a new link (410).
- 400: show `error` at the field. The agent can try again without a new link.
- 410: show `error` with a link to `/forgot-password`.
- 503: show `error` and keep the form.

## Correct or delete a payment

On each payment of a policy: "Edit" and "Delete". Also for payments that are marked as paid.

- **Edit form:** amount due, due date, paid or unpaid, and when paid the amount received and the day. Check with `checkPayment()` from `@policydesk/shared/payment-correction`, which returns one text per field. Changing to unpaid takes back what was received, so say "₹12,000 received on 5 Dec 2026 will be removed." first.
- Save with `correctPayment(supabase, seen, input)`. `seen` is the payment as it was loaded. Then a toast "Payment corrected." with "Undo", which calls `undoCorrection(supabase, now)`. `now` is one payment, `{ ...seen, ...input }`, as it is after the correction.
- **Delete:** no question first, because it can be undone. `deletePayment(supabase, seen)`, then "Deleted ₹12,000 due 1 Dec 2026." with "Undo", which calls `restorePayment(supabase, id)`.
- Both return "changed-meanwhile" when the payment is no longer as shown: "This payment was changed in the meantime. Nothing was saved." and load again.
- **History:** `fetchPaymentHistory(supabase, policyId)` on the policy page, closed at first. One line each, such as "28 Dec 2026: amount due ₹12,000 → ₹12,500" or "Deleted: ₹12,000 due 1 Dec 2026", with "Bring back" on a deleted payment that is not there again. Nothing yet: "No payment was changed or deleted." lines with `is_automatic` were not made by the agent. Write "by PolicyDesk" on them, because the policy was changed. `commission` is what was noted for the payment before.

All functions are in `features/payments/payment-corrections.ts`.

## Delete a client

On the client's edit page, below everything else.

1. `GET /api/clients/<id>` says what goes. Show it as a list: policies, documents (`files`), payments, still unpaid (count and rupees), received so far, reminders. The commission noted for these payments goes too, what an insurer paid stays. Conversations on the Messages screen stay, and so does a "stop" for the number: "If they asked not to be messaged, PolicyDesk remembers that for their number."
2. Offer "Export first" next to it (see "Export").
3. "Delete Asha and everything listed" needs a second deliberate step, such as typing the client's name. This cannot be undone.
4. `DELETE /api/clients/<id>` with `{ seen }`, the unchanged answer of step 1.
   - 204: back to the client list with "Asha was deleted."
   - 409: something changed since. Nothing was deleted. Show `error` and the new list from `contents`, and ask again.
   - 404: "This client does not exist any more."

## Policy form and lists

- Frequency has two more values. Take the names from `TEXTS.frequency` in `@policydesk/shared/texts`: Monthly, Quarterly, Half-yearly, Yearly, Single premium. The list and the policy page now print the stored word, which would be "half_yearly".
- New fields: "Start date" (`starts_on`), "Last premium on" (optional, "Only when premiums end before the policy does"), "Days to pay late" (`grace_days`, see "Grace period").
- **"Create the payments for me"** (`auto_instalments`), off by default. When on, "Due date" is called "First instalment due". Check with `checkPolicy()` from `@policydesk/shared/policy-check`, which returns one text per field.
- While it is on, call `previewInstalments(supabase, policy)` when one of the fields changes, and show the answer above "Save": "Adds 2 payments: ₹1,000 due 5 Jan 2027 and 5 Feb 2027. The next one is due 5 Mar 2027." Also `removed`, `changed`, and `counted`: "Your payment due 8 Jan 2027 counts as one of them." only a payment with the same amount counts.
- `near` lists the agent's payments close to one that is added, with another amount. "You also have a payment of ₹950 due 8 Jan 2027. If it is this premium, delete one of the two."
- a policy that was paused goes on from the day it is resumed. `missed` lists what was not asked for: "5 payments from the pause are not added: ₹1,000 due 5 Jan 2027 and 4 more." with a box "Add them as well", off by default. When it is ticked, call `addMissedInstalments(supabase, policyId)` after saving. The preview of a saved policy still has them in `missed` later, so the policy page can offer "Add the missed ones" too.
- when start date, signing date, insurer, type or the earlier policy of a saved policy changes, call `previewCommission(supabase, { id, ...changes })` from `features/commission/commission.ts`. When it is not empty, show above "Save": "Changes the commission of 3 paid premiums: ₹150 → ₹75 (renewal year) for ₹1,000 paid on 5 Dec 2026." `before` or `after` is null when none is noted: "not known".
- When some of `added` are in the past, warn: "3 of them are already overdue. If they were paid, choose a later first day." Up to 120 can be added at once. The database says so when it is more.
- Switching it off or setting the policy to inactive removes unpaid payments that are due after today. The preview shows them.
- Every app calls `ensureInstalments(supabase)` once when it is opened, before it loads payments. A failure must not stop the page: show "New instalments could not be created. Payments may be missing here." with "Try again". the function repeats the call until nothing is left, because one call creates about 300 payments at most. An app with a function of its own has to do the same.
- After an import: `startInstalmentsOfImport(supabase, importId, today)` switches them on for policies with a first day from today on. Say "Payments are created for 80 policies. 12 others need a look: their due date has passed or something is missing."

All functions are in `features/policies/instalments.ts`.

## Renewals

A list "Policies that end", on the dashboard and on Policies. `fetchOpenRenewals(supabase)` gives those that end within 45 days or ended within the last 90, the next one first.

Each line: client, type, number, "Ends on 10 Jan 2027" or "Ended on 10 Jan 2027", premium, and:
- **WhatsApp:** `renewalText(renewal)` from `@policydesk/shared/renewal`, opened in the agent's own WhatsApp like the other ready texts. A reminder over the connected number would need an approved template of its own and is not built.
- **Renew:** the policy form, filled in from `renewalOf(policy)`. The agent enters the new number, end date and premium. Saving it takes the old one off the list. If the insurer keeps the same policy, "Same policy, new end date" changes `expires_on` instead.
- **Not renewing:** `closeRenewal(supabase, renewal)`, with "Undo" (`reopenRenewal`).
- Nothing there: "No policy ends in the next 45 days."

A renewed policy stays active until the agent sets it to inactive, because its last payments may still be open.

## Grace period

- On a policy and on each overdue payment: `graceText(graceOf(policy, payments))` from `@policydesk/shared/grace`. It needs `insurance_types(category)`, which the policy queries load. Null means that nothing is late.
- Always with `TEXTS.grace.help` nearby. Never "covered" or "still insured".
- Policy form: "Days to pay late", empty by default, with the usual number as a hint from `usualGraceDays(category, frequency)`.
- Insurance types: a choice "Kind" with `TEXTS.category`. Types without one show "Choose a kind, so that PolicyDesk knows the usual time to pay late."

## Import

A page of its own, "Import", linked from Clients, Policies and Payments. CSV and Excel (.xlsx), up to 4 MB, 10,000 rows and 20 sheets. Three steps. The file stays in the browser and goes along with every request, so nothing is stored before the confirmation.

**1. Choose a file.** `POST /api/import/preview` as a form with `file` and `options` (JSON). The answer is an `ImportPreview`. 422 with `error`: the file cannot be read, and the text says why. Below the field: "Your own file is fine. PolicyDesk finds the columns by their headings."

**2. Check.** Show everything the preview says:
- Per sheet: what it is (clients, policies, payments, or "Leave out"), the row with the headings, and one line per field with the column it comes from. `unsure` fields fit several columns, `missing` ones have none: both must be settled. `ignored` headings are listed as "Not imported". With "month first" as a choice for dates.
- Headings that are not known go through a very small neural network (`packages/shared/src/column-model.ts`), which looks at the heading and at the values below it. It is part of PolicyDesk, about 90 KB, and sends nothing anywhere. `guessed` names the fields it found: they are shown to be checked, and stop nothing. What it is not sure of stays `missing` or `ignored`. It only says which column is which, and never reads or changes a value.
- Excel can have read some dates with day and month swapped while others in the same column stayed text. The rows then have a problem that says so. Offer the choice for the sheet: "Excel's dates are right" (`excelDates: "right"`) or "Day and month are swapped" (`"swapped"`). It is null until the agent chose. Such a problem has `maybeSwapped` with the day as it is and as it would be, so the screen never has to read its text.
- a heading "Premium Due" is no longer taken for a date, so it can be among `unsure` or `ignored`. `notes` now also say when a plain number was read as a date, and in what an existing payment differs from the file. A formula without a saved result is a problem of its row.
- a cell over 32,767 characters, or a file that takes too long to read, gives 422 with the reason in `error`.
- Every change goes back as `options.sheets` (one entry per sheet, in order: `kind`, `headingRow`, `columns`, `monthFirst`, `excelDates`) and gives a new preview. Leave `columns` out until the agent changes one.
- A file with the same headings as an earlier import is read like that one, also when its columns moved. `readLike` names the earlier file when this makes a difference: "Read like clients.xlsx, which had the same headings." An import that was undone is not followed.
- Rows, problems first, with the row number of the file. Each has a `status`: "new", "exists", "problem" or "left-out". A problem row shows its `problems` at the field, and "Leave out", which adds "sheet:row" to `options.leaveOut`. `notes` are worth reading, but stop nothing.
- "Import" is on only when `isReady`. Its label says what comes: "Add 120 clients, 140 policies and 2 insurance types". List the new insurance types and insurers by name, since a spelling mistake makes a new one. a name that is written in several ways gets the spelling that most rows have.
- Nothing to add: "Everything in this file is already in PolicyDesk."

**3. Confirm.** `POST /api/import` with the same form and `options.id` (a new `crypto.randomUUID()` per preview, kept when trying again) and `options.fingerprint`.
- 200: `added` with the numbers. "Added 120 clients, 140 policies." with "Undo this import".
- 409: something changed since. Show `error` and the new `preview`.
- 502 or no answer: show `error`. Trying again with the same `id` cannot import twice.
- 409 also when the import with this `id` was undone in the meantime. The new `preview` needs a new `id`, as always.

**Earlier imports**, below: `GET /api/import` gives the last 50 with file name, time and numbers. "Undo" calls `DELETE /api/import/<id>` with `{ accept: null }`.
- 204: "Everything from book.xlsx was removed."
- 409: `lost` counts the work done since with these records. List what is not zero ("3 clients were changed, 2 payments were added, 1 reminder was sent"), then "Remove it all anyway", which sends `{ accept: lost }`. `commission_rates`, "2 commission rates were entered". Payments that PolicyDesk created or changed by itself are not counted any more.

## Export

A button "Export" on Clients, Policies and Payments, and "Export first" where a client is deleted. Plain links, no script needed:
- everything: `/api/export` (an Excel file with three sheets)
- one table: `/api/export?format=csv&table=clients`, `policies` or `payments`
- one client: add `client=<id>`

The files can be imported again as they are. A text that a spreadsheet would run as a formula gets an apostrophe in front in CSV files, and importing takes it off. An export does not hold messages, reminders, commission, the history of payments, or whether a policy creates its payments itself: say so where a client is deleted.

## Search

One field "Search name, phone, policy or vehicle number", on Clients and best on every page. `searchClients(supabase, query)` from `features/clients/client-search.ts`, about 200 ms after the last key. An answer to an older search must not replace a newer one.
- Each client with name and phone, and below it the policies that fit, such as "Motor policy M-1, KA 01 AB 1234".
- When `total` is more than what is shown: "Showing 20 of 43. Type more to narrow it down."
- Nothing found: "No client, policy or vehicle fits \"ka01\"." A failure must not look like that: "The search did not work. Try again."
- The policy form needs "Vehicle number", shown when the kind of the insurance type is motor or not set.

## Commission

All functions are in `features/commission/commission.ts`, the checks and texts in `@policydesk/shared/commission`.

**Policy form:** "Insurer", a choice from `fetchInsurers()` with "Add insurer". Start date matters here too.

**Rates** (in Settings or on the commission page): per insurer, with exceptions per insurance type, and per policy on the policy page. Fields "First year %", "Renewal %", and "GST in your premiums %" with the hint "0 when you enter premiums without GST, or when there is none on them. No commission is paid on GST." Check with `checkCommissionRate()`, save with `saveRate()`. After saving:
- Ask "Use it for premiums that were paid already?" with "Only where the commission is missing" (`applyRates(supabase, since)`) and "Also replace what was noted since [day]" (with `true`).
- Without that, a new rate counts for premiums paid from now on. Say so. a payment that comes back, or is marked as paid again, keeps the rate that was noted for it before.

**Commission page:** two months to choose from and until. `fetchCommission()` gives `months` and `gaps`.
- A table per month: insurer, premiums, expected, received, TDS, and `differenceText(difference)`. Insurers pay late, so the current and the last month are not alarming. Do not colour them red.
- Above it, when there are gaps: "The commission of 12 paid premiums is not known, so the expected amount is too low." They open as a list with `commissionGapText(missing)` and a link to the policy. For "outdated", a button "Update" (`applyRates`).
- "Add what came in": insurer, month, day, commission before TDS, TDS, notes. Check with `checkCommissionReceived()`, and write to `commission_received`. The list from `fetchReceived()` has "Edit" and "Delete".
- "Export": a link to `/api/commission/export?from=2026-04&until=2027-03`.
- Nothing yet: "Enter your insurers and their rates, and PolicyDesk works out the commission when you mark a premium as paid."

## Due lists

A page "Due", for "This week", "Next week", "This month", "Next month" (`dueRange("week" | "month", day)`), with a switch "With everything overdue". Rows from `fetchDueList(supabase, range, withOverdue)` in `features/payments/due-list.ts`, rules and texts from `@policydesk/shared/due-list`.

- **By day**, as a table: day, client, policy, vehicle, amount, phone, "overdue" (due before today). The total below.
- **By person:** `groupDue(rows)`, one line per client, or per family that has a contact. "WhatsApp" opens the agent's own WhatsApp with `dueMessage(group)`. For a family, show who it goes to and whose payments it names before it is sent: "Goes to Meena Rao and names payments of Asha and Bela." It must follow the same rules about "stop" as the other ready texts, for the person it goes to. That is `clientId` of the group.
- **Pages:** 25 rows at a time, like the other long lists. The sum is that of the whole list, and "Send the list to myself" loads the text when it is opened.
- **Print:** the browser's print function. When the list has several pages, "Print" opens all of it (`all=1`) and prints that. A print style without menu and buttons, black on white, the headings repeated on each page, no row cut in two, and the range and the day of printing on top.
- **"Send the list to myself":** `dueListTexts(rows, range, { withOverdue })` gives one or more texts. Show each with "Copy" and "Open in WhatsApp". Do not cut them.
- Nothing due: "No payment is due from 28 Dec 2026 to 3 Jan 2027." A failure must not look like that.

## Families

On a client: "Family", with the name, the other members, and who is the contact. Functions in `features/clients/families.ts`.
- "Start a family" (`startFamily`, name filled in from the last word of the client's name), "Add to a family" (a choice from `fetchFamilies`), "Leave the family" (`moveToFamily(..., null)`), "Make contact" (`chooseContact`).
- Next to the contact: "Gets the due list of the whole family from you. Make sure that everybody agrees to that."
- Reminders over the connected number still go to each client alone.

## Policy documents

On a policy: "Documents", from `fetchPolicyFiles(supabase, policyId)` in `features/policies/policy-files.ts`.
- "Add a PDF": `uploadPolicyFile(supabase, agentId, id, policyId, file)` with an `id` made by the form, then `POST /api/policies/files/<id>`. Only its 200 means saved: "Saved policy.pdf." 422: show `error`. While it runs: "Uploading...", with the form locked. When either step fails, "Try again" with the same `id`. when the policy or client was deleted during the upload, the first step fails with `TEXTS.file.policyGone`, and the file is gone. Trying again cannot help then, so go back to the client list. 404 in the second step means the same.
- The name is a link to `/api/policies/files/<id>`, which downloads the file. The address behind it works for one minute.
- "Delete": `DELETE /api/policies/files/<id>`. It cannot be undone, so ask first: "Delete policy.pdf? This cannot be undone."
- None yet: "No documents. Add the PDF of the policy to have it at hand."
- Projects without Storage: the upload fails. Show the reason, not an empty list.

## Staff accounts

Not built. `docs/staff-accounts.md` has the design and the open decisions. Do not show anything about them.

## Another language

Every text of the shared rules is in `TEXTS` in `packages/shared/src/texts.ts`, with gaps like "{name}". A test fails when a text is written anywhere else in that package. A translation is a second object of the same shape. The texts of the screens, of the web app's own routes and of the database's error messages are not collected yet.
