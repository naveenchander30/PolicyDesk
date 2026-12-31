-- PolicyDesk: notifications about new messages and payments
--
-- Every browser or phone that wants notifications has one row. The web server sends them while nobody is signed in,
-- so it asks through functions that only answer to its own key, as the ones for WhatsApp's deliveries do.

begin;

create table if not exists public.notification_devices (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind            text not null constraint notification_devices_kind check (kind in ('web', 'android')),
  -- Where the browser's or the phone's own service takes a notification for this device.
  address         text not null constraint notification_devices_address check (length(address) between 20 and 2000),
  -- What only this browser can decrypt with. Empty for a phone.
  keys            jsonb not null default '{}' constraint notification_devices_keys check (jsonb_typeof(keys) = 'object' and length(keys::text) < 1000),
  server_key_hash bytea not null,
  -- The last day on which it was told about payments. A new device starts tomorrow.
  payments_on     date not null default public.india_today(),
  created_at      timestamptz not null default now(),
  constraint notification_devices_once unique (owner_id, address)
);

comment on table public.notification_devices is 'Browsers and phones that get notifications.';

alter table public.notification_devices enable row level security;
drop policy if exists "Agents use only their own notification devices" on public.notification_devices;
create policy "Agents use only their own notification devices" on public.notification_devices for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on table public.notification_devices from public, anon, authenticated;
grant select, insert, update, delete on table public.notification_devices to authenticated;

-- WhatsApp repeats a delivery when it is not sure that it arrived. Nobody should hear of a message twice.
alter table public.messages add column if not exists announced_at timestamptz;

-- The messages of a delivery that nobody was told about yet, and the devices to tell.
create or replace function public.take_new_messages(p_webhook_id text, p_server_key text, p_ids jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  agent uuid;
  news jsonb;
begin
  select n.owner_id into agent
  from public.channel_connections n
  join public.channel_secrets s on s.connection_id = n.id
  where n.webhook_id = p_webhook_id
    and s.server_key_hash = sha256(convert_to(p_server_key, 'utf8'));
  if agent is null then
    raise exception 'There is no such connection.' using errcode = '42501';
  end if;

  with taken as (
    update public.messages m set announced_at = now()
    where m.owner_id = agent and m.external_id in (select jsonb_array_elements_text(p_ids)) and m.direction = 'in' and m.announced_at is null
    returning m.conversation_id, m.kind, m.body, m.sent_at
  )
  select jsonb_agg(jsonb_build_object(
    'conversation', t.conversation_id, 'kind', t.kind, 'body', left(t.body, 300),
    'client_name', o.client_name, 'contact_name', o.contact_name, 'contact_phone', o.contact_phone
  ) order by t.sent_at) into news
  from taken t
  join public.conversation_overview o on o.id = t.conversation_id;

  return jsonb_build_object(
    'messages', coalesce(news, '[]'),
    'devices', case when news is null then '[]' else (
      select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'address', d.address, 'keys', d.keys)), '[]')
      from public.notification_devices d where d.owner_id = agent
    ) end
  );
end
$$;

-- One entry for each agent with a payment that is due today or late, once a day.
create or replace function public.take_due_payments(p_server_key text)
returns jsonb
language sql security definer
set search_path = ''
as $$
  with taken as (
    update public.notification_devices d set payments_on = public.india_today()
    where d.server_key_hash = sha256(convert_to(p_server_key, 'utf8')) and d.payments_on < public.india_today()
    returning d.*
  ),
  open_payments as (
    select p.owner_id,
      count(*) filter (where p.due_date = public.india_today()) as today,
      count(*) filter (where p.due_date < public.india_today()) as late
    from public.payments p
    where p.status = 'pending' and p.due_date <= public.india_today()
      and p.owner_id in (select t.owner_id from taken t)
    group by p.owner_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('today', o.today, 'late', o.late, 'devices', (
    select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'address', t.address, 'keys', t.keys))
    from taken t where t.owner_id = o.owner_id
  ))), '[]')
  from open_payments o
$$;

-- The device said no more, or is gone.
create or replace function public.forget_device(p_server_key text, p_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  delete from public.notification_devices d
  where d.id = p_id and d.server_key_hash = sha256(convert_to(p_server_key, 'utf8'))
$$;

revoke all on function
  public.take_new_messages(text, text, jsonb),
  public.take_due_payments(text),
  public.forget_device(text, uuid)
  from public, anon, authenticated;
grant execute on function
  public.take_new_messages(text, text, jsonb),
  public.take_due_payments(text),
  public.forget_device(text, uuid)
  to anon;

commit;
