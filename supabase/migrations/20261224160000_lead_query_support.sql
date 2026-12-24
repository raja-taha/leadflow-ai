create function public.list_organization_member_options(
  p_organization_id uuid
)
returns table (
  user_id uuid,
  role public.organization_role,
  email text,
  full_name text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    member.user_id,
    member.role,
    auth_user.email,
    nullif(btrim(auth_user.raw_user_meta_data ->> 'full_name'), '')
  from public.organization_members as member
  join auth.users as auth_user on auth_user.id = member.user_id
  where member.organization_id = p_organization_id
    and exists (
      select 1
      from public.organization_members as requester
      where requester.organization_id = p_organization_id
        and requester.user_id = (select auth.uid())
    )
  order by
    nullif(btrim(auth_user.raw_user_meta_data ->> 'full_name'), ''),
    auth_user.email;
$function$;

create function public.get_lead_stats(p_organization_id uuid)
returns table (
  total_leads bigint,
  new_leads bigint,
  qualified_leads bigint,
  converted_leads bigint,
  hot_leads bigint
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    count(*) as total_leads,
    count(*) filter (where lead.status = 'new') as new_leads,
    count(*) filter (where lead.status = 'qualified') as qualified_leads,
    count(*) filter (where lead.status = 'converted') as converted_leads,
    count(*) filter (where lead.temperature = 'hot') as hot_leads
  from public.leads as lead
  where lead.organization_id = p_organization_id
    and (select private.is_organization_member(p_organization_id));
$function$;

revoke all on function public.list_organization_member_options(uuid)
  from public, anon;
revoke all on function public.get_lead_stats(uuid) from public, anon;
grant execute on function public.list_organization_member_options(uuid)
  to authenticated;
grant execute on function public.get_lead_stats(uuid) to authenticated;
