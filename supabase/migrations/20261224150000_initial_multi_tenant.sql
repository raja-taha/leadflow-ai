create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create type public.organization_role as enum ('owner', 'admin', 'member');
create type public.lead_status as enum (
  'new',
  'contacted',
  'qualified',
  'converted',
  'lost'
);
create type public.lead_temperature as enum ('hot', 'warm', 'cold');
create type public.followup_status as enum ('pending', 'completed', 'cancelled');
create type public.email_draft_status as enum (
  'draft',
  'approved',
  'rejected',
  'sent'
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  user_id uuid not null
    references auth.users(id) on delete restrict,
  role public.organization_role not null default 'member',
  created_at timestamptz not null default now(),
  constraint organization_members_organization_user_key
    unique (organization_id, user_id)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  email text not null check (char_length(btrim(email)) between 3 and 320),
  phone text,
  company text,
  source text,
  message text,
  status public.lead_status not null default 'new',
  temperature public.lead_temperature not null default 'warm',
  assigned_to uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leads_organization_id_id_key unique (organization_id, id),
  constraint leads_assigned_member_fkey
    foreign key (organization_id, assigned_to)
    references public.organization_members(organization_id, user_id)
    on delete set null (assigned_to)
);

create table public.followup_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  assigned_to uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text,
  due_at timestamptz not null,
  status public.followup_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint followup_tasks_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete cascade,
  constraint followup_tasks_assigned_member_fkey
    foreign key (organization_id, assigned_to)
    references public.organization_members(organization_id, user_id)
    on delete set null (assigned_to)
);

create table public.email_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  subject text not null check (char_length(btrim(subject)) between 1 and 998),
  body text not null check (char_length(btrim(body)) > 0),
  status public.email_draft_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_drafts_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete cascade
);

create index organization_members_user_id_idx
  on public.organization_members(user_id);
create index leads_organization_created_idx
  on public.leads(organization_id, created_at desc);
create index leads_organization_status_idx
  on public.leads(organization_id, status);
create index followup_tasks_organization_due_idx
  on public.followup_tasks(organization_id, due_at);
create index followup_tasks_lead_id_idx
  on public.followup_tasks(lead_id);
create index email_drafts_organization_created_idx
  on public.email_drafts(organization_id, created_at desc);
create index email_drafts_lead_id_idx
  on public.email_drafts(lead_id);

create function private.is_organization_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.organization_members as member
    where member.organization_id = p_organization_id
      and member.user_id = (select auth.uid())
  );
$function$;

create function private.has_organization_role(
  p_organization_id uuid,
  p_roles public.organization_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.organization_members as member
    where member.organization_id = p_organization_id
      and member.user_id = (select auth.uid())
      and member.role = any (p_roles)
  );
$function$;

revoke all on function private.is_organization_member(uuid) from public, anon;
revoke all on function private.has_organization_role(
  uuid,
  public.organization_role[]
) from public, anon;
grant execute on function private.is_organization_member(uuid) to authenticated;
grant execute on function private.has_organization_role(
  uuid,
  public.organization_role[]
) to authenticated;

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

create trigger organizations_set_updated_at
before update on public.organizations
for each row execute function private.set_updated_at();
create trigger leads_set_updated_at
before update on public.leads
for each row execute function private.set_updated_at();
create trigger followup_tasks_set_updated_at
before update on public.followup_tasks
for each row execute function private.set_updated_at();
create trigger email_drafts_set_updated_at
before update on public.email_drafts
for each row execute function private.set_updated_at();

create function public.create_organization_with_owner(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  caller_id uuid := auth.uid();
  new_organization_id uuid;
begin
  if caller_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  insert into public.organizations (name, slug)
  values (btrim(p_name), lower(btrim(p_slug)))
  returning id into new_organization_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (new_organization_id, caller_id, 'owner');

  return new_organization_id;
end;
$function$;

create function public.add_organization_member(
  p_organization_id uuid,
  p_user_id uuid,
  p_role public.organization_role default 'member'
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  caller_role public.organization_role;
begin
  perform 1
  from public.organizations
  where id = p_organization_id
  for update;

  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  select member.role into caller_role
  from public.organization_members as member
  where member.organization_id = p_organization_id
    and member.user_id = auth.uid();

  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Organization administrator access required'
      using errcode = '42501';
  end if;

  if caller_role = 'admin' and p_role <> 'member' then
    raise exception 'Admins may only add members' using errcode = '42501';
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (p_organization_id, p_user_id, p_role);
end;
$function$;

create function public.set_organization_member_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_role public.organization_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  caller_role public.organization_role;
  target_role public.organization_role;
  owner_count bigint;
begin
  perform 1
  from public.organizations
  where id = p_organization_id
  for update;

  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  select member.role into caller_role
  from public.organization_members as member
  where member.organization_id = p_organization_id
    and member.user_id = auth.uid();

  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Organization administrator access required'
      using errcode = '42501';
  end if;

  select member.role into target_role
  from public.organization_members as member
  where member.organization_id = p_organization_id
    and member.user_id = p_user_id;

  if target_role is null then
    raise exception 'Organization member not found' using errcode = 'P0002';
  end if;

  if caller_role = 'admin'
    and (target_role <> 'member' or p_role <> 'member') then
    raise exception 'Admins may only manage member roles'
      using errcode = '42501';
  end if;

  if target_role = 'owner' and p_role <> 'owner' then
    select count(*) into owner_count
    from public.organization_members as member
    where member.organization_id = p_organization_id
      and member.role = 'owner';

    if owner_count <= 1 then
      raise exception 'An organization must retain an owner'
        using errcode = '23514';
    end if;
  end if;

  update public.organization_members
  set role = p_role
  where organization_id = p_organization_id
    and user_id = p_user_id;
end;
$function$;

create function public.remove_organization_member(
  p_organization_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  caller_role public.organization_role;
  target_role public.organization_role;
  owner_count bigint;
begin
  perform 1
  from public.organizations
  where id = p_organization_id
  for update;

  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  select member.role into caller_role
  from public.organization_members as member
  where member.organization_id = p_organization_id
    and member.user_id = auth.uid();

  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Organization administrator access required'
      using errcode = '42501';
  end if;

  select member.role into target_role
  from public.organization_members as member
  where member.organization_id = p_organization_id
    and member.user_id = p_user_id;

  if target_role is null then
    raise exception 'Organization member not found' using errcode = 'P0002';
  end if;

  if caller_role = 'admin' and target_role <> 'member' then
    raise exception 'Admins may only remove members' using errcode = '42501';
  end if;

  if target_role = 'owner' then
    select count(*) into owner_count
    from public.organization_members as member
    where member.organization_id = p_organization_id
      and member.role = 'owner';

    if owner_count <= 1 then
      raise exception 'An organization must retain an owner'
        using errcode = '23514';
    end if;
  end if;

  delete from public.organization_members
  where organization_id = p_organization_id
    and user_id = p_user_id;
end;
$function$;

revoke all on function public.create_organization_with_owner(text, text)
  from public, anon;
revoke all on function public.add_organization_member(
  uuid,
  uuid,
  public.organization_role
) from public, anon;
revoke all on function public.set_organization_member_role(
  uuid,
  uuid,
  public.organization_role
) from public, anon;
revoke all on function public.remove_organization_member(uuid, uuid)
  from public, anon;
grant execute on function public.create_organization_with_owner(text, text)
  to authenticated;
grant execute on function public.add_organization_member(
  uuid,
  uuid,
  public.organization_role
) to authenticated;
grant execute on function public.set_organization_member_role(
  uuid,
  uuid,
  public.organization_role
) to authenticated;
grant execute on function public.remove_organization_member(uuid, uuid)
  to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.leads enable row level security;
alter table public.followup_tasks enable row level security;
alter table public.email_drafts enable row level security;

create policy organizations_read_member
on public.organizations for select to authenticated
using ((select private.is_organization_member(id)));
create policy organizations_update_admin
on public.organizations for update to authenticated
using ((select private.has_organization_role(
  id,
  array['owner', 'admin']::public.organization_role[]
)))
with check ((select private.has_organization_role(
  id,
  array['owner', 'admin']::public.organization_role[]
)));

create policy organization_members_read_member
on public.organization_members for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.is_organization_member(organization_id))
);

create policy leads_read_member
on public.leads for select to authenticated
using ((select private.is_organization_member(organization_id)));
create policy leads_insert_member
on public.leads for insert to authenticated
with check ((select private.is_organization_member(organization_id)));
create policy leads_update_member
on public.leads for update to authenticated
using ((select private.is_organization_member(organization_id)))
with check ((select private.is_organization_member(organization_id)));
create policy leads_delete_admin
on public.leads for delete to authenticated
using ((select private.has_organization_role(
  organization_id,
  array['owner', 'admin']::public.organization_role[]
)));

create policy followup_tasks_read_member
on public.followup_tasks for select to authenticated
using ((select private.is_organization_member(organization_id)));
create policy followup_tasks_insert_member
on public.followup_tasks for insert to authenticated
with check ((select private.is_organization_member(organization_id)));
create policy followup_tasks_update_member
on public.followup_tasks for update to authenticated
using ((select private.is_organization_member(organization_id)))
with check ((select private.is_organization_member(organization_id)));
create policy followup_tasks_delete_admin
on public.followup_tasks for delete to authenticated
using ((select private.has_organization_role(
  organization_id,
  array['owner', 'admin']::public.organization_role[]
)));

create policy email_drafts_read_member
on public.email_drafts for select to authenticated
using ((select private.is_organization_member(organization_id)));
create policy email_drafts_insert_draft
on public.email_drafts for insert to authenticated
with check (
  status = 'draft'
  and (select private.is_organization_member(organization_id))
);
create policy email_drafts_update_unsent
on public.email_drafts for update to authenticated
using (
  status <> 'sent'
  and (select private.is_organization_member(organization_id))
)
with check (
  status <> 'sent'
  and (select private.is_organization_member(organization_id))
);
create policy email_drafts_delete_admin
on public.email_drafts for delete to authenticated
using (
  status <> 'sent'
  and (select private.has_organization_role(
    organization_id,
    array['owner', 'admin']::public.organization_role[]
  ))
);

revoke all on table public.organizations from public, anon, authenticated;
revoke all on table public.organization_members from public, anon, authenticated;
revoke all on table public.leads from public, anon, authenticated;
revoke all on table public.followup_tasks from public, anon, authenticated;
revoke all on table public.email_drafts from public, anon, authenticated;
grant usage on schema public to authenticated;
grant usage on type
  public.organization_role,
  public.lead_status,
  public.lead_temperature,
  public.followup_status,
  public.email_draft_status
to authenticated;

grant select on public.organizations to authenticated;
grant update (name, slug) on public.organizations to authenticated;
grant select on public.organization_members to authenticated;

grant select, delete on public.leads to authenticated;
grant insert (
  organization_id,
  name,
  email,
  phone,
  company,
  source,
  message,
  status,
  temperature,
  assigned_to
) on public.leads to authenticated;
grant update (
  name,
  email,
  phone,
  company,
  source,
  message,
  status,
  temperature,
  assigned_to
) on public.leads to authenticated;

grant select, delete on public.followup_tasks to authenticated;
grant insert (
  organization_id,
  lead_id,
  assigned_to,
  title,
  description,
  due_at,
  status
) on public.followup_tasks to authenticated;
grant update (
  lead_id,
  assigned_to,
  title,
  description,
  due_at,
  status
) on public.followup_tasks to authenticated;

grant select, delete on public.email_drafts to authenticated;
grant insert (
  organization_id,
  lead_id,
  subject,
  body,
  status
) on public.email_drafts to authenticated;
grant update (lead_id, subject, body, status)
  on public.email_drafts to authenticated;
