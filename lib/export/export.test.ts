import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExport, exportRange, formatExport, type ExportEntry } from './index.ts';

const description = 'Café, "åäö" | tea\nnext line';
function item(date: string, value: string | null): ExportEntry {
  return { kind: 'expense', date, amount: '2.00', currency: 'EUR', amount_sek: value, description, rate_status: value === null ? 'pending' : 'ready',
    fx_rate: value === null ? null : '10', fx_rate_date: value === null ? null : date, note: null };
}
const payload = buildExport('2026-01-31', '2026-02-01', 1, '2026-03-01',
  [item('2026-01-30', '40.04'), item('2026-01-31', '20.01'), item('2026-02-01', null), item('2026-02-02', '11.11')],
  new Map([['2026-02', { income: '200', investments: '1', rent: '50', splitwise: '-2' }]]));

test('presets include both ends across years and shifted month boundaries', () => {
  assert.deepEqual(exportRange('last-three-months', '2026-01-12'), { start: '2025-11-01', end: '2026-01-31' });
  assert.deepEqual(exportRange('last-month', '2026-01-12'), { start: '2025-12-01', end: '2025-12-31' });
  assert.deepEqual(exportRange('this-month', '2026-02-24', 25), { start: '2026-01-25', end: '2026-02-24' });
});

test('range rows include boundary dates. Monthly figures cover full intersecting periods', () => {
  assert.deepEqual(payload.summary, { spending: '20.01', incomeEntries: '0.00', pendingCount: 1, entryCount: 2 });
  assert.deepEqual(payload.entries.map((e) => e.date), ['2026-01-31', '2026-02-01']);
  assert.deepEqual(payload.months.map((m) => [m.start, m.end, m.spending]), [
    ['2026-01-01', '2026-01-31', '60.05'], ['2026-02-01', '2026-02-28', '11.11'],
  ]);
  assert.equal(payload.months[1].remaining, '135.89');
  assert.equal(payload.months[0].rent, '8750.00');
  assert.deepEqual(JSON.parse(formatExport(payload, 'json')), payload);
  assert.throws(() => buildExport('2026-02-30', '2026-03-01', 1, '2026-03-01', [], new Map()));
});

test('CSV preserves multiline text, quoted content, and null exchange amounts. Text keeps one line per entry', () => {
  const csv = formatExport(payload, 'csv');
  assert.match(csv, /^record_type,date,amount,currency,amount_sek,description,/);
  assert.ok(csv.includes('entry,2026-01-31,2.00,EUR,20.01,"Café, ""åäö"" | tea\nnext line"'));
  assert.ok(csv.includes('entry,2026-02-01,2.00,EUR,,"Café'));
  assert.ok(csv.includes('\r\nmonth,'));
  const text = formatExport(payload, 'text').split('\n');
  assert.ok(text[0].includes('20.01 SEK'));
  assert.equal(text[2], '2026-01-31 | 2.00 | EUR | 20.01 | Café, "åäö" \\| tea\\nnext line | expense');
  assert.ok(text[3].startsWith('2026-02-01 | 2.00 | EUR | pending |'));
  assert.ok(text.at(-1)?.startsWith('2026-02-01 | 2026-02-28'));
});

test('all formats distinguish settled income entries, manual income and spending', () => {
  const result = buildExport('2026-02-01', '2026-02-28', 1, '2026-02-28',
    [item('2026-02-01', '9.99'), { ...item('2026-02-01', '25'), kind: 'income' }, { ...item('2026-02-02', null), kind: 'income' }],
    new Map([['2026-02', { income: '100', investments: '0', rent: '0', splitwise: '0' }]]));
  assert.deepEqual(result.summary, { spending: '9.99', incomeEntries: '25.00', entryCount: 3, pendingCount: 1 });
  assert.equal(result.months[0].income, '100');
  assert.equal(result.months[0].totalIncome, '125.00');
  assert.equal(result.months[0].remaining, '115.01');
  assert.match(formatExport(result, 'csv'), /,income,,/);
  assert.match(formatExport(result, 'text'), / \| income\n/);
  assert.equal(JSON.parse(formatExport(result, 'json')).entries[1].kind, 'income');
});
