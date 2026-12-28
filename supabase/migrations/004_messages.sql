-- PolicyDesk: messages with clients
--
-- Run this after 003. It is safe to run more than once, and it either finishes
-- completely or changes nothing. It needs Postgres 15 or newer, which every
-- current Supabase project has.
--
-- After this file:
--   * an agent can connect one WhatsApp Business number and talk to clients
--   * conversations, messages and permissions belong to one agent, like every
--     other record
--   * the access token and the app secret are stored encrypted, in a table that
--     nobody can read, not even the agent
--   * WhatsApp's deliveries, which arrive without a signed-in user, get in
--     through one function that only accepts data for one connection

begin;

-- =========================================================================
-- 1. Phone numbers that can be compared
--    Phone numbers are stored as typed. This gives "+919876543210" for each way
--    of writing it, and nothing for a text that is not clearly one number. It
--    has to agree with src/lib/phone.ts, which a test checks.
-- =========================================================================
create or replace function public.whatsapp_number(typed text) returns text
language sql immutable strict parallel safe
set search_path = ''
as $$
  select case
    when plain ~ '^((\+|00)?91)?0?[6-9][0-9]{9}$' then '+91' || right(plain, 10)
    when plain ~ '^\+91' then case when plain ~ '^\+91[1-9][0-9]{9}$' then plain end
    when plain ~ '^\+[1-9][0-9]{7,14}$' then plain
  end
  from (
    select regexp_replace(
      typed,
      '[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff\u00ad\u061c().\u2010-\u2015\ufe58\ufe63\uff0d-]',
      '', 'g'
    ) as plain
  ) as cleaned
$$;

-- Kept in a column of its own. With access rules on, Postgres looks a function's
-- result up in an index only for functions it knows to be harmless, and would
-- otherwise work out every client's number again for every conversation.
alter table public.clients add column if not exists
  whatsapp_phone text generated always as (public.whatsapp_number(phone)) stored;

create index if not exists idx_clients_whatsapp_phone on public.clients (owner_id, whatsapp_phone);

-- =========================================================================
-- 2. Tables
-- =========================================================================

-- The number an agent has connected. One per agent and channel.
create table if not exists public.channel_connections (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null default auth.uid() references auth.users (id),
  channel              text not null default 'whatsapp' check (channel in ('whatsapp')),
  -- For WhatsApp: the phone number ID and the WhatsApp Business account ID.
  external_id          text not null,
  account_id           text not null,
  -- Part of the address that WhatsApp delivers to. Long and random, so that
  -- nobody can guess it.
  webhook_id           text not null unique check (length(webhook_id) >= 32),
  display_name         text,
  display_address      text,
  quality              text,
  checked_at           timestamptz,
  webhook_confirmed_at timestamptz,
  last_event_at        timestamptz,
  problem              text,
  problem_at           timestamptz,
  created_at           timestamptz not null default now(),
  unique (owner_id, channel),
  unique (id, owner_id)
);

-- Nobody has access to this table. See the functions in part 5.
create table if not exists public.channel_secrets (
  connection_id   uuid primary key,
  owner_id        uuid not null references auth.users (id),
  server_key_hash bytea not null,
  access_token    text not null,
  app_secret      text not null,
  foreign key (connection_id, owner_id)
    references public.channel_connections (id, owner_id) on delete cascade
);

create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users (id),
  channel          text not null default 'whatsapp' check (channel in ('whatsapp')),
  -- A person who uses a WhatsApp username can hide the phone number. The user id
  -- is then all there is.
  contact_phone    text,
  contact_user_id  text,
  contact_name     text,
  -- Only set when the agent chose the client. Otherwise the number decides, see
  -- conversation_overview.
  client_id        uuid,
  last_message_at        timestamptz,
  last_message_text      text,
  last_message_direction text,
  last_inbound_at        timestamptz,
  -- Which connected number the client last wrote to. The 24 hours for a free
  -- reply count for that number only.
  last_inbound_to        text,
  last_outbound_at       timestamptz,
  unread_count     integer not null default 0,
  created_at       timestamptz not null default now(),
  -- When something changed that the list shows, and when something changed inside.
  updated_at          timestamptz not null default now(),
  messages_changed_at timestamptz not null default now(),
  check (contact_phone is not null or contact_user_id is not null),
  unique (owner_id, channel, contact_phone),
  unique (owner_id, channel, contact_user_id),
  unique (id, owner_id),
  constraint conversations_client_id_fkey foreign key (client_id, owner_id)
    references public.clients (id, owner_id) on delete set null (client_id)
);

create table if not exists public.messages (
  -- Chosen by the web app before sending, so that nothing is sent twice.
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id),
  conversation_id uuid not null,
  -- "note" is something WhatsApp says about the contact, such as a new number.
  direction       text not null check (direction in ('in', 'out', 'note')),
  -- own_whatsapp: written in the agent's own WhatsApp, outside PolicyDesk.
  sent_from       text not null default 'connection' check (sent_from in ('connection', 'own_whatsapp')),
  kind            text not null default 'text'
                    check (kind in ('text', 'template', 'image', 'audio', 'document', 'other')),
  body            text not null default '',
  template_name   text,
  -- opened:   the agent's own WhatsApp was opened, and nobody has said yet
  --           whether the message was sent
  -- reported: the agent said that it was sent
  -- pending:  recorded, about to be sent
  -- unsure:   WhatsApp never answered, so it may have arrived
  status          text not null check (status in (
                    'received', 'opened', 'reported', 'pending', 'unsure', 'sent', 'failed', 'delivered', 'read')),
  problem         text,
  external_id     text,
  media_id        text,
  media_type      text,
  media_name      text,
  file_saved      boolean not null default false,
  -- The last time the file could not be fetched, so that others get their turn.
  file_tried_at   timestamptz,
  -- A short message that may ask for no more messages. The agent has to say.
  may_mean_stop   boolean not null default false,
  sent_at         timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  unique (owner_id, external_id),
  unique (id, owner_id),
  constraint messages_conversation_id_fkey foreign key (conversation_id, owner_id)
    references public.conversations (id, owner_id) on delete cascade
);

-- Every time a client allowed messages or asked for them to stop. The latest
-- entry counts. Entries are only added, so it stays clear how and when each
-- answer was given.
create table if not exists public.message_permissions (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id),
  client_id       uuid,
  contact_phone   text,
  contact_user_id text,
  allowed         boolean not null,
  source          text not null check (source in ('client_message', 'in_person', 'phone_call', 'form', 'other')),
  note            text,
  recorded_at     timestamptz not null default now(),
  check (client_id is not null or contact_phone is not null or contact_user_id is not null),
  constraint message_permissions_client_id_fkey foreign key (client_id, owner_id)
    references public.clients (id, owner_id) on delete cascade
);

-- Connects a reminder to the message that carried it. The reminder stays when
-- the conversation is deleted, or the client would be reminded again too soon.
alter table public.reminder_logs add column if not exists message_id uuid;
alter table public.reminder_logs drop constraint if exists reminder_logs_message_id_fkey;
alter table public.reminder_logs add constraint reminder_logs_message_id_fkey
  foreign key (message_id, owner_id) references public.messages (id, owner_id) on delete set null (message_id);

create index if not exists idx_conversations_latest  on public.conversations (owner_id, last_message_at desc);
create index if not exists idx_conversations_updated on public.conversations (owner_id, updated_at desc);
create index if not exists idx_conversations_client  on public.conversations (client_id);
create index if not exists idx_messages_conversation on public.messages (conversation_id, sent_at desc);
create index if not exists idx_messages_waiting_file on public.messages (owner_id, sent_at)
  where media_id is not null and not file_saved and problem is null;
create index if not exists idx_messages_stop_question on public.messages (owner_id) where may_mean_stop;
create index if not exists idx_messages_opened       on public.messages (owner_id) where status = 'opened';
create index if not exists idx_permissions_client    on public.message_permissions (owner_id, client_id, recorded_at desc);
create index if not exists idx_permissions_phone     on public.message_permissions (owner_id, contact_phone, recorded_at desc);
create index if not exists idx_permissions_user      on public.message_permissions (owner_id, contact_user_id, recorded_at desc);
create index if not exists idx_reminder_logs_message on public.reminder_logs (message_id);

-- =========================================================================
-- 3. Keeping messages and conversations in step
-- =========================================================================

-- WhatsApp's news arrives late, repeated and out of order, and can overtake the
-- answer to the request that sent the message. A status therefore only moves
-- forward, whoever writes it.
create or replace function public.keep_message_status() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  steps constant text[] := array['opened', 'pending', 'unsure', 'sent', 'failed', 'delivered', 'read'];
begin
  if array_position(steps, new.status) < array_position(steps, old.status) then
    new.status := old.status;
    new.problem := old.problem;
  end if;
  if new.status in ('delivered', 'read') then
    new.problem := null;
  end if;
  return new;
end
$$;

create or replace trigger keep_message_status
  before update on public.messages
  for each row execute function public.keep_message_status();

-- The conversation carries what the list shows, so the list needs one query.
create or replace function public.update_conversation() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- A message that may never have been written does not count yet.
  is_new  boolean := new.status <> 'opened' and (tg_op = 'INSERT' or old.status = 'opened');
  arrived boolean := is_new and new.direction = 'in';
  failed  boolean := tg_op = 'UPDATE' and new.status = 'failed' and old.status <> 'failed';
begin
  -- A saved file changes nothing that anybody sees.
  if tg_op = 'UPDATE' and new.status = old.status and new.problem is not distinct from old.problem then
    return null;
  end if;

  update public.conversations c set
    messages_changed_at = clock_timestamp(),
    -- "Delivered" and "read" are not in the list, so they do not make it load again.
    updated_at = case when is_new or failed then clock_timestamp() else c.updated_at end,
    last_message_at = case when is_new then greatest(c.last_message_at, new.sent_at) else c.last_message_at end,
    last_message_text =
      case when is_new and c.last_message_at > new.sent_at is not true then left(new.body, 200) else c.last_message_text end,
    last_message_direction =
      case when is_new and c.last_message_at > new.sent_at is not true then new.direction else c.last_message_direction end,
    last_inbound_to = case
      when arrived and c.last_inbound_at > new.sent_at is not true then (
        select n.external_id from public.channel_connections n
        where n.owner_id = c.owner_id and n.channel = c.channel
      )
      else c.last_inbound_to
    end,
    last_inbound_at = case when arrived then greatest(c.last_inbound_at, new.sent_at) else c.last_inbound_at end,
    unread_count = c.unread_count + case when arrived then 1 else 0 end,
    last_outbound_at = case
      when is_new and new.direction = 'out' then greatest(c.last_outbound_at, new.sent_at)
      -- A reply that failed did not answer the client.
      when failed then (
        select max(m.sent_at) from public.messages m
        where m.conversation_id = c.id and m.direction = 'out' and m.status not in ('opened', 'failed')
      )
      else c.last_outbound_at
    end
  where c.id = new.conversation_id;
  return null;
end
$$;

create or replace trigger update_conversation
  after insert or update on public.messages
  for each row execute function public.update_conversation();

-- What someone answered in a conversation counts for the person who writes there,
-- and for every client who has that number at this moment. Each client gets an
-- entry of their own, so a "stop" stays when their number is changed later.
create or replace function public.record_contact_permission(
  p_conversation uuid, p_allowed boolean, p_source text, p_note text, p_at timestamptz
) returns void
language sql
set search_path = ''
as $$
  with talk as (
    select c.* from public.conversations c where c.id = p_conversation
  )
  insert into public.message_permissions
    (owner_id, client_id, contact_phone, contact_user_id, allowed, source, note, recorded_at)
  select t.owner_id, null, t.contact_phone, t.contact_user_id, p_allowed, p_source, left(p_note, 200), p_at
  from talk t
  union all
  select t.owner_id, k.id, null, null, p_allowed, p_source, left(p_note, 200), p_at
  from talk t
  join public.clients k on k.owner_id = t.owner_id and (k.id = t.client_id or k.whatsapp_phone = t.contact_phone)
$$;

-- Someone may say "stop" before anybody knows which client it is, or what the
-- number is. As soon as that is known, the "stop" is added there too. An answer
-- that allows messages is not carried over: the agent may have linked the wrong
-- client, and permission must never come from a mistake.
create or replace function public.keep_stop() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  latest public.message_permissions;
begin
  select p.* into latest
  from public.message_permissions p
  where p.owner_id = new.owner_id
    and (p.contact_phone = new.contact_phone or p.contact_user_id = new.contact_user_id)
  order by p.recorded_at desc, p.allowed
  limit 1;
  if latest.allowed is not false then
    return null;
  end if;

  insert into public.message_permissions (owner_id, client_id, allowed, source, note, recorded_at)
  select new.owner_id, k.id, false, latest.source, latest.note, latest.recorded_at
  from public.clients k
  where k.owner_id = new.owner_id and (k.id = new.client_id or k.whatsapp_phone = new.contact_phone)
    and not exists (
      select 1 from public.message_permissions o
      where o.owner_id = k.owner_id and o.client_id = k.id
        and (o.recorded_at > latest.recorded_at or (o.recorded_at = latest.recorded_at and not o.allowed))
    );

  if new.contact_phone is distinct from latest.contact_phone and new.contact_phone is not null then
    insert into public.message_permissions
      (owner_id, contact_phone, contact_user_id, allowed, source, note, recorded_at)
    values
      (new.owner_id, new.contact_phone, new.contact_user_id, false, latest.source, latest.note, latest.recorded_at);
  end if;
  return null;
end
$$;

create or replace trigger keep_stop
  after insert or update of client_id, contact_phone, contact_user_id on public.conversations
  for each row execute function public.keep_stop();

-- =========================================================================
-- 4. What the screens read
--    security_invoker makes a view follow the access rules of whoever asks.
-- =========================================================================

-- Conversations with their client. The client the agent chose comes first.
-- Otherwise it is the only client with that phone number. With two of them,
-- client_id stays empty and client_matches says how many there are.
create or replace view public.conversation_overview with (security_invoker = true) as
select
  c.id, c.owner_id, c.channel, c.contact_phone, c.contact_user_id, c.contact_name,
  c.last_message_at, c.last_message_text, c.last_message_direction,
  c.last_inbound_at, c.last_inbound_to, c.unread_count, c.updated_at,
  c.last_inbound_at is not null and c.last_inbound_at > coalesce(c.last_outbound_at, '-infinity') as needs_reply,
  c.client_id is not null as is_linked,
  coalesce(chosen.id, case when same_number.matches = 1 then same_number.id end) as client_id,
  coalesce(chosen.name, case when same_number.matches = 1 then same_number.name end) as client_name,
  case when chosen.id is not null then 1 else coalesce(same_number.matches, 0) end as client_matches
from public.conversations c
left join public.clients chosen on chosen.id = c.client_id and chosen.owner_id = c.owner_id
left join lateral (
  select count(*)::int as matches, min(k.id::text)::uuid as id, min(k.name) as name
  from public.clients k
  where k.owner_id = c.owner_id and k.whatsapp_phone = c.contact_phone
) same_number on c.client_id is null;

-- The latest answer of each client. One given for a phone number counts for
-- every client with that number. Clients who were never asked are not listed.
create or replace view public.client_permissions with (security_invoker = true) as
select k.id as client_id, k.owner_id, latest.allowed, latest.source, latest.note, latest.recorded_at
from public.clients k
cross join lateral (
  select * from (
    (select p.allowed, p.source, p.note, p.recorded_at from public.message_permissions p
     where p.owner_id = k.owner_id and p.client_id = k.id
     order by p.recorded_at desc, p.allowed limit 1)
    union all
    (select p.allowed, p.source, p.note, p.recorded_at from public.message_permissions p
     where p.owner_id = k.owner_id and p.contact_phone = k.whatsapp_phone
     order by p.recorded_at desc, p.allowed limit 1)
  ) either
  -- If both answers carry the same time, "stop" wins.
  order by recorded_at desc, allowed
  limit 1
) latest;

-- The latest answer that counts for a conversation: the client's, or one given
-- from the number or WhatsApp id that writes there, which can be another one than
-- the client's.
create or replace view public.conversation_permissions with (security_invoker = true) as
select o.id as conversation_id, o.owner_id, latest.allowed, latest.source, latest.note, latest.recorded_at
from public.conversation_overview o
left join public.clients k on k.id = o.client_id and k.owner_id = o.owner_id
cross join lateral (
  select p.allowed, p.source, p.note, p.recorded_at
  from public.message_permissions p
  where p.owner_id = o.owner_id
    and (p.client_id = k.id or p.contact_phone in (k.whatsapp_phone, o.contact_phone) or p.contact_user_id = o.contact_user_id)
  order by p.recorded_at desc, p.allowed
  limit 1
) latest;

-- One small answer that the screens ask for every few seconds. "version" changes
-- when the list has to be loaded again. "chat" changes with every change inside
-- the given conversation, such as "delivered".
create or replace function public.message_pulse(p_conversation uuid default null) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'version', count(*) || ' ' || coalesce(max(updated_at)::text, ''),
    'unread', count(*) filter (where unread_count > 0),
    'chat', max(messages_changed_at) filter (where id = p_conversation)
  )
  from public.conversations
  where owner_id = (select auth.uid())
$$;

-- The agent says whether a client's message meant that messages must stop.
create or replace function public.answer_stop_question(p_message_id uuid, p_stop boolean) returns void
language plpgsql
set search_path = ''
as $$
declare
  asked public.messages;
begin
  update public.messages m set may_mean_stop = false
  where m.id = p_message_id and m.may_mean_stop
  returning m.* into asked;
  if found and p_stop then
    perform public.record_contact_permission(asked.conversation_id, false, 'client_message', asked.body, now());
  end if;
end
$$;

-- Whether a reminder about these payments may still go out. A run can take
-- minutes, and meanwhile a client may say "stop", pay, or get a message from the
-- agent's own WhatsApp.
create or replace function public.reminder_is_wanted(
  p_client_id uuid, p_payment_ids jsonb, p_message_id uuid, p_quiet_since timestamptz
) returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((select c.allowed from public.client_permissions c where c.client_id = p_client_id), false)
    and not exists (
      select 1
      from jsonb_array_elements_text(p_payment_ids) as wanted (id)
      left join public.payments a on a.id = wanted.id::uuid
      where a.status is distinct from 'pending'
        or exists (
          select 1 from public.reminder_logs r
          where r.payment_id = a.id and r.created_at > p_quiet_since
            and r.status is distinct from 'failed' and r.message_id is distinct from p_message_id
        )
    )
$$;

-- Writes down a reminder just before it is sent: the message and one log entry per
-- payment, all or nothing. Two runs can overlap and then use the same ids, and
-- each id is accepted once. False means that it must not be sent.
create or replace function public.start_reminder(
  p_client_id uuid, p_message jsonb, p_logs jsonb, p_quiet_since timestamptz
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  message_id uuid := (p_message ->> 'id')::uuid;
begin
  if not public.reminder_is_wanted(
    p_client_id, (select jsonb_agg(l -> 'payment_id') from jsonb_array_elements(p_logs) l), message_id, p_quiet_since
  ) then
    return false;
  end if;

  insert into public.messages (id, conversation_id, direction, kind, body, template_name, status)
  values (
    message_id, (p_message ->> 'conversation_id')::uuid, 'out', 'template', p_message ->> 'body',
    p_message ->> 'template_name', 'pending'
  );
  insert into public.reminder_logs (id, payment_id, message_id, destination_phone, template_name, status)
  select (l ->> 'id')::uuid, (l ->> 'payment_id')::uuid, message_id, l ->> 'destination_phone', p_message ->> 'template_name', 'pending'
  from jsonb_array_elements(p_logs) l;
  return true;
exception
  when unique_violation then
    return false;
end
$$;

-- =========================================================================
-- 5. The guarded doors
--    These functions run with the rights of the database owner, so each one
--    checks for itself who is asking.
--
--    WhatsApp delivers without a signed-in user. The web server proves that it
--    may write with a key that it works out from its own secret and the webhook
--    id. The database keeps only the hash of that key. The public key together
--    with the address is therefore not enough to add a message, and a key opens
--    exactly one connection.
-- =========================================================================

create or replace function public.connect_channel(
  p_external_id     text,
  p_account_id      text,
  p_webhook_id      text,
  p_server_key_hash text,
  -- Empty keeps what is stored.
  p_access_token    text,
  p_app_secret      text,
  p_display_name    text,
  p_display_address text,
  p_quality         text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  agent uuid := auth.uid();
  connection uuid;
begin
  if agent is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  insert into public.channel_connections as n
    (owner_id, external_id, account_id, webhook_id, display_name, display_address, quality, checked_at)
  values
    (agent, p_external_id, p_account_id, p_webhook_id, p_display_name, p_display_address, p_quality, now())
  on conflict (owner_id, channel) do update set
    external_id = excluded.external_id,
    account_id = excluded.account_id,
    webhook_id = excluded.webhook_id,
    display_name = excluded.display_name,
    display_address = excluded.display_address,
    quality = excluded.quality,
    checked_at = excluded.checked_at,
    webhook_confirmed_at = case when n.webhook_id = excluded.webhook_id then n.webhook_confirmed_at end,
    last_event_at = case when n.external_id = excluded.external_id then n.last_event_at end,
    problem = null,
    problem_at = null
  returning id into connection;

  update public.channel_secrets s set
    server_key_hash = decode(p_server_key_hash, 'hex'),
    access_token = coalesce(p_access_token, s.access_token),
    app_secret = coalesce(p_app_secret, s.app_secret)
  where s.connection_id = connection;

  if not found then
    insert into public.channel_secrets (connection_id, owner_id, server_key_hash, access_token, app_secret)
    values (connection, agent, decode(p_server_key_hash, 'hex'), p_access_token, p_app_secret);
  end if;

  return connection;
end
$$;

-- The stored secrets, still encrypted, for the web server only.
create or replace function public.channel_secrets_for(p_webhook_id text, p_server_key text)
returns table (external_id text, access_token text, app_secret text)
language sql stable security definer
set search_path = ''
as $$
  select n.external_id, s.access_token, s.app_secret
  from public.channel_connections n
  join public.channel_secrets s on s.connection_id = n.id
  where n.webhook_id = p_webhook_id
    and s.server_key_hash = sha256(convert_to(p_server_key, 'utf8'))
$$;

create or replace function public.receive_channel_events(p_webhook_id text, p_server_key text, p_events jsonb)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  line public.channel_connections;
  event jsonb;
  talk uuid;
  added uuid;
  sent public.messages;
  left_out integer := 0;
  wrong_secret constant text :=
    'A delivery from WhatsApp had a signature that does not match your app secret. Enter the app secret again.';
begin
  -- Taking the row also makes two deliveries for one connection wait for each
  -- other, so they cannot both create the same conversation.
  select n.* into line
  from public.channel_connections n
  join public.channel_secrets s on s.connection_id = n.id
  where n.webhook_id = p_webhook_id
    and s.server_key_hash = sha256(convert_to(p_server_key, 'utf8'))
  for update of n;

  if not found then
    raise exception 'There is no such connection.' using errcode = '42501';
  end if;

  if jsonb_path_exists(p_events, '$[*] ? (@.type == "message" || @.type == "status")') then
    update public.channel_connections n set
      last_event_at = now(),
      problem = nullif(n.problem, wrong_secret)
    where n.id = line.id;
  end if;

  for event in select value from jsonb_array_elements(p_events) loop
    -- An update that cannot be stored is left out and counted. Otherwise it would
    -- keep out everything else in the same delivery, each time WhatsApp repeats it.
    -- Problems of the database itself still stop everything, so that WhatsApp
    -- delivers again.
    begin
      if event ->> 'type' = 'confirmed' then
        update public.channel_connections set webhook_confirmed_at = now() where id = line.id;

      elsif event ->> 'type' = 'refused' then
        update public.channel_connections set problem = wrong_secret, problem_at = now() where id = line.id;

      elsif event ->> 'type' = 'message' then
        select c.id into talk from public.conversations c
        where c.owner_id = line.owner_id and c.channel = line.channel
          and (c.contact_user_id = event ->> 'userId' or c.contact_phone = event ->> 'phone')
        order by (c.contact_user_id = event ->> 'userId') desc nulls last
        limit 1;

        if talk is null then
          insert into public.conversations (owner_id, channel, contact_phone, contact_user_id, contact_name)
          values (line.owner_id, line.channel, event ->> 'phone', event ->> 'userId', event ->> 'name')
          returning id into talk;
        end if;

        insert into public.messages
          (owner_id, conversation_id, direction, kind, body, status, external_id, media_id, media_type, media_name, may_mean_stop, sent_at)
        values (
          line.owner_id, talk, event ->> 'direction', event ->> 'kind', coalesce(event ->> 'body', ''), 'received',
          event ->> 'id', event ->> 'mediaId', event ->> 'mediaType', event ->> 'mediaName',
          -- Nothing to ask when messages have stopped already.
          event -> 'mayMeanStop' = 'true'::jsonb is true and coalesce(
            (select p.allowed from public.conversation_permissions p where p.conversation_id = talk), true
          ),
          least((event ->> 'at')::timestamptz, now())
        )
        on conflict (owner_id, external_id) do nothing
        returning id into added;

        -- A repeated delivery ends here.
        if added is null then
          continue;
        end if;

        update public.conversations c set
          contact_name = coalesce(event ->> 'name', c.contact_name),
          contact_phone = coalesce(c.contact_phone, (
            select event ->> 'phone' where not exists (
              select 1 from public.conversations o
              where o.owner_id = c.owner_id and o.channel = c.channel and o.contact_phone = event ->> 'phone'
            )
          )),
          contact_user_id = case
            when event ->> 'userId' is null or event ->> 'direction' = 'note' then c.contact_user_id
            when exists (
              select 1 from public.conversations o
              where o.owner_id = c.owner_id and o.channel = c.channel and o.id <> c.id
                and o.contact_user_id = event ->> 'userId'
            ) then c.contact_user_id
            else event ->> 'userId'
          end
        where c.id = talk and (
          c.contact_name is distinct from coalesce(event ->> 'name', c.contact_name)
          or (c.contact_phone is null and event ->> 'phone' is not null)
          or c.contact_user_id is distinct from coalesce(event ->> 'userId', c.contact_user_id)
        );

        if event -> 'allowed' in ('true'::jsonb, 'false'::jsonb) then
          perform public.record_contact_permission(
            talk, (event ->> 'allowed')::boolean, 'client_message', event ->> 'body',
            least((event ->> 'at')::timestamptz, now())
          );
          -- A clear answer settles the unclear ones.
          update public.messages m set may_mean_stop = false where m.conversation_id = talk and m.may_mean_stop;
        end if;

      elsif event ->> 'type' = 'status' then
        update public.messages m set status = event ->> 'status', problem = event ->> 'problem'
        where m.owner_id = line.owner_id and m.external_id = event ->> 'id'
          and m.direction = 'out' and m.sent_from = 'connection'
        returning m.* into sent;

        -- "ref" is our own id, which WhatsApp sends back. It finds the message
        -- even when the answer to the sending request was lost.
        if not found and event ->> 'ref' is not null then
          update public.messages m set
            status = event ->> 'status', problem = event ->> 'problem', external_id = event ->> 'id'
          where m.owner_id = line.owner_id and m.id = (event ->> 'ref')::uuid and m.external_id is null
            and m.direction = 'out' and m.sent_from = 'connection'
          returning m.* into sent;
        end if;

        if found then
          update public.reminder_logs r set
            status = case when sent.status = 'failed' then 'failed' else 'sent' end,
            provider_message_id = sent.external_id,
            provider_response = case when sent.status = 'failed' then sent.problem end,
            sent_at = coalesce(r.sent_at, sent.sent_at)
          where r.message_id = sent.id and r.owner_id = line.owner_id;

          update public.conversations c set contact_user_id = event ->> 'userId'
          where c.id = sent.conversation_id and c.contact_user_id is null and event ->> 'userId' is not null
            and not exists (
              select 1 from public.conversations o
              where o.owner_id = c.owner_id and o.channel = c.channel and o.contact_user_id = event ->> 'userId'
            );
        end if;
      end if;
    exception
      when data_exception or integrity_constraint_violation or program_limit_exceeded then
        left_out := left_out + 1;
    end;
  end loop;
  return left_out;
end
$$;

-- =========================================================================
-- 6. Access rules, as in 002
-- =========================================================================
alter table public.channel_connections enable row level security;
alter table public.channel_secrets     enable row level security;
alter table public.conversations       enable row level security;
alter table public.messages            enable row level security;
alter table public.message_permissions enable row level security;

do $$
declare
  old_rule record;
begin
  for old_rule in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('channel_connections', 'channel_secrets', 'conversations', 'messages', 'message_permissions')
  loop
    execute format('drop policy %I on public.%I', old_rule.policyname, old_rule.tablename);
  end loop;
end
$$;

create policy "Agents use only their own connections" on public.channel_connections
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Agents use only their own conversations" on public.conversations
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Agents use only their own messages" on public.messages
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Entries can be read and added, never changed or removed, so that a "stop"
-- cannot disappear. They go away only together with their client.
create policy "Agents read only their own permissions" on public.message_permissions
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "Agents add only their own permissions" on public.message_permissions
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

revoke all on table
  public.channel_connections, public.channel_secrets, public.conversations, public.messages,
  public.message_permissions, public.conversation_overview, public.client_permissions,
  public.conversation_permissions
  from public, anon, authenticated;

grant select, insert, update, delete on table
  public.channel_connections, public.conversations, public.messages
  to authenticated;

grant select, insert on table public.message_permissions to authenticated;

grant select on table
  public.conversation_overview, public.client_permissions, public.conversation_permissions
  to authenticated;

-- Supabase lets everyone call a new function, so take that back first.
revoke all on function
  public.whatsapp_number(text),
  public.message_pulse(uuid),
  public.answer_stop_question(uuid, boolean),
  public.reminder_is_wanted(uuid, jsonb, uuid, timestamptz),
  public.start_reminder(uuid, jsonb, jsonb, timestamptz),
  public.connect_channel(text, text, text, text, text, text, text, text, text),
  public.channel_secrets_for(text, text),
  public.receive_channel_events(text, text, jsonb),
  public.record_contact_permission(uuid, boolean, text, text, timestamptz),
  public.keep_message_status(),
  public.update_conversation(),
  public.keep_stop()
  from public, anon, authenticated;

grant execute on function
  public.whatsapp_number(text),
  public.message_pulse(uuid),
  public.record_contact_permission(uuid, boolean, text, text, timestamptz),
  public.answer_stop_question(uuid, boolean),
  public.reminder_is_wanted(uuid, jsonb, uuid, timestamptz),
  public.start_reminder(uuid, jsonb, jsonb, timestamptz),
  public.connect_channel(text, text, text, text, text, text, text, text, text),
  public.channel_secrets_for(text, text)
  to authenticated;

grant execute on function
  public.channel_secrets_for(text, text),
  public.receive_channel_events(text, text, jsonb)
  to anon;

-- =========================================================================
-- 7. Received files
--    A private folder per agent in Supabase Storage. The size limit is the same
--    as in src/lib/messages/files.ts.
-- =========================================================================
do $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'This project has no Storage. Received files can then only be opened for 7 days.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit)
  values ('message-files', 'message-files', false, 16777216)
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

  drop policy if exists "Agents use only their own message files" on storage.objects;
  create policy "Agents use only their own message files" on storage.objects
    for all to authenticated
    using (bucket_id = 'message-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'message-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
end
$$;

commit;
