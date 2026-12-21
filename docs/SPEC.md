# moneyapp spec

## 0. Public spending and owner access
- Visitors see calendar-month SEK totals of settled expenses. Exclude income, pending FX, transactions, descriptions, private monthly figures, imports, and exports.
- Owner sign-in unlocks quick add and the existing owner tools. The signed cookie expires after 30 days. Sign-out clears it.
- Store a generated 24–128 character passphrase in the server-only `ACCESS_PIN` setting. With no valid setting, private access stays closed. Sign-in is limited to 10 attempts per minute per login bucket. Vercel requests use a bucket derived from the client IP, shared across app instances.

## 1. Entry (owner home screen = quick add)
- Fields: amount, currency (default SEK, remember last used), description (freeform), date (default today), and expense or income (default expense).
- Must take under 5 seconds. Edit and delete entries, with an undo toast on delete.
- Day view with separate spending and income totals, swipe between days.
- Description autocomplete from previous entries (local search, no AI).
- Entry shape: `id, date, kind, amount, currency, description, amount_sek, fx_rate, fx_rate_date, note?, import_batch_id?`

## 2. Currencies
- Supported: SEK, PLN, IDR, USD, EUR, SAR. Easy to extend.
- On save, convert to SEK using the rate for the entry's DATE from a free no-key API (frankfurter.app / ECB). Cache per (date, currency). Weekend/holiday uses the last available rate.
- Show original amount with SEK equivalent in lists.
- Manual rate override per entry.
- API failure: save the entry, mark `rate pending`, retry later.
- Setting for display currency (default SEK).

## 3. Monthly overview (dashboard)
Per month show: daily spending total, spending per day, rent, investments, income, splitwise, income − spent.
- rent, investments, income, splitwise are manual monthly values, editable (they change month to month). Rent default 8 750 kr.
- splitwise is signed (negative reduces what is left, positive adds). It is between me and my partner.
- spending per day = total / days elapsed (current month) or / days in month (past months).
- **Income − spent = monthly income + income entries − spending − investments − rent + Splitwise.** Show the calculation in the dashboard.
- Daily outlook divides the remaining balance by remaining days in the selected spending period, including today. Round down to cents, with a minimum of 0 kr and a maximum of 400 kr/day. Show the month-end balance at that pace. Completed periods have no days left to budget.
- Month navigation and a Monday–Sunday calendar grid aligned to actual weekdays, with each selected period day's total. Tap a day to open it. Highlight today.
- Optional setting: "month starts on day N" (pay is around the 25th). Default calendar month.
- Light charts only: daily bar chart, running total vs simple month-end projection.

## 4. Export
- Any date range, with presets (this month, last month, last 3 months, custom).
- CSV, JSON, and "Copy as text": header with range + totals, then `date | amount | currency | amount_sek | description` per line. The user pastes this into an AI to get graphs/categories.
- Include the monthly figures for the range. Preserve expense and income types and report the two totals separately.

## 5. Import of the old sheet
- Input .xlsx or .csv, attached to the task. Months are columns (May–January), days 1–31 are rows, each cell is that day's total in SEK.
- Cells look like `98.00 kr`, `2,334.15 kr`, `2753`, `11314.36 [1]`. Strip `kr`, thousands separators (both `1,234.50` and `1 234,50`) and the `[n]` footnote marker (keep it as a note).
- Ignore computed rows: `custom sum`, `daily spending`, `spending/day`, `income - spent`. Import only `Investments`, `rents`, `splitwise`, `income` as monthly values.
- Each non-zero day cell becomes ONE entry with description `Imported daily total`. Skip zeros and empties.
- Flow: upload, preview (entry count, per-month totals), confirm, import. Compare each month's imported total with the sheet's `daily spending` row and flag mismatches.
- Idempotent and undoable by `import_batch_id`.
- Confirm the year mapping on the import screen (default: May 2026 onward).
- Dated per-entry CSVs can also be previewed, imported once, and undone. They preserve the source SEK amounts and manual FX. Reconciled spending rows import as expenses.

## 6. Nice-to-haves (only if cheap)
Recurring entries, monthly budget with a "safe to spend per day" number, search across entries with a total, month-over-month comparison, full JSON backup/restore.
