-- PolicyDesk: policy documents
--
-- Run this after 011. It is safe to run more than once, and it either finishes
-- completely or changes nothing.
--
-- After this file, PDF files can be kept with a policy, in a private folder per
-- agent. A file goes away with its policy, also when the client is deleted.

begin;

create table if not exists public.policy_files (
  -- The file is stored as "<owner_id>/<id>".
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id),
  policy_id  uuid not null,
  file_name  text not null check (btrim(file_name) <> '' and length(file_name) <= 200),
  -- Bytes. Empty until the file has arrived and was checked.
  size       integer check (size > 0),
  created_at timestamptz not null default now(),
  constraint policy_files_policy_id_fkey foreign key (policy_id, owner_id)
    references public.policies (id, owner_id) on delete cascade
);
create index if not exists idx_policy_files_policy on public.policy_files (policy_id);
create index if not exists idx_policy_files_owner  on public.policy_files (owner_id, created_at);

-- Files that nothing points at any more. The database cannot delete them from the
-- folder itself, so the web app does, and tries again until it worked.
create table if not exists public.removed_files (
  id         uuid not null,
  owner_id   uuid not null references auth.users (id),
  removed_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create or replace function public.note_removed_file() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.removed_files (id, owner_id) values (old.id, old.owner_id) on conflict do nothing;
  return null;
end
$$;

create or replace trigger note_removed_file
  after delete on public.policy_files
  for each row execute function public.note_removed_file();

-- A document is work on the policy. Taking back an import asks before it is lost.
create or replace function public.note_added_file() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.policies p set changed_at = clock_timestamp() where p.id = new.policy_id;
  return null;
end
$$;

create or replace trigger note_added_file
  after insert on public.policy_files
  for each row execute function public.note_added_file();

-- As in 005, and the documents are named as well.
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
    'permissions', (select count(*) from public.message_permissions m where m.client_id = c.id),
    'files', (
      select count(*) from public.policy_files f join public.policies p3 on p3.id = f.policy_id
      where p3.client_id = c.id and f.size is not null
    )
  )
  from public.clients c
  left join public.policies p on p.client_id = c.id
  left join public.payments a on a.policy_id = p.id
  where c.id = p_client_id
  group by c.id
$$;

do $$
declare
  t text;
begin
  foreach t in array array['policy_files', 'removed_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Agents use only their own %s" on public.%I', replace(t, '_', ' '), t);
    execute format(
      'create policy "Agents use only their own %s" on public.%I for all to authenticated
         using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
      replace(t, '_', ' '), t
    );
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  end loop;
end
$$;

revoke all on function public.note_removed_file(), public.note_added_file(), public.client_contents(uuid)
  from public, anon, authenticated;
grant execute on function public.client_contents(uuid) to authenticated;

-- The folder. Size and type are the same as in src/features/policies/policy-files.ts.
do $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'This project has no Storage. Policy documents cannot be saved then.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('policy-files', 'policy-files', false, 10485760, array['application/pdf'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists "Agents use only their own policy files" on storage.objects;
  create policy "Agents use only their own policy files" on storage.objects
    for all to authenticated
    using (bucket_id = 'policy-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'policy-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
end
$$;

commit;
