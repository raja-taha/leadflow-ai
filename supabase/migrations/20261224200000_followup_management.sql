-- Follow-up management: task priority, stored AI recommendations, in-app
-- notifications, and organization timezone. Existing follow-up RLS is unchanged.

alter table public.organizations
  add column timezone text not null default 'UTC'
    check (char_length(btrim(timezone)) between 1 and 64);

grant update (timezone) on public.organizations to authenticated;

alter table public.followup_tasks
  add column priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high')),
  add column source text not null default 'manual'
    check (source in ('manual', 'ai_recommendation')),
  add column recommendation_id uuid;

create index followup_tasks_organization_status_due_idx
  on public.followup_tasks (organization_id, status, due_at);
create index followup_tasks_organization_assigned_idx
  on public.followup_tasks (organization_id, assigned_to);
create index followup_tasks_organization_priority_idx
  on public.followup_tasks (organization_id, priority);

grant insert (priority, source, recommendation_id)
  on public.followup_tasks to authenticated;
grant update (priority, source, recommendation_id)
  on public.followup_tasks to authenticated;

create table public.followup_recommendations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  context_hash text not null check (char_length(context_hash) between 16 and 128),
  recommended_action text not null
    check (recommended_action in (
      'request_additional_information',
      'schedule_discovery_call',
      'send_approved_response',
      'check_still_interested',
      'follow_up_unanswered_inquiry',
      'close_or_deprioritize'
    )),
  suggested_follow_up_at timestamptz not null,
  suggested_title text not null
    check (char_length(btrim(suggested_title)) between 1 and 200),
  suggested_description text
    check (
      suggested_description is null
      or char_length(suggested_description) <= 2000
    ),
  reason text not null check (char_length(btrim(reason)) between 1 and 800),
  priority text not null check (priority in ('low', 'medium', 'high')),
  human_review_needed boolean not null default true,
  known_facts jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(known_facts) = 'array'
          then jsonb_array_length(known_facts) <= 12
        else false
      end
    ),
  assumptions jsonb not null default '[]'::jsonb
    check (
      case
        when jsonb_typeof(assumptions) = 'array'
          then jsonb_array_length(assumptions) <= 8
        else false
      end
    ),
  status text not null default 'pending'
    check (status in ('pending', 'scheduled', 'dismissed', 'skipped')),
  model text check (model is null or char_length(model) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint followup_recommendations_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete cascade,
  constraint followup_recommendations_context_key
    unique (organization_id, lead_id, context_hash)
);

alter table public.followup_tasks
  add constraint followup_tasks_recommendation_fkey
    foreign key (recommendation_id)
    references public.followup_recommendations(id)
    on delete set null;

create unique index followup_tasks_pending_recommendation_key
  on public.followup_tasks (recommendation_id)
  where recommendation_id is not null and status = 'pending';

create index followup_recommendations_organization_lead_idx
  on public.followup_recommendations (organization_id, lead_id, created_at desc);

create trigger followup_recommendations_set_updated_at
before update on public.followup_recommendations
for each row execute function private.set_updated_at();

create table public.organization_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.followup_tasks(id) on delete cascade,
  kind text not null
    check (kind in (
      'followup_due_today',
      'followup_overdue',
      'followup_assigned',
      'followup_completed'
    )),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  occurrence_date date,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index organization_notifications_task_kind_day_key
  on public.organization_notifications (
    organization_id,
    user_id,
    task_id,
    kind,
    occurrence_date
  )
  where task_id is not null and occurrence_date is not null;

create index organization_notifications_user_created_idx
  on public.organization_notifications (user_id, created_at desc);

alter table public.followup_recommendations enable row level security;
alter table public.organization_notifications enable row level security;

create policy followup_recommendations_read_member
on public.followup_recommendations for select to authenticated
using ((select private.is_organization_member(organization_id)));

create policy followup_recommendations_insert_member
on public.followup_recommendations for insert to authenticated
with check ((select private.is_organization_member(organization_id)));

create policy followup_recommendations_update_member
on public.followup_recommendations for update to authenticated
using ((select private.is_organization_member(organization_id)))
with check ((select private.is_organization_member(organization_id)));

create policy organization_notifications_read_own
on public.organization_notifications for select to authenticated
using (
  user_id = (select auth.uid())
  and (select private.is_organization_member(organization_id))
);

create policy organization_notifications_insert_member
on public.organization_notifications for insert to authenticated
with check (
  (select private.is_organization_member(organization_id))
  and exists (
    select 1
    from public.organization_members as member
    where member.organization_id = organization_notifications.organization_id
      and member.user_id = organization_notifications.user_id
  )
);

create policy organization_notifications_update_own
on public.organization_notifications for update to authenticated
using (
  user_id = (select auth.uid())
  and (select private.is_organization_member(organization_id))
)
with check (
  user_id = (select auth.uid())
  and (select private.is_organization_member(organization_id))
);

revoke all on table public.followup_recommendations
  from public, anon, authenticated;
revoke all on table public.organization_notifications
  from public, anon, authenticated;

grant select on public.followup_recommendations to authenticated;
grant insert (
  organization_id,
  lead_id,
  context_hash,
  recommended_action,
  suggested_follow_up_at,
  suggested_title,
  suggested_description,
  reason,
  priority,
  human_review_needed,
  known_facts,
  assumptions,
  status,
  model
) on public.followup_recommendations to authenticated;
grant update (status) on public.followup_recommendations to authenticated;

grant select on public.organization_notifications to authenticated;
grant insert (
  organization_id,
  user_id,
  task_id,
  kind,
  title,
  body,
  occurrence_date
) on public.organization_notifications to authenticated;
grant update (read_at) on public.organization_notifications to authenticated;

grant select on public.organizations to service_role;
grant select on public.organization_members to service_role;
grant select on public.leads to service_role;
grant select, insert, update on public.followup_tasks to service_role;
grant select on public.email_drafts to service_role;
grant select on public.lead_qualifications to service_role;
grant select, insert, update on public.followup_recommendations to service_role;
grant select, insert, update on public.organization_notifications to service_role;
grant insert on public.ai_usage_logs to service_role;
