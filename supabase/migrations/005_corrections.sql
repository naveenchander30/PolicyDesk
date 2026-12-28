-- PolicyDesk: correcting mistakes
--
-- Run this after 004. It is safe to run more than once, and it either finishes
-- completely or changes nothing.
--
-- After this file:
--   * every change to a payment, and every deleted payment, is written down, a
--     deleted payment can be brought back, and a change can be undone. That also
--     works for payments from before the rules of 003
--   * a client can be deleted with everything that belongs to them, but only
--     while that is still what the agent was shown
--   * a "stop" stays with every phone number that a client had when they are deleted

begin;

-- All of them at once and always in this order, so that this file cannot stand in
-- the way of another one that waits for the rest.
lock table public.clients, public.policies, public.payments in access exclusive mode;

-- =========================================================================
-- 1. What happened to a payment
--    Written by the database, whichever app made the change. Agents can read it,
--    and nobody can change it. It goes away together with its policy.
-- =========================================================================
create table if not exists public.payment_history (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id),
  policy_id     uuid not null,
  -- No link to payments, because a deleted payment is not there any more.
  payment_id    uuid not null,
  action        text not null check (action in ('changed', 'deleted', 'restored')),
  before        jsonb,
  after         jsonb,
  -- The reminders about a deleted payment. Without them, a payment that comes
  -- back could be reminded again too soon.
  reminder_logs jsonb,
  -- The commission that was noted for the payment before this (010).
  commission    jsonb,
  -- PolicyDesk changed it by itself, for example when the premium of its policy changed.
  is_automatic  boolean not null default false,
  happened_at   timestamptz not null default clock_timestamp(),
  constraint payment_history_policy_id_fkey foreign key (policy_id, owner_id)
    references public.policies (id, owner_id) on delete cascade
);

create index if not exists idx_payment_history_payment on public.payment_history (payment_id, happened_at desc);
create index if not exists idx_payment_history_policy  on public.payment_history (owner_id, policy_id, happened_at desc);

create or replace function public.keep_payment_history() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  noted jsonb;
  -- This trigger is the first one. Another one before it means that no agent asked for this change.
  by_itself constant boolean := pg_trigger_depth() > 1;
begin
  if tg_op = 'INSERT' then
    if exists (
      select 1 from public.payment_history h
      where h.payment_id = new.id and h.owner_id = new.owner_id and h.action = 'deleted'
    ) then
      insert into public.payment_history (owner_id, policy_id, payment_id, action, after)
      values (new.owner_id, new.policy_id, new.id, 'restored', to_jsonb(new));
    end if;
    return null;
  end if;

  -- Commission comes with 010. The insurance type goes along, because a rate can belong to it.
  if to_regclass('public.commission_expected') is not null then
    execute 'select to_jsonb(e) || jsonb_build_object(''insurance_type_id'', p.insurance_type_id)
      from public.commission_expected e join public.policies p on p.id = e.policy_id where e.payment_id = $1'
      into noted using old.id;
  end if;

  if tg_op = 'UPDATE' then
    if to_jsonb(new) is distinct from to_jsonb(old) then
      insert into public.payment_history (owner_id, policy_id, payment_id, action, before, after, commission, is_automatic)
      values (new.owner_id, new.policy_id, new.id, 'changed', to_jsonb(old), to_jsonb(new), noted, by_itself);
    end if;
    return null;
  end if;

  -- When the whole policy is deleted, it is gone already and there is nothing to
  -- write down.
  if exists (select 1 from public.policies p where p.id = old.policy_id and p.owner_id = old.owner_id) then
    insert into public.payment_history (owner_id, policy_id, payment_id, action, before, commission, is_automatic, reminder_logs)
    values (
      old.owner_id, old.policy_id, old.id, 'deleted', to_jsonb(old), noted, by_itself,
      (select jsonb_agg(to_jsonb(r)) from public.reminder_logs r where r.payment_id = old.id and r.owner_id = old.owner_id)
    );
  end if;
  return old;
end
$$;

-- Triggers run in the order of their names. This one has to come before the one
-- that changes the commission (010).
create or replace trigger keep_payment_history
  after insert or update on public.payments
  for each row execute function public.keep_payment_history();

-- Before, while the reminders are still there.
create or replace trigger keep_deleted_payment
  before delete on public.payments
  for each row execute function public.keep_payment_history();

-- Some payments are older than the rules of 003 and break them: marked as paid,
-- without the day it was paid. They may stay, and may come back as they were. Only
-- the two functions below can set this mark. Whoever changes such a payment has to
-- follow the rules again.
alter table public.payments add column if not exists is_from_before boolean not null default false;

create or replace function public.check_mark_from_before() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.is_from_before := false;
  end if;
  return new;
end
$$;

create or replace trigger check_mark_from_before
  before insert or update on public.payments
  for each row when (new.is_from_before)
  execute function public.check_mark_from_before();

alter table public.payments
  drop constraint if exists payments_amount_due_positive,
  drop constraint if exists payments_amount_paid_not_negative,
  drop constraint if exists payments_paid_has_amount_and_date,
  drop constraint if exists payments_dates_are_real;

alter table public.payments
  add constraint payments_amount_due_positive
    check (is_from_before or (amount_due > 0 and amount_due <> 'NaN')) not valid,
  add constraint payments_amount_paid_not_negative
    check (is_from_before or (amount_paid >= 0 and amount_paid <> 'NaN')) not valid,
  add constraint payments_paid_has_amount_and_date
    check (is_from_before or (status <> 'paid' or (coalesce(amount_paid, 0) > 0 and paid_on is not null))) not valid,
  add constraint payments_dates_are_real
    check (is_from_before or (isfinite(due_date) and isfinite(paid_on))) not valid;

-- Puts a deleted payment back as it was, with its reminders. False means that
-- there is nothing to bring back: the payment is there again, or its policy is gone.
-- It runs with the rights of the owner of the tables, for the mark above. So it looks
-- only at what the database itself wrote down about payments of this agent.
create or replace function public.restore_payment(p_payment_id uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  agent constant uuid := auth.uid();
  gone public.payment_history;
begin
  select h.* into gone from public.payment_history h
  where h.payment_id = p_payment_id and h.owner_id = agent and h.action = 'deleted'
  order by h.happened_at desc
  limit 1;
  if not found then
    return false;
  end if;

  begin
    insert into public.payments
    select (jsonb_populate_record(null::public.payments, gone.before || '{"is_from_before": false}')).*
    on conflict do nothing;
  exception when check_violation then
    -- It was like this before the rules.
    insert into public.payments
    select (jsonb_populate_record(null::public.payments, gone.before || '{"is_from_before": true}')).*
    on conflict do nothing;
  end;
  if not found then
    return false;
  end if;

  insert into public.reminder_logs
  -- When the conversation was deleted since, the reminder still counts.
  select (jsonb_populate_record(l, case
    when exists (select 1 from public.messages m where m.id = l.message_id and m.owner_id = agent) then '{}' else '{"message_id": null}'
  end::jsonb)).*
  from jsonb_populate_recordset(null::public.reminder_logs, coalesce(gone.reminder_logs, '[]')) l;
  return true;
end
$$;

-- What an agent can correct in a payment.
create or replace function public.payment_facts(p_payment jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'amount_due', p_payment -> 'amount_due', 'due_date', p_payment -> 'due_date', 'status', p_payment -> 'status',
    'amount_paid', p_payment -> 'amount_paid', 'paid_on', p_payment -> 'paid_on'
  )
$$;

-- Takes the last change of a payment back, while the payment is still as p_seen
-- says. False means that it is not, and nothing was changed. It has the same rights as
-- restore_payment, for the same reason.
create or replace function public.undo_payment_change(p_payment_id uuid, p_seen jsonb) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  now_there public.payments;
  last_change public.payment_history;
  earlier public.payments;
begin
  select a.* into now_there from public.payments a
  where a.id = p_payment_id and a.owner_id = (select auth.uid())
  for update;
  select h.* into last_change from public.payment_history h
  where h.payment_id = now_there.id and h.owner_id = now_there.owner_id
  order by h.happened_at desc
  limit 1;
  if last_change.action is distinct from 'changed'
    or public.payment_facts(to_jsonb(now_there)) <> public.payment_facts(p_seen)
    or public.payment_facts(to_jsonb(now_there)) <> public.payment_facts(last_change.after)
  then
    return false;
  end if;

  earlier := jsonb_populate_record(now_there, public.payment_facts(last_change.before) || '{"is_from_before": false}');
  begin
    update public.payments a
    set (amount_due, due_date, status, amount_paid, paid_on, is_from_before)
      = (earlier.amount_due, earlier.due_date, earlier.status, earlier.amount_paid, earlier.paid_on, false)
    where a.id = now_there.id;
  exception when check_violation then
    update public.payments a
    set (amount_due, due_date, status, amount_paid, paid_on, is_from_before)
      = (earlier.amount_due, earlier.due_date, earlier.status, earlier.amount_paid, earlier.paid_on, true)
    where a.id = now_there.id;
  end;
  return true;
end
$$;

-- =========================================================================
-- 2. A "stop" outlives its client
--    What is recorded about a client goes away with them. If they come back later
--    under one of their numbers, nobody would know that they had said "stop".
-- =========================================================================

-- Kept by the database.
alter table public.clients add column if not exists former_phones text[] not null default '{}';

-- Every number in a text like "98765 43210 / 98450 12345". WhatsApp cannot use such a
-- text, but the person has these numbers.
create or replace function public.whatsapp_numbers(p_typed text) returns text[]
language sql immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct n.number) filter (where n.number is not null), '{}')
  from (
    select public.whatsapp_number(part) as number
    from unnest(p_typed || regexp_split_to_array(lower(p_typed), '[/,;|&]+|\s+(or|and)\s+|\s{2,}|[\n\r]+')) part
  ) n
$$;

create or replace function public.keep_former_phone() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.former_phones := array(
    select distinct number from unnest(old.former_phones || public.whatsapp_numbers(old.phone)) number order by number
  );
  return new;
end
$$;

create or replace trigger keep_former_phone
  before update of phone on public.clients
  for each row when (new.phone is distinct from old.phone)
  execute function public.keep_former_phone();

create or replace function public.keep_stop_of_deleted_client() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  latest public.client_permissions;
begin
  select p.* into latest from public.client_permissions p
  where p.client_id = old.id and p.owner_id = old.owner_id;
  if latest.allowed is not false then
    return old;
  end if;

  -- Only that they said stop, and when. The note may say more about the person.
  insert into public.message_permissions (owner_id, contact_phone, contact_user_id, allowed, source, recorded_at)
  select distinct old.owner_id, contact.phone, contact.user_id, false, latest.source, latest.recorded_at
  from (
    select number as phone, null::text as user_id from unnest(public.whatsapp_numbers(old.phone)) number
    union
    -- A number that another client has by now says nothing about them.
    select number, null from unnest(old.former_phones) number
    where not exists (
      select 1 from public.clients k where k.owner_id = old.owner_id and k.id <> old.id and k.whatsapp_phone = number
    )
    union
    select c.contact_phone, c.contact_user_id from public.conversations c
    where c.client_id = old.id and c.owner_id = old.owner_id
  ) contact
  where (contact.phone is not null or contact.user_id is not null)
    and not exists (
      select 1 from public.message_permissions p
      where p.owner_id = old.owner_id and p.client_id is null and not p.allowed and p.recorded_at >= latest.recorded_at
        and (p.contact_phone = contact.phone or p.contact_user_id = contact.user_id)
    );
  return old;
end
$$;

create or replace trigger keep_stop_of_deleted_client
  before delete on public.clients
  for each row execute function public.keep_stop_of_deleted_client();

-- =========================================================================
-- 3. Deleting a client with everything that belongs to them
-- =========================================================================

-- What would go, for the agent to look at first. Empty when there is no such client.
create or replace function public.client_contents(p_client_id uuid) returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  contents jsonb;
  files bigint := 0;
begin
  select jsonb_build_object(
    'policies', (select count(*) from public.policies p where p.client_id = c.id),
    'payments', count(a.id),
    'unpaid', count(a.id) filter (where a.status <> 'paid'),
    'owed', coalesce(sum(greatest(coalesce(a.amount_due, 0) - coalesce(a.amount_paid, 0), 0)) filter (where a.status <> 'paid'), 0),
    'received', coalesce(sum(a.amount_paid) filter (where a.status = 'paid'), 0),
    'reminders', (
      select count(*) from public.reminder_logs r
      join public.payments a2 on a2.id = r.payment_id
      join public.policies p2 on p2.id = a2.policy_id
      where p2.client_id = c.id
    ),
    'permissions', (select count(*) from public.message_permissions m where m.client_id = c.id)
  ) into contents
  from public.clients c
  left join public.policies p on p.client_id = c.id
  left join public.payments a on a.policy_id = p.id
  where c.id = p_client_id
  group by c.id;

  -- Policy documents come with 012.
  if to_regclass('public.policy_files') is not null then
    execute 'select count(*) from public.policy_files f join public.policies p on p.id = f.policy_id
      where p.client_id = $1 and f.size is not null' into files using p_client_id;
  end if;
  return contents || jsonb_build_object('files', files);
end
$$;

-- Deletes the client only while everything is still as it was shown. Otherwise it
-- returns what there is now, and nothing is deleted. Empty means deleted.
create or replace function public.delete_client(p_client_id uuid, p_seen jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  current_contents jsonb;
begin
  -- Nothing can be added to these rows while they are held.
  perform 1 from public.clients c where c.id = p_client_id for update;
  if not found then
    raise exception 'This client does not exist any more.' using errcode = 'P0002';
  end if;
  perform 1 from public.policies p where p.client_id = p_client_id order by p.id for update;
  perform 1 from public.payments a join public.policies p on p.id = a.policy_id
    where p.client_id = p_client_id order by a.id for update of a;

  current_contents := public.client_contents(p_client_id);
  if current_contents is distinct from p_seen then
    return current_contents;
  end if;
  delete from public.clients c where c.id = p_client_id;
  return null;
end
$$;

-- =========================================================================
-- 4. Access rules, as in 002
-- =========================================================================
alter table public.payment_history enable row level security;

drop policy if exists "Agents read only their own payment history" on public.payment_history;
create policy "Agents read only their own payment history" on public.payment_history
  for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on table public.payment_history from public, anon, authenticated;
grant select on table public.payment_history to authenticated;

revoke all on function
  public.keep_payment_history(),
  public.check_mark_from_before(),
  public.restore_payment(uuid),
  public.payment_facts(jsonb),
  public.undo_payment_change(uuid, jsonb),
  public.whatsapp_numbers(text),
  public.keep_former_phone(),
  public.keep_stop_of_deleted_client(),
  public.client_contents(uuid),
  public.delete_client(uuid, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.restore_payment(uuid),
  public.payment_facts(jsonb),
  public.undo_payment_change(uuid, jsonb),
  public.whatsapp_numbers(text),
  public.client_contents(uuid),
  public.delete_client(uuid, jsonb)
  to authenticated;

commit;
