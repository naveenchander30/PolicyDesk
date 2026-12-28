# Staff accounts: design, not built

PolicyDesk has no staff accounts. **Nobody should share a password instead**: two
people with one sign-in cannot be told apart, and one of them cannot be shut out
without the other. This note says how staff accounts can be built, and why they are
left out for now.

## What is wanted

The owner of a book of clients invites a person by email. That person signs in with
their own account, works with the owner's clients, and can do less than the owner.
The owner can shut them out at once.

## Why it is left out

Today one sentence protects everything: *a row belongs to the account that is signed
in*. It stands in the access rule of every table and storage folder, in the default
of every `owner_id`, and in most database functions. Staff accounts change that
sentence everywhere at the same time. If one place is forgotten, a staff member sees
too much, or writes rows that the owner never sees. A half-finished version is worse
than none, so it is one piece of work of its own, with nothing else in it.

It also needs decisions that only the owner of PolicyDesk can make (see below).

## Design

**Tables**

- `team_members`: `owner_id`, `member_id` (an account, one book each at first), the
  rights below, `invited_at`, `ended_at`. Only the owner reads and writes it. The
  member reads only their own row.
- `team_invites`: `owner_id`, `email`, a hash of the token, `expires_at`,
  `accepted_at`. The token is sent by email and works once, for 7 days, and only for
  an account with that confirmed email address.

**One function decides whose book it is**

`book_owner()` gives the owner of the signed-in account's active membership, or else
the account itself. It is `security definer`, `stable`, with an empty `search_path`,
and reads the table on every request. So ending a membership works at once, and not
only when the access token runs out, which a claim inside the token would mean.

- Every access rule becomes `owner_id = (select book_owner())`. The composite links
  `(id, owner_id)` stay as they are and go on keeping books apart.
- The default of `owner_id` becomes `book_owner()`. The apps never send it, so
  neither has to change for this.
- Every function that names `auth.uid()` uses `book_owner()`, and so do the folders in
  the file storage. The web app builds file paths from the signed-in account today and
  would ask for the owner's instead.
- The nightly run of instalments knows no account and stays as it is.

**Rights are extra rules, never screens alone**

A second, *restrictive* rule per table is added to the first, so that it can only take
away: `using (member_may('...'))`. The rights at first:

| Right | Without it |
|---|---|
| see commission | `insurers` can be read. Rates, expected and received commission are empty |
| delete | no deleting of clients, policies, payments or files, and no undoing of an import |
| export and import | the routes refuse. The database cannot stop somebody from copying what they may read, and the screen for the owner has to say so |
| settings | WhatsApp connection and members are always for the owner only |

The access token of WhatsApp is sealed already. `channel_secrets_for()` would go on
serving only the web server.

**Who did it**

`created_by` and `changed_by` on clients, policies, payments and messages, and
`actor_id` in `payment_history`, all filled in by the database. Without them, money
that somebody changed cannot be explained.

**Leaving**

Ending a membership keeps all records, because they belong to the owner. The person's
own account then has an empty book of its own.

## Order of work

1. `book_owner()` without any members: it always gives the account itself. All rules,
   defaults and functions use it. Every existing test must pass unchanged, which proves
   that nothing moved.
2. Members and rights, with a test per table and per function for five people: the
   owner, a member with all rights, one with none, one whose membership ended, and a
   stranger. The list of tables and functions comes from the database itself, so that a
   new table without a test fails.
3. `check-access.sql` learns the new rules, and reports any that still name `auth.uid()`.
4. Invites, on a real Supabase: another address, an expired and a used token, a person
   who has records of their own.
5. Screens, then the phone app.

## Decisions for the owner of PolicyDesk

- Which rights exist, and what a new member gets by default. Proposed: everything but
  commission, delete, export and settings.
- Whether a member may see all clients or only those given to them. The second needs a
  further rule on every table.
- Whether somebody can work for two agents. Proposed: not at first.
- Whether it costs extra, and how many members there can be.
