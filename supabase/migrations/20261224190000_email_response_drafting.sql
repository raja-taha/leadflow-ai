-- Agency profile fields and AI email-draft metadata. Existing draft statuses
-- are preserved. Authenticated clients still cannot mark a draft as sent.

create table public.organization_profiles (
  organization_id uuid primary key
    references public.organizations(id) on delete cascade,
  business_name text
    check (
      business_name is null
      or char_length(btrim(business_name)) between 2 and 120
    ),
  business_description text
    check (
      business_description is null
      or char_length(btrim(business_description)) between 1 and 2000
    ),
  website_url text
    check (
      website_url is null
      or (
        char_length(btrim(website_url)) between 8 and 500
        and website_url ~* '^https?://[^[:space:]]+$'
      )
    ),
  services_offered text
    check (
      services_offered is null
      or char_length(btrim(services_offered)) between 1 and 2000
    ),
  target_audience text
    check (
      target_audience is null
      or char_length(btrim(target_audience)) between 1 and 1000
    ),
  email_signature text
    check (
      email_signature is null
      or char_length(btrim(email_signature)) between 1 and 1000
    ),
  default_email_tone text
    check (
      default_email_tone is null
      or default_email_tone in (
        'professional',
        'friendly',
        'conversational',
        'persuasive',
        'formal'
      )
    ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.email_drafts
  add column tone text
    check (
      tone is null
      or tone in (
        'professional',
        'friendly',
        'conversational',
        'persuasive',
        'formal'
      )
    ),
  add column objective text
    check (
      objective is null
      or objective in (
        'answer_inquiry',
        'request_missing_information',
        'schedule_discovery_call',
        'initial_project_discussion',
        'follow_up'
      )
    ),
  add column personalization_notes jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(personalization_notes) = 'array'
          then jsonb_array_length(personalization_notes) <= 8
        else false
      end
    ),
  add column missing_information_warnings jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(missing_information_warnings) = 'array'
          then jsonb_array_length(missing_information_warnings) <= 12
        else false
      end
    ),
  add column created_by uuid references auth.users(id) on delete set null,
  add column approved_by uuid references auth.users(id) on delete set null,
  add column approved_at timestamptz,
  add column rejected_by uuid references auth.users(id) on delete set null,
  add column rejected_at timestamptz;

-- Existing approved/rejected/sent rows may not have actor timestamps yet.
-- New writes are enforced by the trigger below rather than a retroactive check.

create index email_drafts_organization_lead_created_idx
  on public.email_drafts (organization_id, lead_id, created_at desc);

create trigger organization_profiles_set_updated_at
before update on public.organization_profiles
for each row execute function private.set_updated_at();

create function private.guard_email_draft_write()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  actor uuid := (select auth.uid());
  content_changed boolean;
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'draft' then
      raise exception 'Email drafts must be created in draft status'
        using errcode = '23514';
    end if;
    new.approved_by := null;
    new.approved_at := null;
    new.rejected_by := null;
    new.rejected_at := null;
    return new;
  end if;

  if old.status = 'sent' or new.status = 'sent' then
    raise exception 'Email sending is not enabled'
      using errcode = '23514';
  end if;

  content_changed :=
    new.subject is distinct from old.subject
    or new.body is distinct from old.body
    or new.tone is distinct from old.tone
    or new.objective is distinct from old.objective;

  if old.status = 'approved' and content_changed then
    new.status := 'draft';
    new.approved_by := null;
    new.approved_at := null;
  end if;

  if new.status = 'approved' then
    if actor is null or new.approved_by is distinct from actor then
      raise exception 'Draft approval must record the signed-in member'
        using errcode = '42501';
    end if;
    new.approved_at := coalesce(new.approved_at, now());
    new.rejected_by := null;
    new.rejected_at := null;
  elsif new.status = 'rejected' then
    if actor is null or new.rejected_by is distinct from actor then
      raise exception 'Draft rejection must record the signed-in member'
        using errcode = '42501';
    end if;
    new.rejected_at := coalesce(new.rejected_at, now());
    new.approved_by := null;
    new.approved_at := null;
  else
    new.approved_by := null;
    new.approved_at := null;
    if content_changed or new.status = 'draft' then
      new.rejected_by := null;
      new.rejected_at := null;
    end if;
  end if;

  return new;
end;
$function$;

create trigger email_drafts_guard_write
before insert or update on public.email_drafts
for each row execute function private.guard_email_draft_write();

alter table public.organization_profiles enable row level security;

create policy organization_profiles_read_member
on public.organization_profiles for select to authenticated
using ((select private.is_organization_member(organization_id)));

create policy organization_profiles_insert_admin
on public.organization_profiles for insert to authenticated
with check ((select private.has_organization_role(
  organization_id,
  array['owner', 'admin']::public.organization_role[]
)));

create policy organization_profiles_update_admin
on public.organization_profiles for update to authenticated
using ((select private.has_organization_role(
  organization_id,
  array['owner', 'admin']::public.organization_role[]
)))
with check ((select private.has_organization_role(
  organization_id,
  array['owner', 'admin']::public.organization_role[]
)));

revoke all on table public.organization_profiles from public, anon, authenticated;
grant select on public.organization_profiles to authenticated;
grant insert (
  organization_id,
  business_name,
  business_description,
  website_url,
  services_offered,
  target_audience,
  email_signature,
  default_email_tone
) on public.organization_profiles to authenticated;
grant update (
  business_name,
  business_description,
  website_url,
  services_offered,
  target_audience,
  email_signature,
  default_email_tone
) on public.organization_profiles to authenticated;

grant insert (
  tone,
  objective,
  personalization_notes,
  missing_information_warnings,
  created_by
) on public.email_drafts to authenticated;
grant update (
  tone,
  objective,
  personalization_notes,
  missing_information_warnings,
  approved_by,
  approved_at,
  rejected_by,
  rejected_at
) on public.email_drafts to authenticated;
