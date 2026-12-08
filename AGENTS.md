# AGENTS.md — moneyapp

Personal spending tracker replacing a Google Sheet. One owner with a public monthly spending summary. Deployed on Vercel. Mainly used on an iPhone 15 (Safari).

Product spec: `docs/SPEC.md` (read the relevant section before building a feature).
Multi-step work: write and follow `PLANS.md` (task list, status, subagent/model assignment).

## Stack
Next.js (App Router) + TypeScript + Tailwind, Postgres via Drizzle or Prisma, installable PWA, dark mode only.
Keep dependencies minimal. Ask before adding one.

## Repo layout
`app/` pages and PWA shell, `db/` Drizzle schema and client, `drizzle/` migrations, `lib/money/` shared money math, `lib/entries/` entry actions, and `lib/fx/`, `lib/month/`, `lib/export/`, `lib/import/` for the other workflows.

## Commands
`npm ci` installs dependencies. Use `npm run dev`, `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` and `npm run db:migrate` with `DATABASE_URL` in the environment or `.env.local`.

## Rules
- Base currency is SEK. Format Swedish style: `1 234,50 kr`.
- Every entry stores the original amount + currency AND the SEK amount + FX rate used.
- Entries have freeform descriptions. No fixed categories.
- All money math (monthly figures, FX conversion) lives in one shared module with unit tests. Do not duplicate formulas in components.
- Public pages may load settled monthly spending totals only. Check the owner session inside each private page and server action. Private access requires a configured `ACCESS_PIN`.
- Mobile first: design for 393×852, touch targets at least 44px, inputs at least 16px, respect safe areas, no hover-only UI.
- Never commit secrets. Use env vars.

## Definition of done
- Typecheck, lint and tests pass.
- UI changes checked at an iPhone-sized viewport (Playwright MCP if available).
- `PLANS.md` updated with what changed.
- Unit tests exist for: import parser, FX conversion + caching, monthly formula, export format. No other test suites unless asked.

## Working style
- Targeted edits only. Don't rewrite whole files or re-read files already in context.
- Short replies: what changed, what to run.
- No features beyond the request. Suggest extras in one line instead of building them.
- If the same mistake happens twice, propose a one-line rule to add here.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
