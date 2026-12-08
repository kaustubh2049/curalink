-- Supabase Realtime exposes the topic as `realtime:<channel-topic>` inside
-- realtime.topic(). CuraLink channel topics are `conversation:<uuid>`, so the
-- conversation UUID is the third colon-separated segment.
drop policy if exists private_conversation_channels on realtime.messages;

create policy private_conversation_channels on realtime.messages
  for select to authenticated using (
    extension = 'postgres_changes'
    and split_part((select realtime.topic()), ':', 1) = 'realtime'
    and split_part((select realtime.topic()), ':', 2) = 'conversation'
    and split_part((select realtime.topic()), ':', 3)
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.is_conversation_participant(
      split_part((select realtime.topic()), ':', 3)::uuid
    )
  );
