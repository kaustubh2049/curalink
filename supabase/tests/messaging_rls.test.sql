begin;
select plan(8);

insert into public.conversations (
  id, patient_id, clinician_id, appointment_id, patient_auth_id, clinician_auth_id
) values (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'mongo-patient', 'mongo-clinician', 'synthetic-appointment',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222'
);
insert into public.messages (
  id, conversation_id, sender_id, sender_auth_id, content
) values (
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'mongo-patient', '11111111-1111-4111-8111-111111111111', 'synthetic test message'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select is((select count(*)::int from public.conversations where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1, 'patient can read own conversation');
select is((select count(*)::int from public.messages where conversation_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1, 'patient can read conversation messages');
select lives_ok($$insert into public.messages (conversation_id, sender_id, sender_auth_id, content) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'mongo-patient', '11111111-1111-4111-8111-111111111111', 'participant send')$$, 'participant can send as self');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
select is((select count(*)::int from public.conversations where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1, 'clinician can read own conversation');
select is((select count(*)::int from public.messages where conversation_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 2, 'clinician can read messages in own conversation');

select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);
select is((select count(*)::int from public.conversations where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'nonparticipant cannot read conversation');
select is((select count(*)::int from public.messages where conversation_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'nonparticipant cannot read messages');
select throws_ok($$insert into public.messages (conversation_id, sender_id, sender_auth_id, content) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'mongo-outsider', '33333333-3333-4333-8333-333333333333', 'forbidden send')$$, '42501', null, 'nonparticipant cannot send a message');

select * from finish();
rollback;
