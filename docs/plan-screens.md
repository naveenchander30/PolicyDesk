# Screens still to build

The database, the rules and the server side of these features exist and are tested. This says what each screen needs. Texts in quotes are ready to use. Everything follows the rules of the other screens: a failure says so in plain words and offers another try, and never looks like "nothing here" or zero.

Functions that take `supabase` as their first value work with the client of the browser and of the server.

## Forgotten password

Three places. The proxy already lets `/forgot-password` and `/reset-password` through without a sign-in.

**Sign-in page:** a link "Forgot your password?" to `/forgot-password`.

**`/forgot-password`:** one field for the email address and "Send link".
- `POST /api/auth/forgot-password` with `{ email }`. It takes 2 seconds on purpose, so show "Sending...".
- 200: show `message` as it is, in place of the form. It never says whether an account exists, and the screen must not either.
- 400, 403, 503: show `error` and keep the form.
- With `?problem=link` in the address: "This link no longer works. It may be old or already used, or it was opened in another browser. Ask for a new one." above the form.

**`/reset-password`:** a new password (`autocomplete="new-password"`, a button to show it) and "Save password". Hint: "Use at least 8 characters."
- `POST /api/auth/password` with `{ password }`.
- 200: "The password for asha@example.com is changed." with the `email` from the answer, so that the agent sees whose it was, and a link to the dashboard. When `othersSignedOut` is false, add "Other devices may still be signed in."
- 400: show `error` at the field. The agent can try again without a new link.
- 410: show `error` with a link to `/forgot-password`.
- 503: show `error` and keep the form.

## Correct or delete a payment

On each payment of a policy: "Edit" and "Delete". Also for payments that are marked as paid.

- **Edit form:** amount due, due date, paid or unpaid, and when paid the amount received and the day. Check with `checkPayment()` from `@policydesk/shared/payment-correction`, which returns one text per field. Changing to unpaid takes back what was received, so say "₹12,000 received on 5 Dec 2026 will be removed." first.
- Save with `correctPayment(supabase, seen, input)`. `seen` is the payment as it was loaded. Then a toast "Payment corrected." with "Undo", which calls `undoCorrection` with the same values.
- **Delete:** no question first, because it can be undone. `deletePayment(supabase, seen)`, then "Deleted ₹12,000 due 1 Dec 2026." with "Undo", which calls `restorePayment(supabase, id)`.
- Both return "changed-meanwhile" when the payment is no longer as shown: "This payment was changed in the meantime. Nothing was saved." and load again.
- **History:** `fetchPaymentHistory(supabase, policyId)` on the policy page, closed at first. One line each, such as "28 Dec 2026: amount due ₹12,000 → ₹12,500" or "Deleted: ₹12,000 due 1 Dec 2026", with "Bring back" on a deleted payment that is not there again. Nothing yet: "No payment was changed or deleted."

All functions are in `features/payments/payment-corrections.ts`.

## Delete a client

On the client's edit page, below everything else.

1. `GET /api/clients/<id>` says what goes. Show it as a list: policies, payments, still unpaid (count and rupees), received so far, reminders. Conversations on the Messages screen stay, and so does a "stop" for the number: "If they asked not to be messaged, PolicyDesk remembers that for their number."
2. Offer "Export first" next to it (see "Export").
3. "Delete Asha and everything listed" needs a second deliberate step, such as typing the client's name. This cannot be undone.
4. `DELETE /api/clients/<id>` with `{ seen }`, the unchanged answer of step 1.
   - 204: back to the client list with "Asha was deleted."
   - 409: something changed since. Nothing was deleted. Show `error` and the new list from `contents`, and ask again.
   - 404: "This client does not exist any more."

## Policy form and lists

- Frequency has two more values. Take the names from `TEXTS.frequency` in `@policydesk/shared/texts`: Monthly, Quarterly, Half-yearly, Yearly, Single premium. The list and the policy page now print the stored word, which would be "half_yearly".

## Import

A page of its own, "Import", linked from Clients, Policies and Payments. CSV and Excel (.xlsx), up to 4 MB, 10,000 rows and 20 sheets. Three steps. The file stays in the browser and goes along with every request, so nothing is stored before the confirmation.

**1. Choose a file.** `POST /api/import/preview` as a form with `file` and `options` (JSON). The answer is an `ImportPreview`. 422 with `error`: the file cannot be read, and the text says why. Below the field: "Your own file is fine. PolicyDesk finds the columns by their headings."

**2. Check.** Show everything the preview says:
- Per sheet: what it is (clients, policies, payments, or "Leave out"), the row with the headings, and one line per field with the column it comes from. `unsure` fields fit several columns, `missing` ones have none: both must be settled. `ignored` headings are listed as "Not imported". With "month first" as a choice for dates.
- Every change goes back as `options.sheets` (one entry per sheet, in order: `kind`, `headingRow`, `columns`, `monthFirst`) and gives a new preview. Leave `columns` out until the agent changes one.
- Rows, problems first, with the row number of the file. Each has a `status`: "new", "exists", "problem" or "left-out". A problem row shows its `problems` at the field, and "Leave out", which adds "sheet:row" to `options.leaveOut`. `notes` are worth reading, but stop nothing.
- "Import" is on only when `isReady`. Its label says what comes: "Add 120 clients, 140 policies and 2 insurance types". List the new insurance types by name, since a spelling mistake makes a new one.
- Nothing to add: "Everything in this file is already in PolicyDesk."

**3. Confirm.** `POST /api/import` with the same form and `options.id` (a new `crypto.randomUUID()` per preview, kept when trying again) and `options.fingerprint`.
- 200: `added` with the numbers. "Added 120 clients, 140 policies." with "Undo this import".
- 409: something changed since. Show `error` and the new `preview`.
- 502 or no answer: show `error`. Trying again with the same `id` cannot import twice.

**Earlier imports**, below: `GET /api/import` gives the last 50 with file name, time and numbers. "Undo" calls `DELETE /api/import/<id>` with `{ accept: null }`.
- 204: "Everything from book.xlsx was removed."
- 409: `lost` counts the work done since with these records. List what is not zero ("3 clients were changed, 2 payments were added, 1 reminder was sent"), then "Remove it all anyway", which sends `{ accept: lost }`.

## Export

A button "Export" on Clients, Policies and Payments, and "Export first" where a client is deleted. Plain links, no script needed:
- everything: `/api/export` (an Excel file with three sheets)
- one table: `/api/export?format=csv&table=clients`, `policies` or `payments`
- one client: add `client=<id>`

The files can be imported again as they are. A text that a spreadsheet would run as a formula gets an apostrophe in front in CSV files, and importing takes it off. An export does not hold messages, reminders or the history of payments: say so where a client is deleted.
