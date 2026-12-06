import { fromCents, toCents } from '../money/index.ts';
import { SUPPORTED_CURRENCIES, validDate, validRate, type Currency } from '../fx/index.ts';
import type { MonthFigures } from '../money/month.ts';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 512;
export const MAX_COLUMNS = 64;
const MAX_ENTRY_ROWS = 5001; // Header plus 5,000 dated entries.
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthAliases = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

export function parseCsv(input: string): string[][] {
  if (input.length > MAX_FILE_BYTES) throw new Error('CSV exceeds the 5 MiB limit');
  const text = input.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 24).find((row) => /[,;\t]/.test(row)) ?? '';
  const delimiter = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, closed = false;
  function endCell() {
    row.push(cell);
    if (row.length > MAX_COLUMNS) throw new Error('Too many columns in sheet');
    cell = '';
    closed = false;
  }
  function endRow() {
    endCell();
    rows.push(row);
    if (rows.length > (isEntryHeader(rows[0]) ? MAX_ENTRY_ROWS : MAX_ROWS)) throw new Error('Too many rows in sheet');
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === delimiter) endCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else if (ch === '"' && !cell && !closed) quoted = true;
    else if (closed || ch === '"') throw new Error('Invalid quoted CSV cell');
    else cell += ch;
  }
  if (quoted) throw new Error('Unclosed quoted CSV cell');
  if (cell || row.length || closed) endRow();
  return rows;
}

export function parseSheetAmount(cell: string) {
  const notes = cell.match(/\[\d+\]/g) ?? [];
  const text = cell.replace(/\[\d+\]/g, '').replace(/kr\.?\s*$/i, '').trim().replace(/\s+/g, '').replace(/^−/, '-');
  if (!text) return null;
  let normalized = text;
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text)) normalized = text.replaceAll(',', '');
  else if (/^[+-]?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text)) normalized = text.replaceAll('.', '').replace(',', '.');
  else normalized = text.replace(',', '.');
  normalized = normalized.replace(/^\+/, '');
  if (!/^-?\d{1,14}(?:\.\d{1,2})?$/.test(normalized)) throw new Error('Invalid SEK amount');
  return { amount: fromCents(toCents(normalized)), note: notes.join(' ') || null };
}

function monthNumber(value: string) {
  const name = value.trim().toLowerCase().replace(/\.$/, '');
  return monthNames.findIndex((month, i) => [month.toLowerCase(), month.toLowerCase().slice(0, 3), monthAliases[i], monthAliases[i].slice(0, 3)].includes(name)) + 1;
}

export function monthHeader(matrix: string[][]) {
  return matrix.findIndex((row) => row.some((value, i) => i > 0 && monthNumber(value)));
}

const fields: Record<string, keyof MonthFigures> = { rents: 'rent', investments: 'investments', splitwise: 'splitwise', income: 'income' };

type ImportMonth = { column: string; label: string; year: number; month: string; total: string; expected: string | null; mismatch: boolean; figures: Partial<MonthFigures> };
type SheetEntry = { date: string; amount: string; note: string | null };
type DatedEntry = SheetEntry & { currency: Currency; description: string; amountSek: string; fxRate: string; rateStatus: 'manual' | 'ready' };
export type ImportPreview = { format: 'sheet' | 'entries'; entryCount: number; entries: (SheetEntry | DatedEntry)[]; months: ImportMonth[]; errors: string[] };

const entryColumns = ['date', 'amount', 'currency', 'description', 'amount_sek', 'fx_rate', 'note'];
function isEntryHeader(row: string[] | undefined) {
  return row?.includes('amount_sek') || row?.includes('fx_rate');
}

function decimalUnits(value: string, places: number) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(places, '0'));
}

function previewEntries(matrix: string[][], result: ImportPreview) {
  const header = matrix[0];
  const required = entryColumns.every((name) => header.includes(name));
  if (!required || header.some((name) => !entryColumns.includes(name) && name !== 'rate_status') || new Set(header).size !== header.length) {
    result.errors.push('Expected an entry CSV with columns ' + entryColumns.join(', ') + ' and optional rate_status.');
    return result;
  }
  const totals = new Map<string, bigint>();
  for (const [index, row] of matrix.entries()) {
    if (index === 0 || (row.length === 1 && row[0] === '')) continue;
    const value = (name: string) => row[header.indexOf(name)]?.trim() ?? '';
    try {
      if (row.length !== header.length) throw new Error('Wrong number of columns');
      const date = value('date'), currency = value('currency') as Currency;
      const amount = value('amount'), amountSek = value('amount_sek'), fxRate = value('fx_rate');
      const description = value('description');
      if (!validDate(date) || !SUPPORTED_CURRENCIES.includes(currency)) throw new Error('Invalid date or currency');
      if (!description) throw new Error('Missing description');
      if (!/^-?\d{1,14}(?:\.\d{1,4})?$/.test(amount) || !/^-?\d{1,14}(?:\.\d{1,2})?$/.test(amountSek) || !validRate(fxRate)) throw new Error('Invalid amount or exchange rate precision');
      const original = decimalUnits(amount, 4), cents = toCents(amountSek);
      if (!original || !cents || (original < 0n) !== (cents < 0n)) throw new Error('Amounts must be nonzero with matching signs');
      const rateStatus = currency === 'SEK' ? 'ready' : 'manual';
      if (header.includes('rate_status') && value('rate_status') !== rateStatus) throw new Error('Invalid rate status');
      const rate = decimalUnits(fxRate, 10);
      if (currency === 'SEK') {
        if (rate !== 10n ** 10n || original !== cents * 100n) throw new Error('SEK amounts and rate must agree');
      } else {
        // Accept either nearest rate on an exact tie at the database's 10-place precision.
        const difference = original * rate - cents * 10n ** 12n;
        if (2n * (difference < 0n ? -difference : difference) > (original < 0n ? -original : original)) throw new Error('FX rate must equal amount_sek divided by amount, rounded to ten places');
      }
      result.entries.push({ date, amount, currency, description, amountSek: fromCents(cents), fxRate, rateStatus, note: value('note') || null });
      const month = date.slice(0, 7);
      totals.set(month, (totals.get(month) ?? 0n) + cents);
    } catch (error) {
      result.errors.push('Entry row ' + (index + 1) + ': ' + (error as Error).message);
    }
  }
  for (const [month, total] of [...totals].sort(([a], [b]) => a.localeCompare(b))) {
    result.months.push({ column: month, label: monthNames[Number(month.slice(5)) - 1], year: Number(month.slice(0, 4)), month, total: fromCents(total), expected: null, mismatch: false, figures: {} });
  }
  result.entryCount = result.entries.length;
  if (!result.entryCount && !result.errors.length) result.errors.push('No entries to import');
  return result;
}

export function previewImport(matrix: string[][], years: Record<string, number> = {}): ImportPreview {
  if (!Array.isArray(matrix) || matrix.length > MAX_ENTRY_ROWS || matrix.some((r) => !Array.isArray(r) || r.length > MAX_COLUMNS || r.some((v) => typeof v !== 'string' || v.length > 4096))) {
    throw new Error('Sheet exceeds the supported dimensions or contains an invalid cell');
  }
  const format = isEntryHeader(matrix[0]) ? 'entries' : 'sheet';
  const result: ImportPreview = { format, entryCount: 0, entries: [], months: [], errors: [] };
  if (format === 'entries') {
    // Leave room for server-action metadata within the framework's default 1 MiB request.
    if (new TextEncoder().encode(JSON.stringify(matrix)).length > 900_000) throw new Error('Entry CSV is too large for a single import');
    return previewEntries(matrix, result);
  }
  if (matrix.length > MAX_ROWS) throw new Error('Too many rows in sheet');
  const header = monthHeader(matrix);
  if (header < 0) { result.errors.push('No month columns found'); return result; }
  let previous = 0, year = 2026;
  const dates = new Set<string>();
  const monthKeys = new Set<string>();
  for (const [col, label] of matrix[header].entries()) {
    const number = monthNumber(label);
    if (!number || !col) continue;
    if (number < previous) year++;
    previous = number;
    const mappedYear = years[String(col)] ?? year;
    const key = String(mappedYear) + '-' + String(number).padStart(2, '0');
    if (!Number.isInteger(mappedYear) || mappedYear < 1000 || mappedYear > 9998) result.errors.push('Choose a four-digit year for ' + label);
    if (monthKeys.has(key)) result.errors.push('Repeated month ' + key);
    monthKeys.add(key);
    const month: ImportMonth = { column: String(col), label: monthNames[number - 1], year: mappedYear, month: key, total: '0.00', expected: null, mismatch: false, figures: {} };
    let total = 0n;
    for (let r = header + 1; r < matrix.length; r++) {
      const row = matrix[r], name = (row[0] ?? '').trim().toLowerCase();
      const day = /^\d{1,2}$/.test(name);
      const field = Object.hasOwn(fields, name) ? fields[name] : null;
      if (!day && !field && name !== 'daily spending') continue;
      try {
        const cell = parseSheetAmount(row[col] ?? '');
        if (!cell) continue;
        if (field) {
          if (month.figures[field] !== undefined) throw new Error('Repeated monthly value');
          month.figures[field] = cell.amount;
        } else if (name === 'daily spending') {
          if (month.expected !== null) throw new Error('Repeated daily spending total');
          month.expected = cell.amount;
        } else if (cell.amount !== '0.00') {
          const date = key + '-' + name.padStart(2, '0');
          if (!validDate(date)) throw new Error('Invalid calendar date ' + date);
          if (dates.has(date)) throw new Error('Repeated date ' + date);
          dates.add(date);
          result.entries.push({ date, amount: cell.amount, note: cell.note });
          total += toCents(cell.amount);
        }
      } catch (error) {
        result.errors.push(month.label + ' row ' + (r + 1) + ' (' + name + '): ' + (error as Error).message);
      }
    }
    month.total = fromCents(total);
    month.mismatch = month.expected !== null && month.expected !== month.total;
    result.months.push(month);
  }
  result.entries.sort((a, b) => a.date.localeCompare(b.date));
  result.entryCount = result.entries.length;
  if (!result.entryCount && result.months.every((m) => !Object.keys(m.figures).length)) result.errors.push('No spending or monthly figures to import');
  return result;
}
