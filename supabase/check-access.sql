-- Who can reach the PolicyDesk tables right now?
--
-- Paste this into Supabase > SQL Editor and run it. It only reads; it changes
-- nothing. Run it before the migrations to see whether a live project is exposed,
-- and again afterwards: every row should then say PROTECTED, except
-- channel_secrets, which should say SEALED.

with tables as (
  select
    c.oid,
    c.relname as table_name,
    c.relkind = 'v' as is_view,
    'security_invoker=true' = any (c.reloptions) as follows_rules,
    c.relrowsecurity as rules_on,
    has_table_privilege('anon', c.oid, 'select, insert, update, delete') as anon_allowed,
    has_table_privilege('authenticated', c.oid, 'select') as users_allowed,
    (
      select count(*) from pg_policies p
      where p.schemaname = 'public' and p.tablename = c.relname
    ) as rules,
    (
      select count(*) from pg_policies p
      where p.schemaname = 'public' and p.tablename = c.relname
        and p.roles = '{authenticated}'
        and p.qual like '%owner_id%auth.uid()%'
        and p.with_check like '%owner_id%auth.uid()%'
    ) as owner_rules,
    exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = c.relname
        and p.qual = 'true' and p.roles && '{public,anon}'
    ) as rule_for_everyone,
    exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = c.relname
        and p.qual = 'true' and p.roles && '{public,authenticated}'
    ) as rule_for_all_users
  from pg_class c
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r', 'v')
    and c.relname in (
      'clients', 'insurance_types', 'policies', 'payments', 'reminder_logs',
      'channel_connections', 'channel_secrets', 'conversations', 'messages', 'message_permissions',
      'conversation_overview', 'client_permissions'
    )
)
select
  table_name,
  case
    when is_view and anon_allowed
      then 'OPEN: anyone with the public key can use this view'
    when is_view and follows_rules is not true
      then 'SHARED: this view ignores the access rules'
    when is_view and users_allowed
      then 'PROTECTED: shows only what the tables behind it allow'
    when table_name = 'channel_secrets' and rules_on and rules = 0 and not anon_allowed and not users_allowed
      then 'SEALED: only the web server reaches it, through its own functions'
    when table_name = 'channel_secrets'
      then 'OPEN: nobody should have access to this table, run migration 004 again'
    when anon_allowed and (not rules_on or rule_for_everyone)
      then 'OPEN: anyone with the public key can reach every row'
    when users_allowed and (not rules_on or rule_for_all_users)
      then 'SHARED: every signed-in user can reach every row'
    when not users_allowed or (rules_on and rules = 0)
      then 'BLOCKED: even signed-in agents see nothing'
    when rules = owner_rules and not anon_allowed
      then 'PROTECTED: agents reach only their own rows'
    else 'CHECK: other access rules exist, read them under Authentication > Policies'
  end as access,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text::bigint
    as rows_in_table
from tables
order by table_name;
