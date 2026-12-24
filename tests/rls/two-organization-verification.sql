-- Replace each placeholder with UUIDs from two test users, their organizations,
-- a registered test user (USER_C) to act as an admin in Org A, and a fourth
-- user (USER_D) to act as an ordinary Org A member.
-- Run in the Supabase SQL Editor after applying migrations. All test rows roll
-- back when the script finishes.
begin;

insert into public.leads (id, organization_id, name, email)
values
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '<ORG_A_UUID>',
    'RLS test lead A',
    'rls-a@example.test'
  ),
  (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    '<ORG_B_UUID>',
    'RLS test lead B',
    'rls-b@example.test'
  );

insert into public.followup_tasks (
  id,
  organization_id,
  lead_id,
  title,
  due_at
)
values (
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  '<ORG_B_UUID>',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'RLS test task B',
  now()
);

insert into public.email_drafts (
  id,
  organization_id,
  lead_id,
  subject,
  body
)
values (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  '<ORG_B_UUID>',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'RLS test draft B',
  'Temporary RLS test content.'
);

insert into public.gmail_connections (
  id,
  organization_id,
  user_id,
  email_address,
  provider_account_id,
  encrypted_access_token,
  encrypted_refresh_token,
  status
)
values (
  '77777777-7777-4777-8777-777777777777',
  '<ORG_B_UUID>',
  '<USER_B_UUID>',
  'org-b-member@example.test',
  'google-sub-b',
  'v1.k1.placeholder.iv.tag.ciphertext',
  'v1.k1.placeholder.iv.tag.ciphertext',
  'connected'
);

insert into public.email_send_attempts (
  id,
  organization_id,
  lead_id,
  email_draft_id,
  gmail_connection_id,
  sender_email,
  recipient,
  subject,
  status
)
values (
  '88888888-8888-4888-8888-888888888888',
  '<ORG_B_UUID>',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  '77777777-7777-4777-8777-777777777777',
  'org-b-member@example.test',
  'rls-b@example.test',
  'RLS test send B',
  'failed'
);

insert into public.inbound_emails (
  id,
  organization_id,
  gmail_connection_id,
  gmail_message_id,
  sender_email,
  subject,
  message_timestamp,
  body_text,
  processing_status
)
values (
  '99999999-9999-4999-8999-999999999999',
  '<ORG_B_UUID>',
  '77777777-7777-4777-8777-777777777777',
  'gmail-msg-b',
  'rls-b@example.test',
  'RLS inbound B',
  now(),
  'Temporary inbound RLS content.',
  'unmatched'
);

insert into public.organization_profiles (
  organization_id,
  business_name,
  services_offered
)
values (
  '<ORG_B_UUID>',
  'Org B Studio',
  'Temporary RLS profile services.'
);

insert into public.lead_qualifications (
  id,
  organization_id,
  lead_id,
  status,
  score,
  temperature,
  intent,
  urgency,
  budget_signal,
  fit,
  summary,
  positive_signals,
  negative_signals,
  missing_information,
  recommended_action,
  reasoning,
  model
)
values
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    '<ORG_A_UUID>',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'completed',
    70,
    'warm',
    'Asked about agency services.',
    'medium',
    'unknown',
    'moderate',
    'Temporary Org A qualification result.',
    '["Asked about services"]'::jsonb,
    '[]'::jsonb,
    '["Budget"]'::jsonb,
    'Ask for project scope and budget.',
    'The sample inquiry has limited detail.',
    'rls-test-model'
  ),
  (
    'ffffffff-ffff-4fff-8fff-ffffffffffff',
    '<ORG_B_UUID>',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'completed',
    65,
    'warm',
    'Asked about agency services.',
    'low',
    'unknown',
    'moderate',
    'Temporary Org B qualification result.',
    '[]'::jsonb,
    '[]'::jsonb,
    '["Timeline"]'::jsonb,
    'Ask for project timeline.',
    'The sample inquiry has limited detail.',
    'rls-test-model'
  );

insert into public.ai_usage_logs (
  id,
  organization_id,
  lead_id,
  provider,
  model,
  input_tokens,
  output_tokens,
  status
)
values
  (
    '11111111-1111-4111-8111-111111111111',
    '<ORG_A_UUID>',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'openai',
    'rls-test-model',
    100,
    40,
    'succeeded'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    '<ORG_B_UUID>',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'openai',
    'rls-test-model',
    120,
    35,
    'succeeded'
  );

insert into public.organization_members (organization_id, user_id, role)
values
  ('<ORG_A_UUID>', '<USER_C_UUID>', 'admin'),
  ('<ORG_A_UUID>', '<USER_D_UUID>', 'member');

set local role authenticated;

select set_config('request.jwt.claim.sub', '<USER_A_UUID>', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"<USER_A_UUID>","role":"authenticated"}',
  true
);

do $test$
declare
  affected_rows bigint;
begin
  if (select count(*) from public.organizations where id = '<ORG_A_UUID>') <> 1
    or (select count(*) from public.organizations where id = '<ORG_B_UUID>') <> 0 then
    raise exception 'Org A user organization visibility check failed';
  end if;

  if (select count(*) from public.leads where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 1
    or (select count(*) from public.leads where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') <> 0
    or (select count(*) from public.followup_tasks where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') <> 0
    or (select count(*) from public.organization_notifications where organization_id = '<ORG_B_UUID>') <> 0
    or (select count(*) from public.followup_recommendations where organization_id = '<ORG_B_UUID>') <> 0
    or (select count(*) from public.email_drafts where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd') <> 0
    or (select count(*) from public.gmail_connections where id = '77777777-7777-4777-8777-777777777777') <> 0
    or (select count(*) from public.email_send_attempts where id = '88888888-8888-4888-8888-888888888888') <> 0
    or (select count(*) from public.inbound_emails where id = '99999999-9999-4999-8999-999999999999') <> 0
    or (select count(*) from public.organization_profiles where organization_id = '<ORG_B_UUID>') <> 0
    or (select count(*) from public.lead_qualifications where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') <> 1
    or (select count(*) from public.lead_qualifications where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff') <> 0
    or (select count(*) from public.ai_usage_logs where id = '11111111-1111-4111-8111-111111111111') <> 1
    or (select count(*) from public.ai_usage_logs where id = '22222222-2222-4222-8222-222222222222') <> 0 then
    raise exception 'Org A user can see cross-tenant records';
  end if;

  update public.leads
  set message = 'cross-tenant update attempt'
  where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'Org A user updated an Org B lead';
  end if;

  delete from public.email_drafts
  where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'Org A user deleted an Org B email draft';
  end if;

  update public.email_drafts
  set status = 'approved',
      approved_by = '<USER_A_UUID>',
      approved_at = now()
  where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'Org A user approved an Org B email draft';
  end if;

  begin
    insert into public.organization_profiles (
      organization_id,
      business_name
    )
    values ('<ORG_B_UUID>', 'Unauthorized profile');
    raise exception 'Org A user inserted an Org B agency profile';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform encrypted_access_token
    from public.gmail_connections
    where id = '77777777-7777-4777-8777-777777777777';
    raise exception 'Authenticated client selected an encrypted Gmail token';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.email_send_attempts (
      organization_id,
      lead_id,
      email_draft_id,
      sender_email,
      recipient,
      subject,
      status
    )
    values (
      '<ORG_A_UUID>',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      'org-a-member@example.test',
      'rls-a@example.test',
      'Unauthorized send',
      'sending'
    );
    raise exception 'Org A user inserted a send attempt without a grant';
  exception when insufficient_privilege then
    null;
  end;

  delete from public.leads
  where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'Org A user deleted an Org B lead';
  end if;

  begin
    insert into public.ai_usage_logs (
      organization_id,
      lead_id,
      provider,
      status
    )
    values (
      '<ORG_B_UUID>',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'openai',
      'succeeded'
    );
    raise exception 'Org A user inserted an Org B AI usage record';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.fail_lead_qualification(
      'ffffffff-ffff-4fff-8fff-ffffffffffff',
      'interrupted'
    );
    raise exception 'Org A user changed an Org B qualification status';
  exception when insufficient_privilege then
    null;
  end;

  if (select total_leads from public.get_lead_stats('<ORG_B_UUID>')) <> 0
    or (select count(*) from public.list_organization_member_options(
      '<ORG_B_UUID>'
    )) <> 0 then
    raise exception 'Org A user accessed Org B lead/member summaries';
  end if;

  begin
    insert into public.leads (
      organization_id,
      assigned_to,
      name,
      email
    )
    values (
      '<ORG_A_UUID>',
      '<USER_B_UUID>',
      'Cross-organization assignment attempt',
      'assignment@example.test'
    );
    raise exception 'Org A user assigned a lead to an Org B user';
  exception when foreign_key_violation then
    null;
  end;

  begin
    insert into public.leads (organization_id, name, email)
    values ('<ORG_B_UUID>', 'Unauthorized lead', 'unauthorized@example.test');
    raise exception 'Org A user inserted a lead into Org B';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.organization_members (organization_id, user_id, role)
    values ('<ORG_B_UUID>', '<USER_A_UUID>', 'owner');
    raise exception 'Org A user inserted an unauthorized membership';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.remove_organization_member(
      '<ORG_A_UUID>',
      '<USER_A_UUID>'
    );
    raise exception 'The only owner was removed';
  exception when check_violation then
    null;
  end;
end
$test$;

select set_config('request.jwt.claim.sub', '<USER_C_UUID>', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"<USER_C_UUID>","role":"authenticated"}',
  true
);

do $test$
begin
  begin
    perform public.set_organization_member_role(
      '<ORG_A_UUID>',
      '<USER_A_UUID>',
      'admin'
    );
    raise exception 'An admin changed an owner role';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.add_organization_member(
      '<ORG_A_UUID>',
      '<USER_B_UUID>',
      'owner'
    );
    raise exception 'An admin added an owner';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;

select set_config('request.jwt.claim.sub', '<USER_D_UUID>', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"<USER_D_UUID>","role":"authenticated"}',
  true
);

do $test$
begin
  begin
    perform public.add_organization_member(
      '<ORG_A_UUID>',
      '<USER_D_UUID>',
      'owner'
    );
    raise exception 'An ordinary member added an owner';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.set_organization_member_role(
      '<ORG_A_UUID>',
      '<USER_D_UUID>',
      'owner'
    );
    raise exception 'An ordinary member promoted themselves';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.remove_organization_member(
      '<ORG_A_UUID>',
      '<USER_C_UUID>'
    );
    raise exception 'An ordinary member removed an admin';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.organization_profiles (
      organization_id,
      business_name
    )
    values ('<ORG_A_UUID>', 'Member profile write');
    raise exception 'An ordinary member wrote the agency profile';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;

select set_config('request.jwt.claim.sub', '<USER_B_UUID>', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"<USER_B_UUID>","role":"authenticated"}',
  true
);

do $test$
begin
  if (select count(*) from public.organizations where id = '<ORG_B_UUID>') <> 1
    or (select count(*) from public.organizations where id = '<ORG_A_UUID>') <> 0
    or (select count(*) from public.leads where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') <> 1
    or (select count(*) from public.leads where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 0 then
    raise exception 'Org B user visibility check failed';
  end if;
end
$test$;

rollback;
