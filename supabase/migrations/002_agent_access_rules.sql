-- PolicyDesk: each agent can reach only their own records
--
-- The first migration created the tables without any access rules. On projects
-- where Supabase exposes new tables automatically, anyone holding the public key
-- could read, change and delete every client. That key is not a secret: it ships
-- inside the web page and the phone app.
--
-- After this file:
--   * every row belongs to the agent who created it (owner_id)
--   * an agent can only see, add, change or delete their own rows
--   * nobody can reach these tables without signing in
--
-- The apps do not send owner_id. The database fills it in from the signed-in user.
--
-- This file is safe to run more than once. It runs as one transaction, so it
-- either finishes completely or changes nothing.
--
-- IF YOU ALREADY HAVE RECORDS
--   With one user account, that account becomes the owner of every existing row.
--   With several accounts it stops, because it cannot know whose the rows are.
--   Add this line above everything else, with the right email, and run it again:
--
--     set policydesk.owner_email = 'agent@example.com';

begin;

-- =========================================================================
-- 1. Give every row an owner
--    An account that still owns records cannot be deleted, so removing a login
--    can never silently erase a client book.
-- =========================================================================
alter table public.clients         add column if not exists owner_id uuid references auth.users (id);
alter table public.insurance_types add column if not exists owner_id uuid references auth.users (id);
alter table public.policies        add column if not exists owner_id uuid references auth.users (id);
alter table public.payments        add column if not exists owner_id uuid references auth.users (id);
alter table public.reminder_logs   add column if not exists owner_id uuid references auth.users (id);

do $$
declare
  owner_email text := nullif(trim(current_setting('policydesk.owner_email', true)), '');
  ownerless   bigint;
  accounts    bigint;
  new_owner   uuid;
begin
  select (select count(*) from public.clients         where owner_id is null)
       + (select count(*) from public.insurance_types where owner_id is null)
       + (select count(*) from public.policies        where owner_id is null)
       + (select count(*) from public.payments        where owner_id is null)
       + (select count(*) from public.reminder_logs   where owner_id is null)
    into ownerless;

  if ownerless = 0 then
    return;
  end if;

  if owner_email is not null then
    select id into new_owner from auth.users where lower(email) = lower(owner_email);

    if new_owner is null then
      raise exception 'No user account has the email "%". Nothing was changed.', owner_email
        using hint = 'Check the spelling in Authentication > Users.';
    end if;
  else
    select count(*) into accounts from auth.users;

    if accounts <> 1 then
      raise exception 'There are % existing records and % user accounts, so their owner is unclear. Nothing was changed.',
        ownerless, accounts
        using hint = 'Add this line at the very top, with the right email, and run the file again: '
                  || 'set policydesk.owner_email = ''agent@example.com'';';
    end if;

    select id into new_owner from auth.users;
  end if;

  update public.clients         set owner_id = new_owner where owner_id is null;
  update public.insurance_types set owner_id = new_owner where owner_id is null;
  update public.policies        set owner_id = new_owner where owner_id is null;
  update public.payments        set owner_id = new_owner where owner_id is null;
  update public.reminder_logs   set owner_id = new_owner where owner_id is null;
end
$$;

alter table public.clients
  alter column owner_id set default auth.uid(),
  alter column owner_id set not null;
alter table public.insurance_types
  alter column owner_id set default auth.uid(),
  alter column owner_id set not null;
alter table public.policies
  alter column owner_id set default auth.uid(),
  alter column owner_id set not null;
alter table public.payments
  alter column owner_id set default auth.uid(),
  alter column owner_id set not null;
alter table public.reminder_logs
  alter column owner_id set default auth.uid(),
  alter column owner_id set not null;

-- =========================================================================
-- 2. A record can only point at records with the same owner
--    Foreign keys ignore access rules. With a key on the id alone, an agent
--    could attach a policy to another agent's client. The old keys are dropped
--    first: with two keys between the same tables, the API can no longer tell
--    which one to follow and queries such as clients(name) fail.
-- =========================================================================
do $$
declare
  old_key record;
begin
  for old_key in
    select conname, conrelid::regclass as table_name
    from pg_constraint
    where contype = 'f'
      -- Later migrations add other links between these tables, which stay.
      and exists (
        select 1 from pg_attribute a
        where a.attrelid = conrelid and a.attnum = any (conkey)
          and a.attname in ('client_id', 'insurance_type_id', 'policy_id', 'payment_id')
      )
      and conrelid in (
        'public.policies'::regclass,
        'public.payments'::regclass,
        'public.reminder_logs'::regclass
      )
      and confrelid in (
        'public.clients'::regclass,
        'public.insurance_types'::regclass,
        'public.policies'::regclass,
        'public.payments'::regclass
      )
  loop
    execute format('alter table %s drop constraint %I', old_key.table_name, old_key.conname);
  end loop;
end
$$;

create unique index if not exists clients_id_owner_key         on public.clients (id, owner_id);
create unique index if not exists insurance_types_id_owner_key on public.insurance_types (id, owner_id);
create unique index if not exists policies_id_owner_key        on public.policies (id, owner_id);
create unique index if not exists payments_id_owner_key        on public.payments (id, owner_id);

alter table public.policies
  add constraint policies_client_id_fkey
    foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete cascade,
  add constraint policies_insurance_type_id_fkey
    foreign key (insurance_type_id, owner_id) references public.insurance_types (id, owner_id);

alter table public.payments
  add constraint payments_policy_id_fkey
    foreign key (policy_id, owner_id) references public.policies (id, owner_id) on delete cascade;

alter table public.reminder_logs
  add constraint reminder_logs_payment_id_fkey
    foreign key (payment_id, owner_id) references public.payments (id, owner_id) on delete cascade;

-- The access rules below filter every query by owner.
create index if not exists idx_clients_owner         on public.clients (owner_id);
create index if not exists idx_insurance_types_owner on public.insurance_types (owner_id);
create index if not exists idx_policies_owner        on public.policies (owner_id);
create index if not exists idx_payments_owner_due    on public.payments (owner_id, due_date);
create index if not exists idx_reminder_logs_owner   on public.reminder_logs (owner_id);

-- =========================================================================
-- 3. Access rules
--    Postgres allows a row if any one rule allows it, so a single loose rule
--    left over from earlier would undo the rest. Older rules on these five
--    tables are therefore removed first.
-- =========================================================================
do $$
declare
  old_rule record;
begin
  for old_rule in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('clients', 'insurance_types', 'policies', 'payments', 'reminder_logs')
  loop
    execute format('drop policy %I on public.%I', old_rule.policyname, old_rule.tablename);
  end loop;
end
$$;

alter table public.clients         enable row level security;
alter table public.insurance_types enable row level security;
alter table public.policies        enable row level security;
alter table public.payments        enable row level security;
alter table public.reminder_logs   enable row level security;

create policy "Agents use only their own clients" on public.clients
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Agents use only their own insurance types" on public.insurance_types
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Agents use only their own policies" on public.policies
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Agents use only their own payments" on public.payments
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Agents use only their own reminder logs" on public.reminder_logs
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- =========================================================================
-- 4. Who may use the tables at all
--    Newer Supabase projects grant nothing by default, so signed-in agents need
--    this. Older ones grant everything to everyone, so take that back first.
-- =========================================================================
revoke all on table
  public.clients, public.insurance_types, public.policies, public.payments, public.reminder_logs
  from public, anon, authenticated;

grant select, insert, update, delete on table
  public.clients, public.insurance_types, public.policies, public.payments, public.reminder_logs
  to authenticated;

commit;
