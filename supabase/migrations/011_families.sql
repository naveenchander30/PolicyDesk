-- PolicyDesk: families
--
-- Run this after 010. It is safe to run more than once, and it either finishes
-- completely or changes nothing.
--
-- After this file, clients can be put together as a family with one of them as the
-- contact, who can be told about the payments of all.

begin;

-- All of them at once and always in this order, so that this file cannot stand in
-- the way of another one that waits for the rest.
lock table public.clients in access exclusive mode;

create table if not exists public.families (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null default auth.uid() references auth.users (id),
  name              text not null check (btrim(name) <> ''),
  -- One of its members. Empty until the agent chooses one.
  contact_client_id uuid,
  created_at        timestamptz not null default now(),
  unique (id, owner_id),
  constraint families_contact_client_id_fkey foreign key (contact_client_id, owner_id)
    references public.clients (id, owner_id) on delete set null (contact_client_id)
);
create index if not exists idx_families_owner   on public.families (owner_id);
create index if not exists idx_families_contact on public.families (contact_client_id);

alter table public.clients add column if not exists family_id uuid;
alter table public.clients drop constraint if exists clients_family_id_fkey;
alter table public.clients add constraint clients_family_id_fkey
  foreign key (family_id, owner_id) references public.families (id, owner_id) on delete set null (family_id);
create index if not exists idx_clients_family on public.clients (family_id) where family_id is not null;

-- What a family owes must not be told to somebody who does not belong to it.
create or replace function public.check_family_contact() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.contact_client_id is not null and not exists (
    select 1 from public.clients c where c.id = new.contact_client_id and c.family_id = new.id
  ) then
    raise exception 'The contact has to be a member of the family.' using errcode = '23514';
  end if;
  return new;
end
$$;

create or replace trigger check_family_contact
  before insert or update of contact_client_id on public.families
  for each row when (new.contact_client_id is not null)
  execute function public.check_family_contact();

-- Whoever leaves is no longer the contact, and a family without members goes away.
create or replace function public.leave_family() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.families f set contact_client_id = null where f.id = old.family_id and f.contact_client_id = old.id;
  delete from public.families f
  where f.id = old.family_id and not exists (select 1 from public.clients c where c.family_id = f.id);
  return null;
end
$$;

create or replace trigger leave_family
  after update of family_id on public.clients
  for each row when (old.family_id is not null and new.family_id is distinct from old.family_id)
  execute function public.leave_family();

create or replace trigger leave_family_when_deleted
  after delete on public.clients
  for each row when (old.family_id is not null)
  execute function public.leave_family();

-- Unpaid premiums that are due between two days, for lists and for messages. With
-- p_with_overdue also everything older.
create or replace function public.due_list(p_from date, p_until date, p_with_overdue boolean default false)
returns table (
  payment_id uuid, due_date date, owed numeric, policy_id uuid, policy_number text, vehicle_number text, insurance_type text,
  client_id uuid, client_name text, client_phone text, family_id uuid, family_name text, contact_id uuid, contact_name text, contact_phone text
)
language sql stable
set search_path = ''
as $$
  select a.id, a.due_date, greatest(coalesce(a.amount_due, 0) - coalesce(a.amount_paid, 0), 0),
    p.id, p.policy_number, p.vehicle_number, t.name,
    c.id, c.name, c.phone, f.id, f.name, k.id, k.name, k.phone
  from public.payments a
  join public.policies p on p.id = a.policy_id
  join public.insurance_types t on t.id = p.insurance_type_id
  join public.clients c on c.id = p.client_id
  left join public.families f on f.id = c.family_id
  left join public.clients k on k.id = f.contact_client_id
  where a.owner_id = (select auth.uid()) and a.status <> 'paid'
    and a.due_date <= p_until and (p_with_overdue or a.due_date >= p_from)
  order by a.due_date, c.name, a.id
$$;

alter table public.families enable row level security;
drop policy if exists "Agents use only their own families" on public.families;
create policy "Agents use only their own families" on public.families
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on table public.families from public, anon, authenticated;
grant select, insert, update, delete on table public.families to authenticated;

revoke all on function
  public.check_family_contact(), public.leave_family(), public.due_list(date, date, boolean)
  from public, anon, authenticated;
grant execute on function public.due_list(date, date, boolean) to authenticated;

commit;
