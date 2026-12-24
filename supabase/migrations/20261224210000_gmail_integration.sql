-- Gmail member connections, encrypted tokens, and recorded send attempts.
-- Authenticated clients still cannot mark a draft as sent. A draft may move
-- from approved to sent only after a recorded successful send attempt.

create type public.gmail_connection_scope as enum ('member', 'organization');
create type public.gmail_connection_status as enum (
  'connected',
  'disconnected',
  'revoked',
  'error'
);
create type public.email_send_status as enum (
  'pending',
  'sending',
  'sent',
  'failed',
  'unknown'
);

alter table public.email_drafts
  add constraint email_drafts_organization_id_id_key
  unique (organization_id, id);

create table public.gmail_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  user_id uuid
    references auth.users(id) on delete cascade,
  scope public.gmail_connection_scope not null default 'member',
  provider text not null default 'gmail'
    check (provider = 'gmail'),
  email_address text not null
    check (char_length(btrim(email_address)) between 3 and 320),
  provider_account_id text not null
    check (char_length(btrim(provider_account_id)) between 1 and 255),
  encrypted_access_token text
    check (
      encrypted_access_token is null
      or char_length(encrypted_access_token) between 16 and 8000
    ),
  encrypted_refresh_token text
    check (
      encrypted_refresh_token is null
      or char_length(encrypted_refresh_token) between 16 and 8000
    ),
  token_expires_at timestamptz,
  status public.gmail_connection_status not null default 'connected',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gmail_connections_organization_id_id_key
    unique (organization_id, id),
  constraint gmail_connections_member_user_required
    check (
      (scope = 'member' and user_id is not null)
      or (scope = 'organization')
    ),
  constraint gmail_connections_connected_tokens
    check (
      status <> 'connected'
      or (
        encrypted_access_token is not null
        and encrypted_refresh_token is not null
      )
    )
);

create unique index gmail_connections_member_org_user_key
  on public.gmail_connections (organization_id, user_id)
  where scope = 'member' and user_id is not null;

create unique index gmail_connections_organization_inbox_key
  on public.gmail_connections (organization_id)
  where scope = 'organization';

create index gmail_connections_organization_status_idx
  on public.gmail_connections (organization_id, status);

create table public.email_send_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  email_draft_id uuid not null,
  gmail_connection_id uuid,
  sent_by uuid references auth.users(id) on delete set null,
  sender_email text not null
    check (char_length(btrim(sender_email)) between 3 and 320),
  recipient text not null
    check (char_length(btrim(recipient)) between 3 and 320),
  subject text not null
    check (char_length(btrim(subject)) between 1 and 998),
  status public.email_send_status not null default 'pending',
  provider_message_id text
    check (
      provider_message_id is null
      or char_length(btrim(provider_message_id)) between 1 and 255
    ),
  error_code text
    check (error_code is null or char_length(error_code) between 1 and 80),
  error_message text
    check (
      error_message is null
      or char_length(error_message) between 1 and 500
    ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_send_attempts_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete cascade,
  constraint email_send_attempts_draft_fkey
    foreign key (organization_id, email_draft_id)
    references public.email_drafts(organization_id, id)
    on delete cascade,
  constraint email_send_attempts_connection_fkey
    foreign key (organization_id, gmail_connection_id)
    references public.gmail_connections(organization_id, id)
    on delete set null (gmail_connection_id)
);

create unique index email_send_attempts_active_draft_key
  on public.email_send_attempts (email_draft_id)
  where status in ('pending', 'sending', 'sent', 'unknown');

create index email_send_attempts_organization_lead_created_idx
  on public.email_send_attempts (organization_id, lead_id, created_at desc);
create index email_send_attempts_draft_created_idx
  on public.email_send_attempts (email_draft_id, created_at desc);
create index email_send_attempts_connection_idx
  on public.email_send_attempts (gmail_connection_id);

create trigger gmail_connections_set_updated_at
before update on public.gmail_connections
for each row execute function private.set_updated_at();

create trigger email_send_attempts_set_updated_at
before update on public.email_send_attempts
for each row execute function private.set_updated_at();

create function private.guard_gmail_connection_write()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE' then
    if new.organization_id is distinct from old.organization_id
      or new.user_id is distinct from old.user_id
      or new.scope is distinct from old.scope
      or new.provider is distinct from old.provider then
      raise exception 'Gmail connection identity cannot be changed'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;

create trigger gmail_connections_guard_write
before update on public.gmail_connections
for each row execute function private.guard_gmail_connection_write();

create or replace function private.guard_email_draft_write()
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

  if old.status = 'sent' then
    raise exception 'Sent emails cannot be changed'
      using errcode = '23514';
  end if;

  if new.status = 'sent' then
    if old.status is distinct from 'approved' then
      raise exception 'Only an approved draft can be marked sent'
        using errcode = '23514';
    end if;
    if new.subject is distinct from old.subject
      or new.body is distinct from old.body
      or new.tone is distinct from old.tone
      or new.objective is distinct from old.objective
      or new.lead_id is distinct from old.lead_id
      or new.organization_id is distinct from old.organization_id then
      raise exception 'A sent draft cannot change its content'
        using errcode = '23514';
    end if;
    if not exists (
      select 1
      from public.email_send_attempts as attempt
      where attempt.email_draft_id = new.id
        and attempt.organization_id = new.organization_id
        and attempt.lead_id = new.lead_id
        and attempt.status = 'sent'
        and attempt.provider_message_id is not null
    ) then
      raise exception 'A recorded send is required before a draft can be marked sent'
        using errcode = '23514';
    end if;
    new.approved_by := old.approved_by;
    new.approved_at := old.approved_at;
    new.rejected_by := null;
    new.rejected_at := null;
    return new;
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

create function public.complete_approved_email_send(
  p_attempt_id uuid,
  p_provider_message_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  attempt public.email_send_attempts%rowtype;
  draft public.email_drafts%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Email send completion is restricted to the server'
      using errcode = '42501';
  end if;

  if p_provider_message_id is null
    or char_length(btrim(p_provider_message_id)) < 1 then
    raise exception 'A provider message ID is required'
      using errcode = '23514';
  end if;

  select *
  into attempt
  from public.email_send_attempts
  where id = p_attempt_id
  for update;

  if not found then
    return false;
  end if;

  if attempt.status not in ('sending', 'unknown') then
    return false;
  end if;

  select *
  into draft
  from public.email_drafts
  where id = attempt.email_draft_id
    and organization_id = attempt.organization_id
  for update;

  if not found then
    return false;
  end if;

  if draft.status = 'sent' then
    update public.email_send_attempts
    set status = 'sent',
        provider_message_id = btrim(p_provider_message_id),
        error_code = null,
        error_message = null
    where id = p_attempt_id;
    return true;
  end if;

  if draft.status is distinct from 'approved' then
    return false;
  end if;

  update public.email_send_attempts
  set status = 'sent',
      provider_message_id = btrim(p_provider_message_id),
      error_code = null,
      error_message = null
  where id = p_attempt_id;

  update public.email_drafts
  set status = 'sent'
  where id = draft.id
    and organization_id = draft.organization_id
    and status = 'approved';

  if not found then
    raise exception 'Approved draft could not be marked sent'
      using errcode = '23514';
  end if;

  return true;
end;
$function$;

revoke all on function public.complete_approved_email_send(uuid, text)
  from public, anon, authenticated;
grant execute on function public.complete_approved_email_send(uuid, text)
  to service_role;

alter table public.gmail_connections enable row level security;
alter table public.email_send_attempts enable row level security;

create policy gmail_connections_read_own
on public.gmail_connections for select to authenticated
using (
  (select private.is_organization_member(organization_id))
  and (
    (scope = 'member' and user_id = (select auth.uid()))
    or scope = 'organization'
  )
);

create policy email_send_attempts_read_member
on public.email_send_attempts for select to authenticated
using ((select private.is_organization_member(organization_id)));

revoke all on table public.gmail_connections from public, anon, authenticated;
revoke all on table public.email_send_attempts from public, anon, authenticated;

grant select (
  id,
  organization_id,
  user_id,
  scope,
  provider,
  email_address,
  provider_account_id,
  token_expires_at,
  status,
  created_at,
  updated_at
) on public.gmail_connections to authenticated;

grant select on public.email_send_attempts to authenticated;

grant select, insert, update, delete on public.gmail_connections to service_role;
grant select, insert, update, delete on public.email_send_attempts to service_role;
grant select, update on public.email_drafts to service_role;
grant select on public.leads to service_role;
grant select on public.organization_members to service_role;

grant usage on type
  public.gmail_connection_scope,
  public.gmail_connection_status,
  public.email_send_status
to authenticated;
