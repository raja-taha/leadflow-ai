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

| Variable                               | Required   | Purpose                                                 |
| -------------------------------------- | ---------- | ------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Yes        | Supabase project URL; public                            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes        | Supabase publishable key; public, protected by RLS      |
| `NEXT_PUBLIC_SITE_URL`                 | Yes        | Public application origin, e.g. `http://localhost:3000` |
| `OPENAI_API_KEY`                       | Yes for AI | OpenAI secret; server-side only                         |
| `AI_PROVIDER`                          | No         | Currently `openai`                                      |
| `OPENAI_MODEL`                         | No         | Defaults to `gpt-4.1-mini`                              |

The Supabase URL and publishable key are safe for browser use. Never use a
Supabase secret/service-role key, database password, or OpenAI key in
`NEXT_PUBLIC_*` variables or client-side code. Do not commit `.env.local`.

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

Apply the migration only to a database you intend to change:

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
  authenticated client. No lead CRUD UI or email sending is implemented.
- No migration is applied automatically by the app.

### Two-organization RLS verification

After applying the migration to a test project:

1. Register User A and User B, verify both emails, and create separate Org A
   and Org B workspaces.
2. Register User C. Find the three user IDs in `auth.users` and the organization
   IDs in `public.organizations`.
3. In the Supabase SQL Editor, open
   `tests/rls/two-organization-verification.sql`, replace its UUID placeholders,
   and run it as the database administrator.
4. The script inserts temporary Org A/Org B rows, switches to the
   `authenticated` role with each user's JWT claims, checks that each user sees
   only their own rows, attempts cross-tenant read/write/delete and membership
   escalation, checks last-owner protection, and rolls back its test rows.
5. Treat any raised exception as a failed check. The script is a manual
   verification aid; this repository has not connected to your Supabase
   project, and RLS has not been live-tested here.

RLS must remain enabled if new tables are added. Never use a service-role key
for user-facing requests because it bypasses RLS.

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
