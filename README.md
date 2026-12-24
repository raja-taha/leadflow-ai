# LeadFlow AI

LeadFlow AI is a Next.js App Router starter for a multi-tenant agency SaaS. It
includes a responsive dashboard shell, a provider-independent server-side AI
interface with an OpenAI adapter, a Supabase server client, environment
validation, logging/error utilities, and Vitest and Playwright tests.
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

| Variable            | Required | Description                                                                      |
| ------------------- | -------- | -------------------------------------------------------------------------------- |
| `SUPABASE_URL`      | Yes      | Supabase project URL                                                             |
| `SUPABASE_ANON_KEY` | Yes      | Supabase publishable/anon key; access must be protected by suitable RLS policies |
| `AI_PROVIDER`       | No       | AI provider; currently `openai`                                                  |
| `OPENAI_API_KEY`    | Yes      | OpenAI API key when `AI_PROVIDER=openai`                                         |
| `OPENAI_MODEL`      | No       | OpenAI model ID; defaults to `gpt-4.1-mini`                                      |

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
npm run format:check
```

The dashboard and `/api/health` do not require provider credentials to render.
AI calls should use `getAIProvider()` from `src/lib/ai`; application code must
not import the OpenAI SDK. Add future providers behind the shared
`AIProvider` interface.

## End-to-end tests

Install the Playwright browser once:

```bash
npx playwright install chromium
npm run test:e2e
```

The Playwright configuration starts the development server automatically.
Keep provider calls and credentials server-side.
