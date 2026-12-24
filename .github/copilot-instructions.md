# LeadFlow AI - Development Instructions

## Project

Build a multi-tenant AI-powered lead management SaaS.

## Technology

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase PostgreSQL
- Supabase Auth
- OpenAI API
- Zod validation
- Vitest
- Playwright

## Architecture

- Use modular monolith architecture.
- Keep API routes thin.
- Put business logic in services.
- Keep provider implementations in src/lib/ai/providers and shared interfaces
  and selection in src/lib/ai. Application code must use the AIProvider
  interface and must not call provider SDKs directly.
- Keep agent logic in src/agents.
- Use server-side API calls only.
- Never expose secrets to the browser.

## AI Rules

- Use the configured AI provider interface for application AI functionality;
  OpenAI is the initial provider.
- Use configurable model IDs.
- Validate structured model outputs.
- Limit token usage.
- Implement retries and timeouts.
- Never trust model-generated permissions.
- Validate all tool calls on the server.

## Security

- Enforce Supabase RLS.
- Isolate organizations and their data.
- Validate all external input using Zod.
- Never log API keys or sensitive customer data.
- Require human approval for outbound emails.
- Never execute destructive operations automatically.

## Development

- Use strict TypeScript.
- Write tests for business logic.
- Add tests for security-sensitive operations.
- Run linting and type checking.
- Do not modify unrelated files.
- Explain architectural changes.
- Never remove existing functionality without approval.

## Agent behavior

Before implementing a feature:

1. Inspect the existing codebase.
2. Understand the relevant architecture.
3. Create an implementation plan.
4. Identify affected files.
5. Implement the feature.
6. Run tests.
7. Review security and edge cases.
8. Report changed files and remaining issues.

Never claim tests passed unless they were executed.
