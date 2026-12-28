-- PolicyDesk: correcting mistakes
--
-- Run this after 004. It is safe to run more than once, and it either finishes
-- completely or changes nothing.
--
-- After this file:
--   * every change to a payment, and every deleted payment, is written down, and
--     a deleted payment can be brought back
--   * a client can be deleted with everything that belongs to them, but only
--     while that is still what the agent was shown
--   * a "stop" stays with the phone number when its client is deleted

begin;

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

  if tg_op = 'UPDATE' then
    if to_jsonb(new) is distinct from to_jsonb(old) then
      insert into public.payment_history (owner_id, policy_id, payment_id, action, before, after)
      values (new.owner_id, new.policy_id, new.id, 'changed', to_jsonb(old), to_jsonb(new));
    end if;
    return null;
  end if;

  -- When the whole policy is deleted, it is gone already and there is nothing to
  -- write down.
  if exists (select 1 from public.policies p where p.id = old.policy_id and p.owner_id = old.owner_id) then
    insert into public.payment_history (owner_id, policy_id, payment_id, action, before, reminder_logs)
    values (
      old.owner_id, old.policy_id, old.id, 'deleted', to_jsonb(old),
      (select jsonb_agg(to_jsonb(r)) from public.reminder_logs r where r.payment_id = old.id and r.owner_id = old.owner_id)
    );
  end if;
  return old;
end
$$;

create or replace trigger keep_payment_history
  after insert or update on public.payments
  for each row execute function public.keep_payment_history();

-- Before, while the reminders are still there.
create or replace trigger keep_deleted_payment
  before delete on public.payments
  for each row execute function public.keep_payment_history();

-- Puts a deleted payment back as it was, with its reminders. False means that
-- there is nothing to bring back: the payment is there again, or its policy is gone.
create or replace function public.restore_payment(p_payment_id uuid) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  gone public.payment_history;
begin
  select h.* into gone from public.payment_history h
  where h.payment_id = p_payment_id and h.owner_id = (select auth.uid()) and h.action = 'deleted'
  order by h.happened_at desc
  limit 1;
  if not found then
    return false;
  end if;

  insert into public.payments
  select (jsonb_populate_record(null::public.payments, gone.before)).*
  on conflict do nothing;
  if not found then
    return false;
  end if;

  insert into public.reminder_logs
  select l.*
  from jsonb_populate_recordset(null::public.reminder_logs, coalesce(gone.reminder_logs, '[]')) l
  where l.message_id is null or exists (select 1 from public.messages m where m.id = l.message_id)
  union all
  -- The conversation was deleted since. The reminder still counts.
  select (jsonb_populate_record(l, '{"message_id": null}')).*
  from jsonb_populate_recordset(null::public.reminder_logs, coalesce(gone.reminder_logs, '[]')) l
  where l.message_id is not null and not exists (select 1 from public.messages m where m.id = l.message_id);
  return true;
end
$$;

-- =========================================================================
-- 2. A "stop" outlives its client
--    What is recorded about a client goes away with them. If they come back later
--    under the same number, nobody would know that they had said "stop".
-- =========================================================================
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
    select old.whatsapp_phone as phone, null::text as user_id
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
language sql stable
set search_path = ''
as $$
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
  )
  from public.clients c
  left join public.policies p on p.client_id = c.id
  left join public.payments a on a.policy_id = p.id
  where c.id = p_client_id
  group by c.id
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
  public.restore_payment(uuid),
  public.keep_stop_of_deleted_client(),
  public.client_contents(uuid),
  public.delete_client(uuid, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.restore_payment(uuid),
  public.client_contents(uuid),
  public.delete_client(uuid, jsonb)
  to authenticated;

commit;
