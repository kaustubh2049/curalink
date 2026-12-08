-- Private-channel authorization is checked against realtime.messages using
-- Broadcast/Presence extensions. Postgres Changes row delivery is separately
-- constrained by RLS on public.messages. `realtime.topic()` returns the
-- channel topic (conversation:<uuid>), without the wire-level `realtime:`.
drop policy if exists private_conversation_channels on realtime.messages;

create policy private_conversation_channels on realtime.messages
  for select to authenticated using (
    extension = 'broadcast'
    and split_part((select realtime.topic()), ':', 1) = 'conversation'
    and split_part((select realtime.topic()), ':', 2)
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.is_conversation_participant(
      split_part((select realtime.topic()), ':', 2)::uuid
    )
  );
