-- Inbound Gmail synchronization, reply matching, and follow-up pausing.
-- Existing Gmail token protections, sent-draft guards, and RLS stay in place.

alter type public.followup_status add value if not exists 'paused';

alter table public.gmail_connections
  add column granted_scopes text[] not null default '{}'::text[],
  add column history_id text
    check (history_id is null or char_length(btrim(history_id)) between 1 and 64),
  add column last_sync_at timestamptz,
  add column last_sync_error text
    check (
      last_sync_error is null
      or char_length(last_sync_error) between 1 and 500
    ),
  add column sync_status text not null default 'idle'
    check (sync_status in ('idle', 'syncing', 'error')),
  add column sync_locked_at timestamptz;

alter table public.email_send_attempts
  add column gmail_thread_id text
    check (
      gmail_thread_id is null
      or char_length(btrim(gmail_thread_id)) between 1 and 255
    ),
  add column rfc_message_id text
    check (
      rfc_message_id is null
      or char_length(btrim(rfc_message_id)) between 1 and 998
    );

create index email_send_attempts_thread_idx
  on public.email_send_attempts (organization_id, gmail_thread_id)
  where gmail_thread_id is not null;
create index email_send_attempts_rfc_message_idx
  on public.email_send_attempts (organization_id, rfc_message_id)
  where rfc_message_id is not null;

alter table public.leads
  add column last_inbound_at timestamptz,
  add column has_replied boolean not null default false;

alter table public.followup_tasks
  add column paused_at timestamptz,
  add column pause_reason text
    check (
      pause_reason is null
      or char_length(btrim(pause_reason)) between 1 and 500
    );

create type public.inbound_email_status as enum (
  'pending',
  'matched',
  'unmatched',
  'ignored',
  'skipped'
);

create table public.inbound_emails (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete cascade,
  gmail_connection_id uuid not null,
  gmail_message_id text not null
    check (char_length(btrim(gmail_message_id)) between 1 and 255),
  gmail_thread_id text
    check (
      gmail_thread_id is null
      or char_length(btrim(gmail_thread_id)) between 1 and 255
    ),
  sender_email text not null
    check (char_length(btrim(sender_email)) between 3 and 320),
  recipient_email text
    check (
      recipient_email is null
      or char_length(btrim(recipient_email)) between 3 and 320
    ),
  subject text not null default ''
    check (char_length(subject) <= 998),
  message_timestamp timestamptz not null,
  body_text text not null default ''
    check (char_length(body_text) <= 20000),
  in_reply_to text
    check (in_reply_to is null or char_length(in_reply_to) <= 998),
  reference_ids text
    check (reference_ids is null or char_length(reference_ids) <= 4000),
  rfc_message_id text
    check (rfc_message_id is null or char_length(rfc_message_id) <= 998),
  lead_id uuid,
  associated_send_attempt_id uuid,
  match_method text
    check (
      match_method is null
      or match_method in ('thread', 'headers', 'sender', 'manual')
    ),
  processing_status public.inbound_email_status not null default 'pending',
  created_at timestamptz not null default now(),
  constraint inbound_emails_connection_message_key
    unique (gmail_connection_id, gmail_message_id),
  constraint inbound_emails_connection_fkey
    foreign key (organization_id, gmail_connection_id)
    references public.gmail_connections(organization_id, id)
    on delete cascade,
  constraint inbound_emails_lead_fkey
    foreign key (organization_id, lead_id)
    references public.leads(organization_id, id)
    on delete set null (lead_id)
);

create index inbound_emails_organization_lead_created_idx
  on public.inbound_emails (organization_id, lead_id, message_timestamp desc);
create index inbound_emails_organization_status_idx
  on public.inbound_emails (organization_id, processing_status, created_at desc);
create index inbound_emails_connection_created_idx
  on public.inbound_emails (gmail_connection_id, created_at desc);

alter table public.organization_notifications
  drop constraint if exists organization_notifications_kind_check;

alter table public.organization_notifications
  add constraint organization_notifications_kind_check
  check (kind in (
    'followup_due_today',
    'followup_overdue',
    'followup_assigned',
    'followup_completed',
    'lead_replied'
  ));

alter table public.inbound_emails enable row level security;

create policy inbound_emails_read_member
on public.inbound_emails for select to authenticated
using ((select private.is_organization_member(organization_id)));

create policy inbound_emails_review_member
on public.inbound_emails for update to authenticated
using ((select private.is_organization_member(organization_id)))
with check ((select private.is_organization_member(organization_id)));

revoke all on table public.inbound_emails from public, anon, authenticated;
grant select on public.inbound_emails to authenticated;
grant update (lead_id, processing_status, match_method)
  on public.inbound_emails to authenticated;
grant select, insert, update, delete on public.inbound_emails to service_role;

grant select (
  granted_scopes,
  history_id,
  last_sync_at,
  last_sync_error,
  sync_status,
  sync_locked_at
) on public.gmail_connections to authenticated;

grant select (gmail_thread_id, rfc_message_id)
  on public.email_send_attempts to authenticated;
grant update (gmail_thread_id, rfc_message_id)
  on public.email_send_attempts to service_role;

grant update (last_inbound_at, has_replied) on public.leads to service_role;
grant update (paused_at, pause_reason) on public.followup_tasks to authenticated;
grant select, update on public.followup_tasks to service_role;
grant insert on public.organization_notifications to service_role;

grant usage on type public.inbound_email_status to authenticated;
