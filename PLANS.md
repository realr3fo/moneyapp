# Moneyapp implementation plan

Build a single-user SEK spending tracker for iPhone 15 Safari. Follow AGENTS.md and docs/SPEC.md. Use Next.js App Router, TypeScript, Tailwind and Drizzle with PostgreSQL. Read and write on the server. Keep date-only keys in Stockholm local time, store decimal amounts and rates precisely, and centralize rounding and financial formulas in lib/money. Use environment variables for secrets. All implementation assignments use medium reasoning.

| Task | Model tier | Why |
| --- | --- | --- |
| Plan and sequence | gpt-6.2-astra, strongest | Resolve dependencies and financial invariants up front. |
| 1. Scaffold, database, entry screens and PWA | gpt-5.6-luna, economical | Established framework setup, CRUD and touch controls. |
| 2. Currency conversion, cache and retries | gpt-6.2-astra, strongest | Historical rates and pending saves affect financial accuracy. |
| 2. Currency controls and display | gpt-5.6-luna, economical | Bind fields to the shared currency interface. |
| 3. Monthly calculations and periods | gpt-6.2-astra, strongest | Signed adjustments and period boundaries require explicit tests. |
| 3. Dashboard and calendar | gpt-5.6-luna, economical | Present the shared results using touch-friendly components. |
| 4. Export formats | gpt-6.2-astra, strongest | Range boundaries, escaping and round-trip accuracy. |
| 4. Export controls | gpt-5.6-luna, economical | Presets, download and clipboard actions. |
| 5. Import parser, reconciliation and persistence | gpt-6.2-astra, strongest | Locale parsing, atomic imports, deduplication and rollback. |
| 5. Import screens | gpt-5.6-luna, economical | Upload, year confirmation, preview and undo. |
| 6. Verification and deployment | Lead, with gpt-6.2-astra for financial review | Check integrated behavior and report actual deployment status. |

## Ordered work and acceptance checks

Status: **Complete locally**. Source and Vercel runbook are ready. The original workbook is the only pending input for a real-data import. The app has been verified against synthetic data.

- [x] Plan written before implementation.
- [x] **1. Entry and database.** Add migration and schema under db for entries (all spec fields), historical FX cache, monthly inputs and import batches. Implement quick add, edit, delete with undo, local description autocomplete, daily totals and swipe navigation. Default to today and remember currency. Ship dark installable PWA with safe areas, 44px targets and 16px inputs. Record actual project layout and commands in AGENTS.md. WebKit verified quick add in 229 ms on a warm local server, plus persistence, edit, delete, undo and navigation at 393 × 852.
- [x] **2. Currencies.** In lib/fx resolve SEK, PLN, IDR, USD and EUR at the entry date using the latest available rate on or before that date. Cache by requested date and currency and store the actual rate date. Handle overrides, preserve original values and persist failed conversions as pending for retry. Add original and equivalent amounts and a display currency preference. Four unit tests passed. WebKit verified a weekend IDR conversion, a manual USD rate and remembered currency. Postgres recorded Friday as the weekend rate date.
- [x] **3. Monthly overview.** Centralize spending, elapsed-day average and income minus spending minus investments minus rent plus signed Splitwise. Default rent to 8,750 SEK. Support editable monthly values, month navigation, optional shifted start day, calendar drill-down, today highlight, daily bars, running total and month-end projection. Include the formula in an accessible tooltip. Three unit tests cover leap years, boundaries, elapsed days and signed adjustments. WebKit verified a monthly save and calendar drill-down.
- [x] **4. Export.** Implement inclusive custom ranges plus this month, last month and last three months. Generate CSV, JSON and clipboard text with range totals, monthly figures and entry fields in spec order. Three unit tests cover escaping, Unicode and boundaries. WebKit downloaded CSV and JSON and exercised the text copy control.
- [x] **5. Import last.** Parse CSV and XLSX months-as-columns grids in lib/import. Cover both decimal conventions, thousands separators, signed values, footnotes, zeros, blanks and invalid dates. Map May 2026 onward across January with editable year mapping. Import one SEK entry per nonzero day, copy only the four permitted monthly fields, compare totals to the daily spending row and show discrepancies before confirmation. Ensure atomic, idempotent writes and batch undo preserving earlier monthly values. Four parser tests passed. WebKit and PostgreSQL verified both synthetic fixtures, cross-format duplicate detection, January 2027, footnotes and batch undo.
- [x] **6. Verify and deliver.** Run typecheck, lint, the four specified unit suites and production build. Exercise the normal app with a migrated Postgres database and at 393×852 in a Safari-compatible browser when available. Verify manifest, icons, navigation, persistence, pending-state handling, export, import and undo. Record results here. Document Vercel project setup, database provisioning, environment variables, migrations and the post-deploy smoke checks.

## Resume checkpoint

- Five-hour Codex window was at 76% remaining when tracking was requested and 59% at the start of Phase 2. Check at phase boundaries. At 5% remaining, record exact working files, pending checks, active assignments, and the next command here before continuing in a later session.
- The authoritative scope is in AGENTS.md and docs/SPEC.md. The project is under outputs/moneyapp. Scratch assets, the temporary PostgreSQL 17 tools/data, and synthetic CSV/XLSX samples are under work.
- Local database for verification: `postgres://moneyapp@127.0.0.1:55439/moneyapp`. Run the migration from the app directory before the app. If the server has stopped, use the PostgreSQL 17 `pg_ctl` under `work/pg-tool/node_modules/@embedded-postgres/darwin-arm64/native/bin/` with `-D work/pgdata -o '-h 127.0.0.1 -p 55439' start` from the workspace root.
- Verified: typecheck, lint, 14 unit tests, production build with no env vars set at build time, three migrations on a fresh PostgreSQL 17 database, and 393 × 852 WebKit checks. Production PIN, manifest icons, and service worker also passed. Vercel deployment steps are in README.md. For the real import, obtain the source workbook and review the preview before confirming. The original workbook is still required to reconcile the user's real figures.

## Vercel deployment handoff

- Local production preview is running at http://127.0.0.1:3042 using the isolated synthetic-data database. Screenshot: outputs/moneyapp-preview.png.
- Vercel CLI device login completed and the local source links to realr3fos-projects/moneyapp via .vercel/project.json. No production data was uploaded.
- Next: provision a free Neon Postgres database for the linked project, set the runtime connection and optional PIN, apply the three migrations with the direct production connection, run `npx --yes vercel@latest --prod`, and verify the resulting URL. Use README.md for exact commands. Keep credentials and PIN out of the repo.
- Five-hour Codex window at deployment handoff: 5% remaining. The Marketplace CLI confirmed Neon Free is `free_v3`. Resume from outputs/moneyapp with `npx --yes vercel@latest integration add neon --billing-plan free_v3 -e production --meta region=fra1 --meta auth=false --no-env-pull`. Check the integration's production variable names without displaying credentials. A Vercel-generated temporary OIDC file was moved outside outputs.

## Public monthly spending and owner access

Implement the approved design in handover.md in order. The lead handles implementation and verification.

- [x] Verify signed-session validation, including missing configuration, expiry and tampering.
- [x] Protect each owner page and action independently. Add owner sign-in and sign-out, with a shared database-backed login throttle.
- [x] Query only calendar-month aggregates of settled expenses for visitors. Match the private dashboard's per-entry SEK rounding.
- [x] Verify the production build and exercise visitors and owners in 393 × 852 WebKit with synthetic data.
- [ ] Verify the production secret, apply the additive migration, release and check the production alias.

Local verification passed on synthetic PostgreSQL data with migration 0004, a production build, typecheck, lint, 22 unit tests, and HTTPS WebKit at 393 × 852. All 13 private actions rejected anonymous, invalid-cookie, and unconfigured sessions before accessing storage. WebKit checked aggregate rounding, private pages, login throttling across sessions with separate client networks, sign-in, sign-out, Back navigation, and a rejected write from a stale owner page.

The existing owner entry, monthly figure, export, and CSV/XLSX import workflows passed on the same local build. Vercel authentication protected all five earlier ready production deployment URLs.

## iPhone Quick add date field

- [x] Reproduce the narrowed date field in WebKit at 393 × 852.
- [x] Give the date picker and submit button separate rows when the form is narrow.
- [x] Verify expense, income and edit layouts in Swedish WebKit at 320, 393, 430 and 768 px.
- [ ] Verify the production release.

## Mobile decimals and date overflow

- [x] Reproduce comma input rejection in the monthly figures form.
- [x] Accept either decimal separator in Quick add and Monthly figures, and constrain the date control and entry preview to their containers.
- [x] Verify saved amounts, rates, signed figures and the date layout in 393 × 852 WebKit with local PostgreSQL.
- [ ] Verify the production release.

## Monday–Sunday calendar alignment

Owner: lead (current model).
- [x] Align each selected period's dates to seven Monday–Sunday columns with weekday headings and leading out-of-period spacers.
- [x] Preserve date links, today highlight, daily totals and custom start-day behavior.
- [x] Run typecheck, lint and all 22 existing tests. Rendered component markup confirms alignment for December 2026, shifted December 2026, February 2026, leap-year February 2024 and August 2026.
- [ ] Check the actual iPhone-sized layout and production build. Local WebKit and Chromium launches were blocked by sandbox restrictions, and Turbopack could not bind its internal port.
- [ ] Release via the GitHub main branch and verify the Vercel deployment. No database migration or configuration changes needed.
