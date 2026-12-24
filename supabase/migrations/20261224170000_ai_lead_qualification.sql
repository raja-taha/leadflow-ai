create table public.lead_qualifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  lead_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'failed')),
  score integer check (score between 0 and 100),
  temperature public.lead_temperature,
  intent text check (char_length(intent) <= 280),
  urgency text check (urgency in ('low', 'medium', 'high')),
  budget_signal text
    check (budget_signal in ('unknown', 'low', 'medium', 'high')),
  fit text check (fit in ('poor', 'moderate', 'good', 'excellent')),
  summary text check (char_length(summary) <= 600),
  positive_signals jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(positive_signals) = 'array'
          then jsonb_array_length(positive_signals) <= 6
        else false
      end
    ),
  negative_signals jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(negative_signals) = 'array'
          then jsonb_array_length(negative_signals) <= 6
        else false
      end
    ),
  missing_information jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(missing_information) = 'array'
          then jsonb_array_length(missing_information) <= 8
        else false
      end
    ),
  recommended_action text check (char_length(recommended_action) <= 400),
  reasoning text check (char_length(reasoning) <= 800),
  model text check (char_length(model) <= 100),
  error_code text
    check (error_code in (
      'provider_error',
      'rate_limited',
      'timed_out',
      'invalid_output',
      'interrupted',
      'persistence_error'
    )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lead_qualifications_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete cascade,
  constraint lead_qualifications_state_valid check (
    (
      status = 'pending'
      and score is null
      and temperature is null
      and intent is null
      and urgency is null
      and budget_signal is null
      and fit is null
      and summary is null
      and recommended_action is null
      and reasoning is null
      and model is null
      and error_code is null
    )
    or (
      status = 'completed'
      and score is not null
      and temperature is not null
      and intent is not null
      and urgency is not null
      and budget_signal is not null
      and fit is not null
      and summary is not null
      and recommended_action is not null
      and reasoning is not null
      and model is not null
      and error_code is null
    )
    or (
      status = 'failed'
      and score is null
      and temperature is null
      and intent is null
      and urgency is null
      and budget_signal is null
      and fit is null
      and summary is null
      and recommended_action is null
      and reasoning is null
      and model is null
      and error_code is not null
    )
  )
);

create unique index lead_qualifications_one_pending_per_lead
  on public.lead_qualifications (organization_id, lead_id)
  where status = 'pending';
create index lead_qualifications_history_idx
  on public.lead_qualifications (organization_id, lead_id, created_at desc);
create trigger lead_qualifications_set_updated_at
before update on public.lead_qualifications
for each row execute function private.set_updated_at();

alter table public.lead_qualifications enable row level security;

create policy lead_qualifications_read_member
on public.lead_qualifications for select to authenticated
using ((select private.is_organization_member(organization_id)));

create policy lead_qualifications_insert_pending_member
on public.lead_qualifications for insert to authenticated
with check (
  status = 'pending'
  and (select private.is_organization_member(organization_id))
  and exists (
    select 1
    from public.leads as lead
    where lead.organization_id = lead_qualifications.organization_id
      and lead.id = lead_qualifications.lead_id
  )
);

create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  lead_id uuid not null,
  provider text not null check (char_length(btrim(provider)) between 1 and 40),
  model text check (model is null or char_length(model) <= 100),
  input_tokens integer check (input_tokens between 0 and 100000),
  output_tokens integer check (output_tokens between 0 and 100000),
  status text not null
    check (status in (
      'succeeded',
      'failed',
      'rate_limited',
      'timed_out',
      'invalid_output',
      'persistence_failed'
    )),
  created_at timestamptz not null default now(),
  constraint ai_usage_logs_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete cascade
);

create index ai_usage_logs_organization_created_idx
  on public.ai_usage_logs (organization_id, created_at desc);

alter table public.ai_usage_logs enable row level security;

create policy ai_usage_logs_read_member
on public.ai_usage_logs for select to authenticated
using ((select private.is_organization_member(organization_id)));

create policy ai_usage_logs_insert_member
on public.ai_usage_logs for insert to authenticated
with check (
  (select private.is_organization_member(organization_id))
  and exists (
    select 1
    from public.leads as lead
    where lead.organization_id = ai_usage_logs.organization_id
      and lead.id = ai_usage_logs.lead_id
  )
);

revoke all on table public.lead_qualifications
  from public, anon, authenticated;
grant select on public.lead_qualifications to authenticated;
grant insert (organization_id, lead_id, status)
  on public.lead_qualifications to authenticated;

revoke all on table public.ai_usage_logs from public, anon, authenticated;
grant select on public.ai_usage_logs to authenticated;
grant insert (
  organization_id,
  lead_id,
  provider,
  model,
  input_tokens,
  output_tokens,
  status
) on public.ai_usage_logs to authenticated;

create function public.complete_lead_qualification(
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
  select *
  into qualification
  from public.lead_qualifications
  where id = p_qualification_id
  for update;

  if not found then
    return false;
  end if;

  if not (select private.is_organization_member(qualification.organization_id)) then
    raise exception 'Organization membership required' using errcode = '42501';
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

create function public.fail_lead_qualification(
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
  select *
  into qualification
  from public.lead_qualifications
  where id = p_qualification_id
  for update;

  if not found then
    return false;
  end if;

  if not (select private.is_organization_member(qualification.organization_id)) then
    raise exception 'Organization membership required' using errcode = '42501';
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
) from public, anon;
revoke all on function public.fail_lead_qualification(uuid, text)
  from public, anon;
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
) to authenticated;
grant execute on function public.fail_lead_qualification(uuid, text)
  to authenticated;
