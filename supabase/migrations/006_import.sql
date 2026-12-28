-- PolicyDesk: importing spreadsheets
--
-- Run this after 005. It is safe to run more than once, and it either finishes
-- completely or changes nothing.
--
-- After this file:
--   * an import writes everything or nothing, and only while PolicyDesk still has
--     what the preview was worked out from
--   * a whole import can be taken back
--   * a policy can also be paid half-yearly or once

begin;

-- All of them at once and always in this order, so that this file cannot stand in
-- the way of another one that waits for the rest.
lock table public.clients, public.insurance_types, public.policies, public.payments in access exclusive mode;

-- =========================================================================
-- 1. More ways to pay a premium
-- =========================================================================
alter table public.policies drop constraint if exists policies_frequency_check;
alter table public.policies add constraint policies_frequency_check
  check (frequency in ('monthly', 'quarterly', 'half_yearly', 'yearly', 'single'));

-- =========================================================================
-- 2. Imports, and which records came with each
-- =========================================================================
create table if not exists public.imports (
  -- Chosen by the web app, so that a second click cannot import twice.
  id         uuid primary key,
  owner_id   uuid not null default auth.uid() references auth.users (id),
  file_name  text not null,
  -- How many records of each kind were added.
  added      jsonb not null default '{}',
  created_at timestamptz not null default now(),
  undone_at  timestamptz,
  unique (id, owner_id)
);

alter table public.insurance_types add column if not exists import_id uuid;
alter table public.clients         add column if not exists import_id uuid;
alter table public.policies        add column if not exists import_id uuid;
alter table public.payments        add column if not exists import_id uuid;

-- When an agent last changed something, so that taking back an import cannot
-- quietly throw away later work. For payments there is payment_history.
alter table public.clients  add column if not exists changed_at timestamptz;
alter table public.policies add column if not exists changed_at timestamptz;

alter table public.insurance_types drop constraint if exists insurance_types_import_id_fkey;
alter table public.clients         drop constraint if exists clients_import_id_fkey;
alter table public.policies        drop constraint if exists policies_import_id_fkey;
alter table public.payments        drop constraint if exists payments_import_id_fkey;

alter table public.insurance_types add constraint insurance_types_import_id_fkey
  foreign key (import_id, owner_id) references public.imports (id, owner_id) on delete set null (import_id);
alter table public.clients add constraint clients_import_id_fkey
  foreign key (import_id, owner_id) references public.imports (id, owner_id) on delete set null (import_id);
alter table public.policies add constraint policies_import_id_fkey
  foreign key (import_id, owner_id) references public.imports (id, owner_id) on delete set null (import_id);
alter table public.payments add constraint payments_import_id_fkey
  foreign key (import_id, owner_id) references public.imports (id, owner_id) on delete set null (import_id);

create index if not exists idx_imports_owner          on public.imports (owner_id, created_at desc);
create index if not exists idx_insurance_types_import on public.insurance_types (import_id) where import_id is not null;
create index if not exists idx_clients_import         on public.clients (import_id) where import_id is not null;
create index if not exists idx_policies_import        on public.policies (import_id) where import_id is not null;
create index if not exists idx_payments_import        on public.payments (import_id) where import_id is not null;

create or replace function public.note_change() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Columns that the database keeps by itself, and whether payments are created, which is no detail of the
  -- policy that could be lost. Generated ones are still empty here.
  own_work constant text[] := array[
    'changed_at', 'import_id', 'due_day', 'instalments_from', 'missed_from', 'auto_instalments', 'former_phones',
    'whatsapp_phone', 'search_text'
  ];
begin
  -- A change that another trigger makes follows from something else, and is not the agent's own.
  if pg_trigger_depth() = 1 and to_jsonb(new) - own_work is distinct from to_jsonb(old) - own_work then
    new.changed_at := clock_timestamp();
  end if;
  return new;
end
$$;

create or replace trigger note_change
  before update on public.clients
  for each row execute function public.note_change();

create or replace trigger note_change
  before update on public.policies
  for each row execute function public.note_change();

-- =========================================================================
-- 3. Importing
-- =========================================================================

-- Changes whenever a record is added or deleted. The preview remembers it, and
-- the import only runs while it is still the same.
create or replace function public.book_state() returns text
language sql stable
set search_path = ''
as $$
  select concat_ws(' ',
    (select count(*) || '/' || coalesce(max(created_at)::text, '') from public.clients where owner_id = (select auth.uid())),
    (select count(*) || '/' || coalesce(max(created_at)::text, '') from public.insurance_types where owner_id = (select auth.uid())),
    (select count(*) || '/' || coalesce(max(created_at)::text, '') from public.policies where owner_id = (select auth.uid())),
    (select count(*) || '/' || coalesce(max(created_at)::text, '') from public.payments where owner_id = (select auth.uid()))
  )
$$;

-- Adds the records of one table. Only columns that the records name are written,
-- so the others keep their defaults.
create or replace function public.insert_imported(p_table text, p_records jsonb, p_import uuid) returns integer
language plpgsql
set search_path = ''
as $$
declare
  columns text;
  added integer;
begin
  if p_table not in ('insurers', 'insurance_types', 'clients', 'policies', 'payments') then
    raise exception 'Records of this kind cannot be imported.';
  end if;
  if coalesce(jsonb_array_length(p_records), 0) = 0 then
    return 0;
  end if;

  select string_agg(quote_ident(a.attname), ', ') into columns
  from pg_catalog.pg_attribute a
  where a.attrelid = ('public.' || p_table)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and a.attname not in ('owner_id', 'import_id', 'created_at', 'changed_at')
    and p_records -> 0 ? a.attname;

  execute format(
    'insert into public.%1$I (%2$s, import_id) select %2$s, $2 from jsonb_populate_recordset(null::public.%1$I, $1)',
    p_table, columns
  ) using p_records, p_import;
  get diagnostics added = row_count;
  return added;
end
$$;

-- Writes a whole import or nothing. Answers with what was added, or with null when
-- PolicyDesk is not as it was for the preview. The same id a second time adds
-- nothing and gives the first answer again. When that import was taken back since, the
-- answer is null as well.
create or replace function public.run_import(p_id uuid, p_state text, p_file_name text, p_records jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  agent uuid := auth.uid();
  result jsonb;
  is_undone boolean;
begin
  -- One import at a time for each agent.
  perform pg_advisory_xact_lock(hashtextextended('import ' || agent, 0));

  select i.added, i.undone_at is not null into result, is_undone from public.imports i where i.id = p_id;
  if found then
    return case when not is_undone then result end;
  end if;
  if public.book_state() is distinct from p_state then
    return null;
  end if;

  insert into public.imports (id, file_name) values (p_id, left(p_file_name, 200));
  result := jsonb_build_object(
    -- That table comes with 010.
    'insurers',        public.insert_imported('insurers', p_records -> 'insurers', p_id),
    'insurance_types', public.insert_imported('insurance_types', p_records -> 'insurance_types', p_id),
    'clients',         public.insert_imported('clients', p_records -> 'clients', p_id),
    'policies',        public.insert_imported('policies', p_records -> 'policies', p_id),
    'payments',        public.insert_imported('payments', p_records -> 'payments', p_id)
  );
  update public.imports set added = result where id = p_id;
  return result;
end
$$;

-- =========================================================================
-- 4. Taking an import back
-- =========================================================================

-- What was done with the imported records since. It would be lost as well.
create or replace function public.work_since_import(p_id uuid) returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare
  work jsonb;
  rates bigint := 0;
begin
  select jsonb_build_object(
    'changed_clients', (select count(*) from public.clients c where c.import_id = p_id and c.changed_at is not null),
    'changed_policies', (select count(*) from public.policies p where p.import_id = p_id and p.changed_at is not null),
    'changed_payments', (
      select count(*) from public.payments a
      where a.import_id = p_id
        and exists (select 1 from public.payment_history h where h.payment_id = a.id and not h.is_automatic)
    ),
    'added_policies', (
      select count(*) from public.policies p join public.clients c on c.id = p.client_id
      where c.import_id = p_id and p.import_id is distinct from p_id
    ),
    'added_payments', (
      select count(*) from public.payments a
      join public.policies p on p.id = a.policy_id
      join public.clients c on c.id = p.client_id
      where (p.import_id = p_id or c.import_id = p_id) and a.import_id is distinct from p_id
        -- Instalments that the database created by itself (007) are nobody's work until somebody changes one.
        and (
          to_jsonb(a) ->> 'instalment_on' is null
          or exists (select 1 from public.payment_history h where h.payment_id = a.id and not h.is_automatic)
        )
    ),
    'reminders', (
      select count(*) from public.reminder_logs r
      join public.payments a on a.id = r.payment_id
      join public.policies p on p.id = a.policy_id
      join public.clients c on c.id = p.client_id
      where p_id in (a.import_id, p.import_id, c.import_id)
    ),
    'permissions', (
      select count(*) from public.message_permissions m join public.clients c on c.id = m.client_id where c.import_id = p_id
    )
  ) into work;

  -- Commission comes with 010. A rate goes away with its policy, and with its type of insurance unless
  -- another policy keeps that type.
  if to_regclass('public.commission_rates') is not null then
    execute $count$
      with going as (
        select p.id from public.policies p join public.clients c on c.id = p.client_id where $1 in (p.import_id, c.import_id)
      )
      select count(*) from public.commission_rates r
      where r.policy_id in (select g.id from going g)
        or r.insurance_type_id in (
          select t.id from public.insurance_types t
          where t.import_id = $1 and not exists (
            select 1 from public.policies p where p.insurance_type_id = t.id and p.id not in (select g.id from going g)
          )
        )
    $count$ into rates using p_id;
  end if;
  return work || jsonb_build_object('commission_rates', rates);
end
$$;

-- Deletes everything that an import added. When there is later work on it, nothing
-- is deleted and the answer says what that is. The agent can then accept to lose
-- exactly that. Null means that the import is taken back.
create or replace function public.undo_import(p_id uuid, p_accept jsonb default null) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  work jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('import ' || auth.uid(), 0));
  perform 1 from public.imports i where i.id = p_id and i.undone_at is null for update;
  if not found then
    raise exception 'This import does not exist or was already undone.' using errcode = 'P0002';
  end if;

  perform 1 from public.clients c where c.import_id = p_id order by c.id for update;
  perform 1 from public.policies p where p.import_id = p_id order by p.id for update;
  perform 1 from public.payments a where a.import_id = p_id order by a.id for update;
  work := public.work_since_import(p_id);
  if work is distinct from p_accept and exists (select 1 from jsonb_each_text(work) w where w.value <> '0') then
    return work;
  end if;

  delete from public.payments a where a.import_id = p_id;
  delete from public.policies p where p.import_id = p_id;
  delete from public.clients c where c.import_id = p_id;
  -- A type that other policies use by now stays.
  delete from public.insurance_types t
  where t.import_id = p_id and not exists (select 1 from public.policies p where p.insurance_type_id = t.id);
  if to_regclass('public.insurers') is not null then
    delete from public.insurers i
    where i.import_id = p_id
      and not exists (select 1 from public.policies p where p.insurer_id = i.id)
      and not exists (select 1 from public.commission_rates r where r.insurer_id = i.id)
      and not exists (select 1 from public.commission_received r where r.insurer_id = i.id);
  end if;
  update public.imports set undone_at = now() where id = p_id;
  return null;
end
$$;

-- =========================================================================
-- 5. Access rules, as in 002
-- =========================================================================
alter table public.imports enable row level security;

drop policy if exists "Agents use only their own imports" on public.imports;
create policy "Agents use only their own imports" on public.imports
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

revoke all on table public.imports from public, anon, authenticated;
grant select, insert, update, delete on table public.imports to authenticated;

revoke all on function
  public.note_change(),
  public.book_state(),
  public.insert_imported(text, jsonb, uuid),
  public.run_import(uuid, text, text, jsonb),
  public.work_since_import(uuid),
  public.undo_import(uuid, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.book_state(),
  public.insert_imported(text, jsonb, uuid),
  public.run_import(uuid, text, text, jsonb),
  public.work_since_import(uuid),
  public.undo_import(uuid, jsonb)
  to authenticated;

commit;
