import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseSheetAmount, previewImport } from './index.ts';

test('normalizes both decimal conventions, thousands, signed values, zeros and footnotes', () => {
  for (const [source, amount] of [
    ['98.00 kr', '98.00'], ['2,334.15 kr', '2334.15'], ['2753', '2753.00'], ['1 234,50', '1234.50'],
    ['−1\u00a0234,50 kr', '-1234.50'], ['2.334,15', '2334.15'], ['0', '0.00'], ['2,334', '2334.00'],
  ]) assert.equal(parseSheetAmount(source)?.amount, amount);
  assert.deepEqual(parseSheetAmount('11314.36 kr [1]'), { amount: '11314.36', note: '[1]' });
  assert.equal(parseSheetAmount('  '), null);
  assert.throws(() => parseSheetAmount('12.3.4'));
});

test('parses BOM, semicolon CSV, embedded newlines and escaped quotes', () => {
  assert.deepEqual(parseCsv('\uFEFFDay;May;June\r\n"day\nlabel";"A""B";'), [['Day', 'May', 'June'], ['day\nlabel', 'A"B', '']]);
  assert.throws(() => parseCsv('Day,May\n1,"broken'));
});

const sheet = parseCsv('Day,May,June,December,January\n1,98.00 kr,"1 234,50",0,11314.36 [1]\n2,"2,334.15 kr",40\n31,2753\nrents,8500\nincome,20000\ninvestments,1000\nsplitwise,-100\ndaily spending,5185.15,1270,,11314.36\ncustom sum,999999\nspending/day,999\nincome - spent,999');

test('rolls December into January, imports daily and manual values only, compares sheet totals', () => {
  const preview = previewImport(sheet);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.entryCount, 6);
  assert.deepEqual(preview.months.map((m) => [m.month, m.total, m.mismatch]), [
    ['2026-05', '5185.15', false], ['2026-06', '1274.50', true], ['2026-12', '0.00', false], ['2027-01', '11314.36', false],
  ]);
  assert.deepEqual(preview.months[0].figures, { rent: '8500.00', income: '20000.00', investments: '1000.00', splitwise: '-100.00' });
  assert.deepEqual(preview.entries.at(-1), { date: '2027-01-01', amount: '11314.36', note: '[1]' });
  assert.equal(previewImport(sheet, { '1': 2025 }).entries[0].date, '2025-05-01');
});

test('flags invalid non-zero dates, duplicate dates and malformed money instead of importing partial data', () => {
  const preview = previewImport(parseCsv('Day,February\n29,10\n30,0\n1,bad\n2,1\n2,9'), { '1': 2025 });
  assert.equal(preview.errors.length, 3);
  assert.ok(preview.errors.some((s) => s.includes('Invalid calendar date')));
  assert.ok(preview.errors.some((s) => s.includes('Invalid SEK amount')));
  assert.ok(preview.errors.some((s) => s.includes('Repeated date')));
  assert.deepEqual(previewImport([['Day', 'February'], ['29', '1']], { '1': 2024 }).errors, []);
});
