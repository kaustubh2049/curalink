create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null,
  clinician_id text not null,
  appointment_id text,
  last_message text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_distinct_participants check (patient_id <> clinician_id)
);
create unique index if not exists conversations_patient_clinician_without_appointment
  on public.conversations(patient_id, clinician_id) where appointment_id is null;
create unique index if not exists conversations_patient_clinician_appointment
  on public.conversations(patient_id, clinician_id, appointment_id) where appointment_id is not null;
create index if not exists conversations_patient_updated on public.conversations(patient_id, updated_at desc);
create index if not exists conversations_clinician_updated on public.conversations(clinician_id, updated_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id text not null,
  content text not null check (length(content) between 1 and 8000),
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_conversation_created on public.messages(conversation_id, created_at);
create index if not exists messages_unread_by_conversation on public.messages(conversation_id, is_read) where is_read = false;

create or replace function public.is_conversation_participant(conversation_uuid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.conversations c
    where c.id = conversation_uuid
      and (c.patient_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
        or c.clinician_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub'))
  );
$$;
revoke all on function public.is_conversation_participant(uuid) from public;
grant execute on function public.is_conversation_participant(uuid) to authenticated;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
grant select on public.conversations, public.messages to authenticated;
grant insert on public.messages to authenticated;
revoke update on public.messages from authenticated;
grant update (is_read, read_at) on public.messages to authenticated;
create policy conversations_participant_select on public.conversations
  for select to authenticated using (
    patient_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
    or clinician_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  );
create policy messages_participant_select on public.messages
  for select to authenticated using (public.is_conversation_participant(conversation_id));
create policy messages_participant_insert on public.messages
  for insert to authenticated with check (
    public.is_conversation_participant(conversation_id)
    and sender_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  );
create policy messages_recipient_read_update on public.messages
  for update to authenticated using (
    public.is_conversation_participant(conversation_id)
    and sender_id <> (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  ) with check (
    public.is_conversation_participant(conversation_id)
    and sender_id <> (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  );

create policy private_conversation_channels on realtime.messages
  for select to authenticated using (
    extension = 'postgres_changes'
    and public.is_conversation_participant(
      nullif(split_part((select realtime.topic()), ':', 2), '')::uuid
    )
  );
alter publication supabase_realtime add table public.messages;
