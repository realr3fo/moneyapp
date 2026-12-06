import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultMonthFigures, getMonthPeriod, monthForDate, shiftMonth, stockholmToday, summarizeMonth } from './month.ts';

const amount = (date: string, amountSek: string | null) => ({ date, amountSek, rateStatus: amountSek === null ? 'pending' : 'ready' });

test('month boundaries include leap days and clamp short shifted months without gaps', () => {
  assert.deepEqual(getMonthPeriod('2024-02'), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(getMonthPeriod('2024-01', 31), { start: '2024-01-31', end: '2024-02-28' });
  assert.deepEqual(getMonthPeriod('2024-02', 31), { start: '2024-02-29', end: '2024-03-30' });
  assert.deepEqual(getMonthPeriod('2025-02', 31), { start: '2025-02-28', end: '2025-03-30' });
  assert.deepEqual(getMonthPeriod('2025-12', 25), { start: '2025-12-25', end: '2026-01-24' });
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(monthForDate('2026-01-24', 25), '2025-12');
  assert.equal(monthForDate('2026-01-25', 25), '2026-01');
  assert.equal(stockholmToday(new Date('2026-06-30T22:30:00Z')), '2026-07-01');
});

test('counts today inclusively, excludes pending and out-of-period amounts, and keeps signed adjustments', () => {
  const rows = [amount('2026-01-24', '9999'), amount('2026-01-25', '0.10'), amount('2026-01-26', '0.20'),
    amount('2026-01-26', null), amount('2026-01-27', '59.70'), amount('2026-02-25', '7777')];
  const figures = { income: '10000', investments: '100', rent: '8750', splitwise: '-50' };
  const info = summarizeMonth('2026-01', 25, '2026-01-27', rows, figures);
  assert.equal(info.spending, '60.00');
  assert.equal(info.remaining, '1040.00');
  assert.equal(info.perDay, '20.00');
  assert.equal(info.projection, '620.00');
  assert.equal(info.elapsedDays, 3);
  assert.equal(info.totalDays, 31);
  assert.equal(info.pendingCount, 1);
  assert.equal(info.days[1].pendingCount, 1);
  assert.equal(info.days[1].running, '0.30');
  assert.equal(info.days.at(-1)?.projected, '620.00');
  assert.equal(summarizeMonth('2026-01', 25, '2026-01-27', rows, { ...figures, splitwise: '50' }).remaining, '1140.00');
});

test('full past month and zero-elapsed future month use safe denominators and default rent', () => {
  const rows = [amount('2024-02-29', '29')];
  const past = summarizeMonth('2024-02', 1, '2024-03-01', rows);
  assert.equal(past.perDay, '1.00');
  assert.equal(past.elapsedDays, 29);
  assert.equal(past.days[28].running, '29.00');
  assert.equal(past.days[28].projected, null);
  const future = summarizeMonth('2024-02', 1, '2024-01-31', []);
  assert.equal(future.elapsedDays, 0);
  assert.equal(future.perDay, '0.00');
  assert.equal(future.projection, '0.00');
  assert.equal(future.figures.rent, defaultMonthFigures.rent);
  assert.equal(future.remaining, '-8750.00');
});

test('outlook includes today, settled income and signed spending; floors to whole cents', () => {
  const rows = [
    { ...amount('2026-02-26', '50.03'), kind: 'income' as const },
    { ...amount('2026-02-26', null), kind: 'income' as const },
    amount('2026-02-26', '12.02'), amount('2026-02-26', '-2'),
  ];
  const result = summarizeMonth('2026-02', 1, '2026-02-26', rows, { income: '100', rent: '10', investments: '20', splitwise: '-10' });
  assert.equal(result.daysRemaining, 3);
  assert.equal(result.remaining, '100.01');
  assert.equal(result.safePerDay, '33.33');
  assert.equal(result.projectedEndBalance, '0.02');
  assert.equal(result.spending, '10.02');
  assert.equal(result.incomeEntries, '50.03');
  assert.equal(result.totalIncome, '150.03');
  assert.equal(result.days[25].income, '50.03');
  assert.equal(result.days[25].total, '10.02');
  assert.equal(result.pendingCount, 1);
});

test('outlook honors cap, deficits, closed periods and shifted future periods', () => {
  const figures = { income: '20000', rent: '0', investments: '0', splitwise: '0' };
  const future = summarizeMonth('2026-02', 25, '2026-02-24', [], figures);
  assert.equal(future.daysRemaining, 28);
  assert.equal(future.safePerDay, '400.00');
  assert.equal(future.projectedEndBalance, '8800.00');
  const past = summarizeMonth('2026-02', 25, '2026-03-25', [], figures);
  assert.equal(past.daysRemaining, 0);
  assert.equal(past.safePerDay, '0.00');
  assert.equal(past.projectedEndBalance, '20000.00');
  const deficit = summarizeMonth('2026-02', 25, '2026-03-24', []);
  assert.equal(deficit.daysRemaining, 1);
  assert.equal(deficit.safePerDay, '0.00');
  assert.equal(deficit.projectedEndBalance, '-8750.00');
});
