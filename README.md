# LeadFlow AI

LeadFlow AI is a Next.js App Router starter for a multi-tenant agency SaaS. It
includes Supabase SSR authentication, organization-scoped PostgreSQL tables and
RLS, a provider-independent server-side AI interface with an OpenAI adapter,
and Vitest and Playwright test configurations.

## Requirements

- Node.js 20.9 or later
- npm
- A Supabase project (or Docker for local Supabase)
- Supabase CLI for applying migrations
- OpenAI API key for AI provider operations

## Local setup

```powershell
npm install
Copy-Item .env.example .env.local
```

Set the following values in `.env.local`:

| Variable                               | Required   | Purpose                                                             |
| -------------------------------------- | ---------- | ------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Yes        | Supabase project URL; public                                        |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes        | Supabase publishable key; public, protected by RLS                  |
| `NEXT_PUBLIC_SITE_URL`                 | Yes        | Public application origin, e.g. `http://localhost:3000`             |
| `SUPABASE_SERVICE_ROLE_KEY`            | Yes for AI | Server-only key used only to persist qualification results          |
| `OPENAI_API_KEY`                       | Yes for AI | OpenAI secret; server-side only                                     |
| `AI_PROVIDER`                          | No         | Currently `openai`                                                  |
| `OPENAI_MODEL`                         | No         | Defaults to `gpt-4.1-mini`                                          |
| `FOLLOWUP_CRON_SECRET`                 | For cron   | Server-only secret for the follow-up processing endpoint            |
| `GOOGLE_CLIENT_ID`                     | For Gmail  | Google OAuth client ID; server-side only                            |
| `GOOGLE_CLIENT_SECRET`                 | For Gmail  | Google OAuth client secret; server-side only                        |
| `GOOGLE_REDIRECT_URI`                  | For Gmail  | Exact callback URL, e.g. `http://localhost:3000/api/gmail/callback` |
| `GMAIL_TOKEN_ENCRYPTION_KEY`           | For Gmail  | 32-byte server-only key used to encrypt Gmail tokens                |
| `GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS`  | Rotation   | Optional previous encryption key during documented rotation         |
| `GMAIL_SYNC_CRON_SECRET`               | For sync   | Optional secret for `POST /api/internal/gmail/sync`                 |
| `GMAIL_SYNC_BATCH_LIMIT`               | No         | Max Gmail messages processed per sync; defaults to 25               |

The Supabase URL and publishable key are safe for browser use. Never use a
Supabase secret/service-role key, database password, or OpenAI key in
`NEXT_PUBLIC_*` variables or client-side code. Do not commit `.env.local`.
Lead reads and writes still use the signed-in user session. The service-role
key is used only after the server has verified organization membership, and
only to complete or fail a qualification attempt, persist encrypted Gmail
tokens, record a send attempt, or synchronize inbound Gmail messages.

Generate `GMAIL_TOKEN_ENCRYPTION_KEY` with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

To rotate the key, set `GMAIL_TOKEN_ENCRYPTION_KEY` to the new value and
`GMAIL_TOKEN_ENCRYPTION_KEY_PREVIOUS` to the old value. Existing tokens decrypt
with either key and are re-encrypted with the current key on the next refresh
or reconnect. After every stored token has been rewritten, remove the previous
key.

## Supabase setup

In Supabase Authentication settings:

1. Enable email/password sign-up and email verification.
2. Set the site URL to `NEXT_PUBLIC_SITE_URL`.
3. Add `${NEXT_PUBLIC_SITE_URL}/auth/callback` to the allowed redirect URLs.
4. Configure the confirmation and password recovery email templates to use
   Supabase's confirmation URL so the callback can exchange the one-time code.
5. Set the password policy to at least 12 characters to match app validation.

The Next.js 16 `src/proxy.ts` refreshes Supabase cookies. Protected pages and
actions independently validate the user with `auth.getUser()`; the proxy is
not the authorization boundary.

Apply the migrations only to a database you intend to change:

```powershell
supabase link --project-ref <your-project-ref>
supabase db push
```

For a disposable local Supabase database, start the local stack and apply its
migrations with `supabase start` and `supabase migration up --local`. Do not run
`supabase db push` against production until you have reviewed and approved the
migration there.

## Authentication and tenancy

- Register at `/register`, verify the email, then create an organization at
  `/onboarding`.
- Sign in at `/login`; password recovery starts at `/forgot-password`.
- Active organization selection is stored in an HttpOnly cookie, but the
  server resolves that selection against the signed-in user's membership on
  every protected dashboard request.
- Organization creation and initial owner membership are one database
  function/transaction. Direct client inserts or updates to membership rows
  are not granted; restricted database functions manage member roles/removals
  and preserve at least one owner.
- The database migration enables RLS for organizations, memberships, leads,
  follow-up tasks, and email drafts. Email drafts cannot be marked sent by an
  authenticated client. A draft can become `sent` only after a recorded
  successful send attempt.
- No migration is applied automatically by the app.

### Lead management

The authenticated dashboard includes `/dashboard/leads` for organization-scoped
lead search, filters, sorting, pagination, status and temperature totals,
assignment, creation, editing, details, and deletion. Lead operations run in
server actions/services using the signed-in Supabase session; the organization
ID is resolved from the server-side membership context, not accepted from form
data. Assignments are checked against active-organization membership. The
database's existing RLS remains authoritative, and its delete policy limits
lead deletion to owners and admins. Deleting a lead also deletes its related
follow-up tasks and email drafts according to the existing foreign keys.

The migration `supabase/migrations/20261224160000_lead_query_support.sql`
adds the protected statistics and organization-member option functions used by
the list and assignment selector. Apply it after the initial tenancy migration
using the Supabase setup instructions above. It does not modify existing
policies. These functions and policies have not been tested against a live
Supabase project in this repository.

### AI lead qualification

Creating a lead schedules one server-side qualification using Next.js `after`,
so a slow or unavailable AI provider does not prevent the saved lead from
being created. The details page shows pending, completed, or failed state and
allows manual analysis or retry. A partial unique index prevents simultaneous
pending attempts for one lead; attempts interrupted for more than two minutes
are shown as failed and can be retried. Completed results are retained as
history, and a completed lead is not analyzed again automatically.

The existing `getAIProvider()` abstraction and OpenAI adapter are used. The
adapter requests JSON output with a 25-second timeout and a 900-token output
limit; Zod validates all result fields before persistence. Only the lead's
company, source, and inquiry text are sent for analysis (not contact name,
email, or phone). Inquiry text is treated as untrusted data. The score is an
evidence-based qualification score, not a conversion probability, and the AI
only recommends human-reviewed next steps.

The migration
`supabase/migrations/20261224170000_ai_lead_qualification.sql` adds the
organization-scoped qualification history and token-usage tables plus
authorization-checked completion/failure functions. Apply it after the tenancy
and lead-query migrations. Then apply
`supabase/migrations/20261224180000_lock_qualification_writes.sql`, which
restricts those completion and failure functions to the server-only service
role so a browser session cannot forge a qualification result. RLS isolates
both new tables, and no existing lead policies are changed. Usage rows store
provider, model, token counts, status, organization, and lead ID—never the
prompt or API secret.

For a manual workflow check, create a lead with an inquiry, verify the detail
page transitions from pending to completed, and confirm the score, signal
lists, missing information, recommendation, and timestamp. Then create a lead
with sparse information and check that unknown details are presented as
missing rather than invented. With an invalid/unavailable OpenAI configuration,
verify lead creation still succeeds, qualification becomes failed, and Retry
is available. A completed result is not re-run automatically.

### AI email response drafting

Open a lead to generate a personalized reply from the inquiry, qualification
summary, recommended next action, selected tone, and response objective.
Drafting uses the existing `getAIProvider()` adapter. The model must return
JSON with `subject`, `email_body`, `tone`, `objective`,
`personalization_notes`, and `missing_information_warnings`. Zod validates that
output, and drafts that invent prices, discounts, timelines, guarantees,
testimonials, or meeting times are rejected.

Agency facts come from `/dashboard/settings`. Those profile fields are
organization-scoped, empty until an owner or admin saves them, and are not
invented by the application. Members can read the profile; only owners and
admins can update it.

The lead page lets members generate, edit, save, regenerate, approve, or
reject drafts. Editing an approved draft returns it to `draft`. Rejected
drafts cannot be approved until they are edited or regenerated. Approval never
sends email. Sending an approved draft is a separate confirmed action, and
authenticated clients still cannot mark a draft as `sent`.

Apply
`supabase/migrations/20261224190000_email_response_drafting.sql` after the
qualification migrations. It adds `organization_profiles`, extends
`email_drafts` with tone, objective, notes, warnings, and approval metadata,
and keeps existing RLS plus a write trigger that records the signed-in member
on approve/reject. This migration has not been applied to your database by
the application. Usage logs store provider, model, token counts, status,
organization, and lead ID only.

### Follow-up scheduling

`/dashboard/follow-ups` lists organization tasks with search, status, priority,
assignment, due-date filters, sorting, and pagination. Lead pages can create
tasks, review AI recommendations, and schedule a recommendation only after a
member confirms the due time. Converted and lost leads do not receive routine
AI recommendations. Drafts are never treated as sent messages, and missing
reply data is left unknown.

Apply `supabase/migrations/20261224200000_followup_management.sql` after the
email-drafting migration. It adds task priority, stored recommendations,
in-app notifications, and `organizations.timezone` (default `UTC`). Due times
are stored in UTC and displayed in the organization timezone.

Scheduled processing is available at `POST /api/internal/follow-ups/process`
with `Authorization: Bearer $FOLLOWUP_CRON_SECRET`. The endpoint creates
recommendations and in-app due/overdue notifications only. It does not create
tasks, send email, or run on dashboard page loads. Do not enable an external
cron job until you approve that deployment. The application has not applied
this migration or configured the cron secret.

### Gmail integration and approved email sending

A member can connect their own Gmail account in `/dashboard/settings`, then
send a previously approved draft from the lead page. Sending always requires
an explicit confirmation dialog. Draft generation, approval, follow-up
scheduling, and page loads never send email. The recipient is taken from the
lead record, not from the browser.

OAuth uses `openid`, `email`, `https://www.googleapis.com/auth/gmail.send`,
and `https://www.googleapis.com/auth/gmail.readonly`. Access and refresh tokens are encrypted with AES-256-GCM using
`GMAIL_TOKEN_ENCRYPTION_KEY` and are never returned to the browser. Token
columns are not granted to authenticated database clients.

Apply `supabase/migrations/20261224210000_gmail_integration.sql` after the
follow-up migration. It adds `gmail_connections` and `email_send_attempts`,
keeps the existing client-side sent-draft protections, and allows a draft to
move from `approved` to `sent` only when a recorded send attempt is `sent`
with a provider message ID. Do not apply this migration to production until
you have reviewed and approved it.

Google Cloud setup:

1. Create or select a Google Cloud project.
2. Enable the Gmail API.
3. Configure the OAuth consent screen, including the application name and
   support email. Add authorized domains for the deployed site.
4. Create an OAuth client of type Web application.
5. Add `${NEXT_PUBLIC_SITE_URL}/api/gmail/callback` as an authorized redirect
   URI. `GOOGLE_REDIRECT_URI` must match that value exactly.
6. If the consent screen is in Testing, add each Google account that will
   connect Gmail as a test user.
7. Add `https://www.googleapis.com/auth/gmail.readonly` to the OAuth consent
   screen together with the existing send scope.
8. Production use of Gmail scopes may require Google OAuth verification.
9. Existing connected accounts must reauthorize before inbound sync can read
   the mailbox. The current connection remains until that reauthorization
   succeeds.

This repository has not sent a live Gmail message. Unit tests mock Gmail API
responses.

### Inbound Gmail sync and reply detection

Apply `supabase/migrations/20261224220000_gmail_inbound_sync.sql` after the
Gmail integration migration. It adds inbound email storage, a per-connection
history cursor, granted-scope tracking, lead reply timestamps, and paused
follow-up tasks. Existing Gmail connections are preserved. Connections created
before this milestone must be reauthorized before inbox sync can run.

Synchronization uses Gmail History API cursors. The first successful sync
stores the current `historyId` and does not download the mailbox. Later syncs
read `users.history.list` from that cursor. An expired cursor (`404`) triggers
a bounded inbox listing, not a full-mailbox download.

Manual sync is available in Settings and on lead pages. Scheduled sync can use
`POST /api/internal/gmail/sync` with
`Authorization: Bearer $GMAIL_SYNC_CRON_SECRET` (or `FOLLOWUP_CRON_SECRET` if
the dedicated secret is unset). Do not enable an external cron job until you
approve that deployment.

Matching uses thread ID, then In-Reply-To/References, then a unique lead email
only when additional reply evidence exists. Ambiguous messages stay unmatched.
Confirmed replies pause pending follow-ups and create in-app notifications.
No reply is sent automatically.

This repository has not performed live Gmail synchronization.

### Lead module manual test

1. Apply all migrations to a local or disposable Supabase project and start
   the app with `npm run dev`.
2. Register and verify two different users; create Organization A for the
   first and Organization B for the second.
3. As the Organization A user, create a lead, assign it to an Organization A
   member if available, then exercise search, each filter, sorting,
   pagination, detail, edit, status/temperature changes, and delete
   confirmation. Verify the overview totals update.
4. As the Organization B user, verify that Organization A's lead is absent
   from the list and that opening its known `/dashboard/leads/<lead-uuid>`
   and edit URLs returns not found. Try changing list filters and query
   parameters; they must never reveal the other organization's rows.
5. To exercise database-enforced isolation and role restrictions, follow the
   two-organization RLS script below with separate test users. The SQL script
   checks cross-organization reads, updates, inserts, deletes, assignment
   membership constraints, and membership role changes under authenticated
   claims. Do not treat unit tests or this UI check as a substitute for running
   that script against the target database.

### Two-organization RLS verification

After applying all migrations to a test project:

1. Register Users A, B, C, and D and verify their emails. Create separate
   Organization A and Organization B workspaces for Users A and B.
2. Find all four user IDs in `auth.users` and both organization IDs in
   `public.organizations`. The script adds User C as an Org A admin and User D
   as an Org A member inside its rollback-only transaction.
3. In the Supabase SQL Editor, open
   `tests/rls/two-organization-verification.sql`, replace its UUID placeholders,
   and run it as the database administrator.
4. The script inserts temporary Org A/Org B leads, qualification reports,
   usage rows, tasks, and drafts; switches to the `authenticated` role with
   each user's JWT claims; checks cross-tenant reads, writes, deletes,
   qualification visibility and status-function authorization, usage logging,
   agency-profile isolation, cross-tenant draft approval, follow-up
   recommendation and notification isolation, Gmail connection and send-attempt
   isolation, and membership escalation;
   checks last-owner protection; and rolls back its test rows.
5. Treat any raised exception as a failed check. The script is a manual
   verification aid; this repository has not connected to your Supabase
   project, and RLS has not been live-tested here.

RLS must remain enabled if new tables are added. Never use a service-role key
for user-facing lead, membership, or organization requests because it bypasses
RLS. The service-role key is also used by the follow-up processing endpoint after
the cron secret is verified, and by Gmail token storage after membership is
verified. User-facing follow-up and send operations still use the signed-in
session and RLS.

## Development and validation

```powershell
npm run dev
npm run typecheck
npm run lint
npm test
npm run format:check
npm run build
```

Open [http://localhost:3000](http://localhost:3000).

For browser tests, install Chromium once and run:

```powershell
npx playwright install chromium
npm run test:e2e
```

AI operations should use `getAIProvider()` from `src/lib/ai`; application code
must not import the OpenAI SDK directly. Future providers belong behind the
shared `AIProvider` interface.
