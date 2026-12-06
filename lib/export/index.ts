import { validDate } from '../fx/index.ts';
import { sumAmounts } from '../money/index.ts';
import { getMonthPeriod, monthForDate, shiftMonth, summarizeMonth, type MonthEntry, type MonthFigures } from '../money/month.ts';

export type ExportPreset = 'this-month' | 'last-month' | 'last-three-months';
export type ExportFormat = 'csv' | 'json' | 'text';
export type ExportEntry = {
  kind: NonNullable<MonthEntry['kind']>; date: string; amount: string; currency: string; amount_sek: string | null; description: string;
  rate_status: string; fx_rate: string | null; fx_rate_date: string | null; note: string | null;
};

export function exportRange(preset: ExportPreset, today: string, startDay = 1) {
  const current = monthForDate(today, startDay);
  const last = preset === 'last-month' ? shiftMonth(current, -1) : current;
  const first = preset === 'last-three-months' ? shiftMonth(current, -2) : last;
  return { start: getMonthPeriod(first, startDay).start, end: getMonthPeriod(last, startDay).end };
}

export function exportBounds(start: string, end: string, startDay: number) {
  if (!validDate(start) || !validDate(end) || start > end) throw new Error('Choose a valid inclusive date range');
  const first = monthForDate(start, startDay);
  const last = monthForDate(end, startDay);
  return { first, last, periodStart: getMonthPeriod(first, startDay).start, periodEnd: getMonthPeriod(last, startDay).end };
}

export function buildExport(start: string, end: string, startDay: number, today: string, rows: ExportEntry[], figuresByMonth: Map<string, MonthFigures>) {
  const { first, last } = exportBounds(start, end, startDay);
  const entries = rows.filter((entry) => entry.date >= start && entry.date <= end);
  const settled = entries.filter((entry): entry is ExportEntry & { amount_sek: string } =>
    entry.rate_status !== 'pending' && entry.amount_sek !== null);
  const summary = {
    spending: sumAmounts(settled.filter((entry) => entry.kind === 'expense').map((entry) => entry.amount_sek)),
    incomeEntries: sumAmounts(settled.filter((entry) => entry.kind === 'income').map((entry) => entry.amount_sek)),
    pendingCount: entries.length - settled.length, entryCount: entries.length,
  };
  const periods = new Map<string, MonthEntry[]>();
  for (const entry of rows) {
    const month = monthForDate(entry.date, startDay);
    const group = periods.get(month) ?? [];
    group.push({ kind: entry.kind, date: entry.date, amountSek: entry.amount_sek, rateStatus: entry.rate_status });
    periods.set(month, group);
  }
  const months = [];
  for (let month = first; month <= last; month = shiftMonth(month, 1)) {
    const result = summarizeMonth(month, startDay, today, periods.get(month) ?? [], figuresByMonth.get(month));
    months.push({
      month, start: result.start, end: result.end, ...result.figures, spending: result.spending,
      incomeEntries: result.incomeEntries, totalIncome: result.totalIncome, perDay: result.perDay, remaining: result.remaining, pendingCount: result.pendingCount,
    });
  }
  return { start, end, summary, entries, months };
}

export type ExportPayload = ReturnType<typeof buildExport>;

function csvCell(value: string) {
  return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
}

function textCell(value: string) {
  return value.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll('\r', '\\r').replaceAll('\n', '\\n');
}

export function formatExport(payload: ExportPayload, format: ExportFormat) {
  if (format === 'json') return JSON.stringify(payload, null, 2);
  const { start, end, summary, entries, months } = payload;
  if (format === 'text') {
    return [
      `Spending ${start} – ${end} (inclusive) | ${summary.spending} SEK | Income entries ${summary.incomeEntries} SEK | ${summary.entryCount} entries | ${summary.pendingCount} pending`,
      'date | amount | currency | amount_sek | description | kind',
      ...entries.map((e) => [e.date, e.amount, e.currency, e.amount_sek ?? 'pending', textCell(e.description), e.kind].join(' | ')),
      '', 'Monthly figures in SEK (full periods)',
      'start | end | manual income | entry income | total income | spending | investments | rent | splitwise | income minus spent | spending per day | pending',
      ...months.map((m) => [m.start, m.end, m.income, m.incomeEntries, m.totalIncome, m.spending, m.investments, m.rent, m.splitwise, m.remaining, m.perDay, m.pendingCount].join(' | ')),
    ].join('\n');
  }

  const columns = ['record_type', 'date', 'amount', 'currency', 'amount_sek', 'description', 'start', 'end', 'spending_sek',
    'pending_count', 'entry_count', 'rent_sek', 'investments_sek', 'income_sek', 'splitwise_sek', 'income_minus_spent_sek',
    'spending_per_day_sek', 'rate_status', 'fx_rate', 'fx_rate_date', 'note', 'kind', 'entry_income_sek', 'total_income_sek'];
  function row(values: Record<string, string | number | null>) {
    return columns.map((key) => csvCell(String(values[key] ?? ''))).join(',');
  }
  return [
    columns.join(','),
    row({ record_type: 'range', start, end, spending_sek: summary.spending, entry_income_sek: summary.incomeEntries, pending_count: summary.pendingCount, entry_count: summary.entryCount }),
    ...entries.map((e) => row({ record_type: 'entry', ...e })),
    ...months.map((m) => row({ record_type: 'month', start: m.start, end: m.end, spending_sek: m.spending, pending_count: m.pendingCount,
      rent_sek: m.rent, investments_sek: m.investments, income_sek: m.income, entry_income_sek: m.incomeEntries, total_income_sek: m.totalIncome, splitwise_sek: m.splitwise,
      income_minus_spent_sek: m.remaining, spending_per_day_sek: m.perDay })),
  ].join('\r\n') + '\r\n';
}
