-- Add Supabase Auth identities alongside the legacy Mongo identifiers.
-- Existing rows are populated by scripts/migrate-messaging-identities.ts after
-- each participant signs in once through CuraLink and is linked to Supabase Auth.
alter table public.conversations
  add column if not exists patient_auth_id uuid,
  add column if not exists clinician_auth_id uuid;

alter table public.messages
  add column if not exists sender_auth_id uuid;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'conversations_distinct_auth_participants'
      and conrelid = 'public.conversations'::regclass
  ) then
    alter table public.conversations
      add constraint conversations_distinct_auth_participants
      check (patient_auth_id is null or clinician_auth_id is null or patient_auth_id <> clinician_auth_id);
  end if;
end $$;

create index if not exists conversations_patient_auth_updated
  on public.conversations(patient_auth_id, updated_at desc);
create index if not exists conversations_clinician_auth_updated
  on public.conversations(clinician_auth_id, updated_at desc);
create unique index if not exists conversations_auth_appointment_unique
  on public.conversations(patient_auth_id, clinician_auth_id, appointment_id)
  where patient_auth_id is not null and clinician_auth_id is not null and appointment_id is not null;
create index if not exists messages_sender_auth
  on public.messages(sender_auth_id, conversation_id);

drop policy if exists conversations_participant_select on public.conversations;
drop policy if exists messages_participant_select on public.messages;
drop policy if exists messages_participant_insert on public.messages;
drop policy if exists messages_recipient_read_update on public.messages;
drop policy if exists private_conversation_channels on realtime.messages;

create or replace function public.is_conversation_participant(conversation_uuid uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.conversations c
    where c.id = conversation_uuid
      and (
        c.patient_auth_id::text = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
        or c.clinician_auth_id::text = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
      )
  );
$$;
revoke all on function public.is_conversation_participant(uuid) from public;
grant execute on function public.is_conversation_participant(uuid) to authenticated;

create policy conversations_participant_select on public.conversations
  for select to authenticated using (
    patient_auth_id::text = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
    or clinician_auth_id::text = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  );
create policy messages_participant_select on public.messages
  for select to authenticated using (public.is_conversation_participant(conversation_id));
create policy messages_participant_insert on public.messages
  for insert to authenticated with check (
    public.is_conversation_participant(conversation_id)
    and sender_auth_id::text = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  );
create policy messages_recipient_read_update on public.messages
  for update to authenticated using (
    public.is_conversation_participant(conversation_id)
    and sender_auth_id::text <> (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  ) with check (
    public.is_conversation_participant(conversation_id)
    and sender_auth_id::text <> (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')
  );
create policy private_conversation_channels on realtime.messages
  for select to authenticated using (
    extension = 'postgres_changes'
    and public.is_conversation_participant(
      nullif(split_part((select realtime.topic()), ':', 2), '')::uuid
    )
  );

create or replace function public.update_conversation_message_preview()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.conversations
    set last_message = left(new.content, 240),
        last_message_at = new.created_at,
        updated_at = new.created_at
    where id = new.conversation_id;
  return new;
end;
$$;
revoke all on function public.update_conversation_message_preview() from public;
drop trigger if exists update_conversation_message_preview on public.messages;
create trigger update_conversation_message_preview
  after insert on public.messages
  for each row execute function public.update_conversation_message_preview();
