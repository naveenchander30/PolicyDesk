-- Who can reach PolicyDesk's data right now?
--
-- Paste this into Supabase > SQL Editor and run it. It only reads; it changes
-- nothing. Run it before the migrations to see whether a live project is exposed,
-- and again afterwards: every line should then say PROTECTED, except
-- channel_secrets, which should say SEALED.
--
-- It lists the tables and views, then the functions, then the folders for files.
-- An access rule counts only when its text is exactly the one from the
-- migrations, because a rule that merely looks similar can let everyone in.

with rule_text as (
  select
    '(owner_id = ( SELECT auth.uid() AS uid))' as own_rows,
    '((bucket_id = ''message-files''::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))'
      as own_files
),
rules as (
  select
    p.schemaname, p.tablename, p.roles, p.qual,
    p.permissive = 'PERMISSIVE' and p.roles = '{authenticated}' and case
      when p.schemaname = 'storage'
        then p.cmd = 'ALL' and p.qual in (t.own_files, replace(t.own_files, 'message-files', 'policy-files')) and p.with_check = p.qual
      -- Agents may read and add permissions, and nothing else.
      when p.tablename = 'message_permissions'
        then (p.cmd = 'SELECT' and p.qual = t.own_rows) or (p.cmd = 'INSERT' and p.with_check = t.own_rows)
      -- Written by the database itself.
      when p.tablename in ('payment_history')
        then p.cmd = 'SELECT' and p.qual = t.own_rows
      else p.cmd = 'ALL' and p.qual = t.own_rows and p.with_check = t.own_rows
    end as is_expected
  from pg_policies p
  cross join rule_text t
),
tables as (
  select
    c.relname::text as name,
    c.relkind = 'v' as is_view,
    'security_invoker=true' = any (c.reloptions) as follows_rules,
    c.relrowsecurity as rules_on,
    has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate') as anon_allowed,
    has_table_privilege('authenticated', c.oid, 'select') as users_allowed,
    has_table_privilege('authenticated', c.oid, 'truncate')
      or (c.relname = 'message_permissions' and has_table_privilege('authenticated', c.oid, 'update, delete'))
      or (c.relname in ('payment_history') and has_table_privilege('authenticated', c.oid, 'insert, update, delete'))
      as too_much_allowed,
    r.*
  from pg_class c
  cross join lateral (
    select
      count(*) as rules,
      count(*) filter (where r.is_expected) as expected_rules,
      coalesce(bool_or(r.qual = 'true' and r.roles && '{public,anon}'), false) as rule_for_everyone,
      coalesce(bool_or(r.qual = 'true' and r.roles && '{public,authenticated}'), false) as rule_for_all_users
    from rules r
    where r.schemaname = 'public' and r.tablename = c.relname
  ) r
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'v')
    and c.relname in (
      'clients', 'insurance_types', 'policies', 'payments', 'reminder_logs',
      'channel_connections', 'channel_secrets', 'conversations', 'messages', 'message_permissions',
      'conversation_overview', 'client_permissions', 'conversation_permissions',
      'payment_history', 'imports',
      'insurers', 'commission_rates', 'commission_expected', 'commission_received',
      'families', 'policy_files', 'removed_files'
    )
),
-- Who may call each function of the migrations, and which one creates it.
expected_functions (migration, name, anon_expected, users_expected) as (
  values
    ('004', 'receive_channel_events', true, false),
    ('004', 'channel_secrets_for', true, true),
    ('004', 'connect_channel', false, true),
    ('004', 'message_pulse', false, true),
    ('004', 'whatsapp_number', false, true),
    ('004', 'reminder_is_wanted', false, true),
    ('004', 'start_reminder', false, true),
    ('004', 'record_contact_permission', false, true),
    ('004', 'answer_stop_question', false, true),
    ('004', 'keep_message_status', false, false),
    ('004', 'update_conversation', false, false),
    ('004', 'keep_stop', false, false),
    ('005', 'keep_payment_history', false, false),
    ('005', 'restore_payment', false, true),
    ('005', 'keep_stop_of_deleted_client', false, false),
    ('005', 'client_contents', false, true),
    ('005', 'delete_client', false, true),
    ('006', 'note_change', false, false),
    ('006', 'book_state', false, true),
    ('006', 'insert_imported', false, true),
    ('006', 'run_import', false, true),
    ('006', 'work_since_import', false, true),
    ('006', 'undo_import', false, true),
    ('007', 'india_today', false, true),
    ('007', 'months_between_instalments', false, true),
    ('007', 'instalment_day', false, true),
    ('007', 'instalments_until', false, true),
    ('007', 'has_payment_near', false, true),
    ('007', 'create_instalments', false, true),
    ('007', 'ensure_instalments', false, true),
    ('007', 'follow_policy', false, false),
    ('007', 'preview_instalments', false, true),
    ('007', 'open_renewals', false, true),
    ('008', 'category_of', false, true),
    ('008', 'fill_in_category', false, false),
    ('009', 'search_key', false, true),
    ('009', 'search_clients', false, true),
    ('010', 'commission_terms', false, true),
    ('010', 'note_commission', false, true),
    ('010', 'keep_commission', false, false),
    ('010', 'follow_policy_commission', false, false),
    ('010', 'apply_commission_rates', false, true),
    ('010', 'commission_summary', false, true),
    ('010', 'commission_gaps', false, true),
    ('011', 'check_family_contact', false, false),
    ('011', 'leave_family', false, false),
    ('011', 'due_list', false, true),
    ('012', 'note_removed_file', false, false),
    ('012', 'note_added_file', false, false)
),
functions as (
  select
    p.proname::text as name,
    p.prosecdef as has_owner_rights,
    coalesce('search_path=""' = any (p.proconfig), false) as is_fixed,
    has_function_privilege('anon', p.oid, 'execute') as anon_allowed,
    has_function_privilege('authenticated', p.oid, 'execute') as users_allowed,
    e.name is not null as is_known,
    e.migration,
    e.anon_expected,
    e.users_expected
  from pg_proc p
  left join expected_functions e on e.name = p.proname
  where p.pronamespace = 'public'::regnamespace
    and (
      e.name is not null
      -- Any other function that skips the access rules and can be called.
      or (
        p.prosecdef
        and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
      )
    )
)
select
  1 as part,
  name,
  case
    when is_view and anon_allowed
      then 'OPEN: anyone with the public key can use this view'
    when is_view and follows_rules is not true
      then 'SHARED: this view ignores the access rules'
    when is_view and users_allowed
      then 'PROTECTED: shows only what the tables behind it allow'
    when name = 'channel_secrets' and rules_on and rules = 0 and not anon_allowed and not users_allowed
      then 'SEALED: only the web server reaches it, through its own functions'
    when name = 'channel_secrets'
      then 'OPEN: nobody should have access to this table, run migration 004 again'
    when anon_allowed and (not rules_on or rule_for_everyone)
      then 'OPEN: anyone with the public key can reach every row'
    when users_allowed and (not rules_on or rule_for_all_users)
      then 'SHARED: every signed-in user can reach every row'
    when not users_allowed or (rules_on and rules = 0)
      then 'BLOCKED: even signed-in agents see nothing'
    when rules = expected_rules and not anon_allowed and not too_much_allowed
      then 'PROTECTED: agents reach only their own rows'
    else 'CHECK: other rules or rights exist than those of the migrations, read them under Authentication > Policies'
  end as access,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', name), false, true, '')))[1]::text::bigint
    as rows_in_table
from tables

union all

select
  2,
  'function ' || name,
  case
    when not is_known
      then 'CHECK: this function is not from the migrations, skips the access rules and can be called from outside'
    when has_owner_rights and not is_fixed
      then 'CHECK: this function can be tricked, run migration ' || migration || ' again'
    when anon_allowed and not anon_expected
      then 'OPEN: anyone with the public key can call it, run migration ' || migration || ' again'
    when users_allowed and not users_expected
      then 'SHARED: signed-in users can call it and should not, run migration ' || migration || ' again'
    when (anon_expected and not anon_allowed) or (users_expected and not users_allowed)
      then 'BLOCKED: the web app cannot call it, run migration ' || migration || ' again'
    when anon_expected
      then 'PROTECTED: answers only to the key of the web server'
    when users_expected
      then 'PROTECTED: only signed-in agents can call it'
    else 'PROTECTED: only the database itself uses it'
  end,
  null
from functions

union all

select
  3,
  'files of ' || folder.belongs_to,
  case
    when to_regclass('storage.buckets') is null
      then 'CHECK: this project has no Storage, so files cannot be saved'
    when folder.is_public is null
      then 'CHECK: the folder is missing, run migration ' || folder.migration || ' again'
    when folder.is_public = 'true'
      then 'OPEN: anyone who knows an address can open the file'
    when not (select relrowsecurity from pg_class where oid = to_regclass('storage.objects'))
      then 'OPEN: the access rules for files are switched off'
    when not exists (
      select 1 from rules r
      where r.schemaname = 'storage' and r.tablename = 'objects' and r.is_expected and strpos(r.qual, '''' || folder.bucket || '''') > 0
    )
      then 'CHECK: the access rule is missing or was changed, run migration ' || folder.migration || ' again'
    -- A rule that names another folder does not concern this one.
    when exists (
      select 1 from pg_policies p
      where p.schemaname = 'storage' and p.tablename = 'objects' and p.permissive = 'PERMISSIVE'
        and p.policyname <> 'Agents use only their own ' || replace(folder.bucket, '-', ' ')
        and (
          coalesce(p.qual, p.with_check) !~ ('^\(*bucket_id = ''(?!' || folder.bucket || ''')[^'']*''::text\)( AND |$)')
          or coalesce(p.qual, p.with_check) ~ ' OR '
        )
    )
      then 'CHECK: another access rule for files may include these, read it under Storage > Policies'
    else 'PROTECTED: agents reach only their own folder'
  end,
  null
from (
  select f.*, case when to_regclass('storage.buckets') is not null then
    (xpath('/row/public/text()', query_to_xml(format('select public from storage.buckets where id = %L', f.bucket), false, true, '')))[1]::text
  end as is_public
  from (values ('messages', 'message-files', '004'), ('policies', 'policy-files', '012')) as f (belongs_to, bucket, migration)
  where to_regclass(case f.belongs_to when 'messages' then 'public.messages' else 'public.policy_files' end) is not null
) as folder

order by 1, 2;
