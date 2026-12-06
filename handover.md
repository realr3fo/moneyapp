# moneyapp handover

- Production: [moneyapp on Vercel](https://moneyapp-bice.vercel.app/). Source: [GitHub main](https://github.com/realr3fo/moneyapp). The Vercel project is linked to GitHub.
- Stack: Next.js App Router, TypeScript, Tailwind, Drizzle and Neon Postgres. Read AGENTS.md, docs/SPEC.md and PLANS.md before editing.
- Current behavior: expense and income entries, SEK and historical FX, monthly figures, a daily outlook capped at 400 kr, exports, and undoable CSV/XLSX imports.
- Production data: 497 reconciled May–November 2026 expenses and seven verified monthly figure records. The reconciled batch is already live. Keep original statements, the workbook and derived data under git-ignored data/. Do not upload source documents with the code.
- Local development: `npm ci`, set a local `DATABASE_URL`, run `npm run db:migrate` and `npm run dev`. Check with `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Test UI changes at 393 × 852 in WebKit. Keep test writes in a local database.
- Releases: push verified code to main and check that the corresponding Vercel deployment is serving the production alias. Apply additive Drizzle migrations before promoting builds that depend on them. Production uses a secret `DATABASE_URL` tied to the existing Neon database. Vercel cannot export that secret through `env pull`. For migration 0003, a tracked-files-only staging build ran the migration before promotion. The logo release requires no migration.
- The live app currently has no access PIN. `ACCESS_PIN` is optional and should be configured only with the owner’s approval.
- Branding: the lilac wallet and mint receipt mark appears on Quick add and in the PWA icons. Assets are in public/icons/, with the browser favicon in app/favicon.ico. The manifest and Apple icon paths are versioned for caching.
