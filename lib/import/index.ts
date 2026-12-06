import { fromCents, toCents } from '../money/index.ts';
import { validDate } from '../fx/index.ts';
import type { MonthFigures } from '../money/month.ts';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 512;
export const MAX_COLUMNS = 64;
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
    if (rows.length > MAX_ROWS) throw new Error('Too many rows in sheet');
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
export type ImportPreview = { entryCount: number; entries: { date: string; amount: string; note: string | null }[]; months: ImportMonth[]; errors: string[] };

export function previewImport(matrix: string[][], years: Record<string, number> = {}): ImportPreview {
  const result: ImportPreview = { entryCount: 0, entries: [], months: [], errors: [] };
  if (!Array.isArray(matrix) || matrix.length > MAX_ROWS || matrix.some((r) => !Array.isArray(r) || r.length > MAX_COLUMNS || r.some((v) => typeof v !== 'string' || v.length > 4096))) {
    throw new Error('Sheet exceeds the supported dimensions or contains an invalid cell');
  }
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
