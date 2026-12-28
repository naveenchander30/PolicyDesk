# PolicyDesk Database Contract

The web app and the phone app share one Supabase database. This document
describes what both can rely on. The tables and rules themselves are in
`supabase/migrations/`.

## Owner

Every row in every table has an `owner_id`: the account of the agent who created
it. The database fills it in from the signed-in user, so the apps never send it.

- A record can only point at records with the same owner. A policy cannot be
  attached to another agent's client.
- An account that still owns records cannot be deleted.

## Access

- Nobody can reach any of the tables without signing in. The public key alone
  gives nothing.
- A signed-in agent can read, add, change and delete only their own rows. Other
  agents' rows look as if they did not exist.

The database enforces this, so the apps do not filter by owner.
`supabase/check-access.sql` reports whether a project is protected.

## Payments

- `status` is `pending` or `paid`, nothing else.
- A paid payment has an `amount_paid` above zero and a `paid_on` date. Marking a
  payment as paid therefore sends `status`, `amount_paid` and `paid_on` together.
- `amount_due` and a policy's `premium_amount` are above zero, or empty.
  `amount_paid` is never negative.
- Dates are real days, never "infinity", and amounts are real numbers, never
  "NaN".

The database refuses a new or changed row that breaks one of these rules. Rows
from before the rules may still break the ones about amounts and dates.

Amounts are in rupees, with at most eight digits before the decimal point and two
after it. Dates are days in India.

## Overdue

Overdue is worked out and never stored, because a stored status would be wrong
from midnight.

- **Overdue**: not paid, and `due_date` is before today in India.
- **Pending**: not paid, and due today or later, or without a due date.

## `clients`

Stores one customer/person.

- `id`
- `owner_id`
- `name`: required
- `phone`: required, stored as typed
- `whatsapp_phone`: the same number as `+919876543210`, or empty when it is not
  clearly one number. The database works it out, and refuses to be sent one
- `email`
- `notes`
- `family_id`: see `families`
- `created_at`

Deleting a client also deletes its policies, their payments and reminder logs.
If the client's latest answer about messages is "stop", the database keeps it for
the phone number. `delete_client` deletes only what the agent was shown by
`client_contents`.

## `families`

`id`, `owner_id`, `name`, `contact_client_id`. The contact is a member, or empty.
Somebody who leaves the family stops being its contact, and a family that nobody is
left in goes away. Clients stay when their family is deleted.

Families and clients are linked twice, so name the link in a query:
`clients!clients_family_id_fkey(...)`.

`due_list(p_from, p_until, p_with_overdue)` gives unpaid payments with their policy,
client, family and contact.

## `insurance_types`

Stores agent-defined policy categories.

- `id`
- `owner_id`
- `name`: required
- `category`: `life`, `health`, `motor`, `other` or empty. It decides which usual
  grace period applies. The database fills it in for new types with a name that
  leaves no doubt, such as "Term life". Otherwise the agent chooses
- `created_at`

Examples: vehicle, life, health, travel, business. A type that a policy still
uses cannot be deleted.

## `policies`

Stores one insurance policy of one client.

- `id`
- `owner_id`
- `client_id`: required
- `insurance_type_id`: required
- `policy_number`
- `signed_on`
- `expires_on`
- `premium_amount`
- `due_date`
- `frequency`: `monthly`, `quarterly`, `half_yearly`, `yearly` or `single` (one
  payment for the whole term). Show a value you do not know as it is, and keep it
  when something else is changed
- `status`: `active` (the default) or `inactive`
- `starts_on`: when the cover begins
- `vehicle_number`: as typed
- `insurer_id`: see `insurers`
- `last_premium_on`: for policies that are paid for a shorter time than they run
- `auto_instalments`: off by default, see "Instalments"
- `grace_days`: days a premium can be paid late. Empty means the usual rule
- `renews_policy_id`: the policy that this one follows. Each is followed once
- `renewal_closed_for`: the `expires_on` for which the client does not renew
- `due_day`, `instalments_from`: kept by the database. Apps never send them
- `created_at`

Policy number, signing date, and expiry date belong here because one client can
hold multiple policies.

### Instalments

With `auto_instalments` on, a policy needs a premium, a frequency and a
`due_date`, which is then the first instalment. The database creates the payments,
whichever app saves the policy:

- everything that is due, and the next 60 days. More are created when an app calls
  `ensure_instalments()`, and every night where the extension `pg_cron` is switched
  on. Every app calls it once when it is opened. Calling it often or at the same
  time adds nothing.
- the day of the month stays, and shorter months use their last day: 31 January,
  28 February, 31 March.
- none on or after `expires_on`, and none after `last_premium_on`.
- none where the agent already has a payment due within ten days of it.
- none again for one that was deleted.

A changed premium, frequency, first day, end or status affects only instalments
after today that are not paid, not even in part. A new frequency begins with the
next premium of the old one, and `due_date` moves there. So read a policy again
after saving it.

`preview_instalments(p_policy)` says what saving a policy would do, and saves
nothing.

### Renewals

`open_renewals(p_from, p_until)` lists active policies that end between two days,
without those that another policy follows or that were closed for that end date.

### Search

`search_clients(p_query, p_limit)` looks through name, phone, email, policy number
and vehicle number, without regard to spaces, signs and capital letters. It gives
clients, the policies of each that fit themselves, and `total`, which can be more
than the rows returned. The columns `search_text` of clients and policies belong to
it: generated, never sent, and not meant to be shown.

## `insurers`

`id`, `owner_id`, `name`. A name exists once per agent, however it is written. An
insurer that a policy or a commission still uses cannot be deleted.

## Commission

- `commission_rates`: `first_year_rate` and `renewal_rate` in percent, either for a
  `policy_id`, or for an `insurer_id` with or without an `insurance_type_id`. The
  most specific one counts. `gst_percent` is the tax inside the premiums as they
  are entered, on which no commission is paid. It is 0 unless the agent says so.
- `commission_expected`: one row per paid payment, written by the database when a
  payment is marked as paid and removed when that is taken back. Apps only read it.
  It keeps the rate of that day. The first year counts from `starts_on`, or else
  `signed_on`, by the due date of the premium. A policy that renews another one is
  in its renewal years from the start.
- `commission_received`: entered by the agent. `for_month` is the first day of the
  month that was paid for, `amount` is before `tds`, and negative when an insurer
  takes commission back.

`commission_summary(p_from, p_until)` compares both per insurer and month.
`commission_gaps(p_from, p_until)` lists paid premiums whose commission is not
known, and why. Always show the two together.
`apply_commission_rates(p_since, p_replace)` notes what is missing after a rate was
entered. With `p_replace` it also puts today's rate on what was noted before.

## `payments`

Stores payment tracking entries for a policy.

- `id`
- `owner_id`
- `policy_id`: required
- `amount_due`
- `amount_paid`: 0 by default
- `paid_on`
- `due_date`
- `status`: `pending` (the default) or `paid`
- `instalment_on`: the day of the schedule, for payments that the database
  created. Empty for all others. Apps never send it
- `created_at`

Any correction is an ordinary update or delete. To avoid overwriting somebody
else's work, limit it to the values that were on the screen, and treat zero
changed rows as "changed in the meantime".

## `payment_history`

Added by `005_corrections.sql`. The database writes it whenever a payment is
changed, deleted or brought back, whichever app did it. Agents can only read it.
It goes away together with the policy.

- `payment_id`, `policy_id`, `owner_id`
- `action`: `changed`, `deleted` or `restored`
- `before`, `after`: the whole payment
- `happened_at`

`restore_payment(p_payment_id)` brings a deleted payment back together with its
reminders. It returns false when there is nothing to bring back.

## `policy_files`

PDF files of a policy: `id`, `owner_id`, `policy_id`, `file_name`, `size`. The file
itself is in the private Storage folder `policy-files` under `<owner_id>/<id>`, up to
10 MB. `size` is empty until the web app has checked the file, and such a row is not
shown.

When a row goes away, also together with its policy or client, the database writes the
id to `removed_files`. The web app deletes the file and then that row. An app that
deletes policies or clients itself needs to do nothing: the next deletion in the web
app takes care of it.

## `imports`

Added by `006_import.sql`. One row per imported spreadsheet: `id` (chosen by the
web app), `owner_id`, `file_name`, `added` (numbers per table), `created_at` and
`undone_at`. Clients, insurance types, policies and payments that came with an
import have its `import_id`.

Clients and policies have a `changed_at`. The database fills it in when an app
changes them, and it is empty until then. Apps never send `import_id` or
`changed_at`.

Only `run_import` and `undo_import` add and take back imports. Both do all or
nothing.

## `reminder_logs`

Stores one row per payment for every WhatsApp reminder, whether it went out over
the connected number or from the agent's own WhatsApp. Only the web app writes
them.

- `id`: chosen by the web app, so that the same reminder cannot be sent twice
- `owner_id`
- `payment_id`: required
- `destination_phone`
- `message_id`: the message that carried it. Empty once that was deleted
- `template_name`: empty for the agent's own WhatsApp
- `status`: `pending` before sending, then `sent` or `failed`. It stays `pending`
  when it is not certain whether the message arrived, or while the agent has not
  said whether they sent it. It can go from `sent` to `failed` when WhatsApp
  reports later that the message did not arrive
- `provider_message_id`
- `provider_response`
- `sent_at`
- `created_at`

## Messages

Added by `004_messages.sql` and used by the web app only so far. The phone app
can read them under the same access rules.

- `channel_connections`: the agent's connected number, one per agent and channel.
  `problem` says in plain words what is wrong with it.
- `channel_secrets`: the encrypted access token and app secret. Nobody can read
  it, not even the agent.
- `conversations`: one per phone number, or per WhatsApp user id when the person
  hides the number. `client_id` is only set when the agent chose the client.
- `messages`: `direction` is `in`, `out` or `note`. The database keeps `status`
  from going backwards.
- `message_permissions`: every "yes" and "stop", with date and source. Agents can
  read and add entries, not change or remove them. The latest one counts. A "stop"
  from a phone number is stored for the number and for each client who has it.
- `conversation_overview` (view): conversations with their client. Without a chosen
  client it is the only one with that number. With several, `client_id` is empty
  and `client_matches` counts them.
- `client_permissions` (view): the latest answer of each client. Clients who were
  never asked are missing.

- `conversation_permissions` (view): the latest answer that counts for a
  conversation, which can come from another number than the client's own.

Whoever sends a template or a reminder must check
`client_permissions` first. Reminders are written with the function
`start_reminder`, which checks it together with the payments and recent reminders.

WhatsApp API tokens must stay in backend-only configuration. Browser and mobile
clients must never contain those secrets.
