-- Qualification completion and failure must not be callable by browser
-- sessions. The application verifies membership, then writes through the
-- server-only service role.

create or replace function public.complete_lead_qualification(
  p_qualification_id uuid,
  p_score integer,
  p_temperature public.lead_temperature,
  p_intent text,
  p_urgency text,
  p_budget_signal text,
  p_fit text,
  p_summary text,
  p_positive_signals jsonb,
  p_negative_signals jsonb,
  p_missing_information jsonb,
  p_recommended_action text,
  p_reasoning text,
  p_model text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  qualification public.lead_qualifications%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Qualification writes are restricted to the server'
      using errcode = '42501';
  end if;

  select *
  into qualification
  from public.lead_qualifications
  where id = p_qualification_id
  for update;

  if not found then
    return false;
  end if;

  if qualification.status <> 'pending' then
    return false;
  end if;

  update public.leads
  set temperature = p_temperature
  where organization_id = qualification.organization_id
    and id = qualification.lead_id;

  if not found then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;

  update public.lead_qualifications
  set status = 'completed',
      score = p_score,
      temperature = p_temperature,
      intent = p_intent,
      urgency = p_urgency,
      budget_signal = p_budget_signal,
      fit = p_fit,
      summary = p_summary,
      positive_signals = p_positive_signals,
      negative_signals = p_negative_signals,
      missing_information = p_missing_information,
      recommended_action = p_recommended_action,
      reasoning = p_reasoning,
      model = p_model,
      error_code = null
  where id = p_qualification_id;

  return true;
end;
$function$;

create or replace function public.fail_lead_qualification(
  p_qualification_id uuid,
  p_error_code text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  qualification public.lead_qualifications%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Qualification writes are restricted to the server'
      using errcode = '42501';
  end if;

  select *
  into qualification
  from public.lead_qualifications
  where id = p_qualification_id
  for update;

  if not found then
    return false;
  end if;

  if p_error_code not in (
    'provider_error',
    'rate_limited',
    'timed_out',
    'invalid_output',
    'interrupted',
    'persistence_error'
  ) then
    raise exception 'Invalid qualification error code' using errcode = '22023';
  end if;

  update public.lead_qualifications
  set status = 'failed',
      error_code = p_error_code
  where id = p_qualification_id
    and status = 'pending';

  return found;
end;
$function$;

revoke all on function public.complete_lead_qualification(
  uuid,
  integer,
  public.lead_temperature,
  text,
  text,
  text,
  text,
  text,
  jsonb,
  jsonb,
  jsonb,
  text,
  text,
  text
) from public, anon, authenticated;
revoke all on function public.fail_lead_qualification(uuid, text)
  from public, anon, authenticated;
grant execute on function public.complete_lead_qualification(
  uuid,
  integer,
  public.lead_temperature,
  text,
  text,
  text,
  text,
  text,
  jsonb,
  jsonb,
  jsonb,
  text,
  text,
  text
) to service_role;
grant execute on function public.fail_lead_qualification(uuid, text)
  to service_role;
