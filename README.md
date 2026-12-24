# LeadFlow AI

LeadFlow AI is a Next.js App Router starter for a multi-tenant agency SaaS. It
includes a responsive dashboard shell, server-side Supabase and OpenAI
clients, environment validation, logging/error utilities, and Vitest tests.
No business workflows or database policies are included yet.

## Requirements

- Node.js 20.9 or later
- npm
- Supabase project credentials
- OpenAI API key

## Install

```bash
npm install
Copy-Item .env.example .env.local
```

Fill in `.env.local` with server-only values:

| Variable | Required | Description |
| --- | --- | --- |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | Supabase publishable/anon key; access must be protected by suitable RLS policies |
| `OPENAI_API_KEY` | Yes | OpenAI API key |
| `OPENAI_MODEL` | No | OpenAI model ID; defaults to `gpt-4.1-mini` |

Do not prefix these variables with `NEXT_PUBLIC_` or commit `.env.local`.
Never use a Supabase service-role key in browser code. This starter does not
create database tables or RLS policies; configure and verify tenant-scoped
policies before accessing tenant data.

## Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Validation

```bash
npm run typecheck
npm run lint
npm test
```

The Supabase and OpenAI clients are created only when server code requests
them, so the dashboard can be built before credentials are configured. The
OpenAI SDK client uses bounded retries and a 30-second timeout. Keep all
provider calls in server-only code.
