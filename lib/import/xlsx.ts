import { MAX_COLUMNS, MAX_FILE_BYTES, MAX_ROWS, monthHeader } from './index';
import { fromCents, toCents } from '../money';

const decoder = new TextDecoder('utf-8', { fatal: true });
const MAX_XML = 8 * 1024 * 1024;
type Part = { offset: number; method: number; packed: number; unpacked: number };

function zipParts(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const u16 = (p: number) => view.getUint16(p, true);
  const u32 = (p: number) => view.getUint32(p, true);
  let eocd = bytes.length - 22;
  while (eocd >= Math.max(0, bytes.length - 65557) && u32(eocd) !== 0x06054b50) eocd--;
  if (eocd < Math.max(0, bytes.length - 65557) || u16(eocd + 4) || u16(eocd + 6)) throw new Error('Invalid XLSX archive');
  const count = u16(eocd + 10);
  if (count > 2048) throw new Error('Workbook has too many archive parts');
  let pos = u32(eocd + 16);
  const parts = new Map<string, Part>();
  for (let i = 0; i < count; i++) {
    if (u32(pos) !== 0x02014b50) throw new Error('Invalid XLSX directory');
    const nameSize = u16(pos + 28);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameSize));
    if (parts.has(name)) throw new Error('Repeated workbook part');
    parts.set(name, { method: u16(pos + 10), packed: u32(pos + 20), unpacked: u32(pos + 24), offset: u32(pos + 42) });
    pos += 46 + nameSize + u16(pos + 30) + u16(pos + 32);
  }
  let expanded = 0;
  async function xml(name: string) {
    const part = parts.get(name);
    if (!part || part.unpacked > MAX_XML || expanded + part.unpacked > 16 * 1024 * 1024) throw new Error('Unsupported or oversized workbook part');
    if (u32(part.offset) !== 0x04034b50) throw new Error('Invalid workbook part header');
    const start = part.offset + 30 + u16(part.offset + 26) + u16(part.offset + 28);
    if (start + part.packed > bytes.length) throw new Error('Truncated workbook');
    const data = new Uint8Array(buffer, start, part.packed);
    let output: Uint8Array<ArrayBuffer> = data;
    if (part.method === 8) {
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      output = new Uint8Array(part.unpacked);
      let offset = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > output.length) {
          await reader.cancel();
          throw new Error('Workbook exceeds its stated size');
        }
        output.set(value, offset);
        offset += value.length;
      }
      if (offset !== output.length) throw new Error('Truncated workbook XML');
    } else if (part.method !== 0 || data.length !== part.unpacked) throw new Error('Unsupported workbook compression');
    expanded += output.length;
    const source = decoder.decode(output);
    if (/<!DOCTYPE/i.test(source)) throw new Error('Unsupported workbook XML declaration');
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('Invalid workbook XML');
    return doc;
  }
  return { parts, xml };
}

function elements(node: Document | Element, name: string) {
  return Array.from(node.getElementsByTagNameNS('*', name));
}

function richText(node: Element) {
  return elements(node, 't').map((t) => t.textContent ?? '').join('');
}

function sheetRows(doc: Document, strings: string[]) {
  const matrix: string[][] = [];
  for (const cell of elements(doc, 'c')) {
    const ref = /^([A-Z]+)([1-9]\d*)$/.exec(cell.getAttribute('r') ?? '');
    if (!ref) throw new Error('Invalid workbook cell reference');
    const row = Number(ref[2]) - 1;
    const column = [...ref[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const type = cell.getAttribute('t');
    let value = elements(cell, 'v')[0]?.textContent ?? '';
    if (type === 'inlineStr') value = richText(cell);
    else if (type === 's') {
      if (!/^\d+$/.test(value) || strings[Number(value)] === undefined) throw new Error('Invalid workbook shared string');
      value = strings[Number(value)];
    } else if ((!type || type === 'n') && /^-?\d+\.\d{3,}$/.test(value)) {
      // XLSX numeric cells have no locale separators and may include floating-point residue.
      value = fromCents(toCents(value));
    }
    if (!value) continue;
    if (row >= MAX_ROWS || column >= MAX_COLUMNS || value.length > 4096) throw new Error('Workbook exceeds the supported sheet dimensions');
    while (matrix.length <= row) matrix.push([]);
    while (matrix[row].length <= column) matrix[row].push('');
    matrix[row][column] = value;
  }
  return matrix;
}

export async function readXlsx(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE_BYTES) throw new Error('Workbook exceeds the 5 MiB limit');
  const { parts, xml } = zipParts(await file.arrayBuffer());
  const workbook = await xml('xl/workbook.xml');
  const rels = elements(await xml('xl/_rels/workbook.xml.rels'), 'Relationship');
  const shared = parts.has('xl/sharedStrings.xml') ? elements(await xml('xl/sharedStrings.xml'), 'si').map(richText) : [];
  for (const sheet of elements(workbook, 'sheet')) {
    const id = Array.from(sheet.attributes).find((a) => a.localName === 'id')?.value;
    const rel = rels.find((r) => r.getAttribute('Id') === id && r.getAttribute('Type')?.endsWith('/worksheet'));
    if (!rel || rel.getAttribute('TargetMode') === 'External') continue;
    const path = new URL(rel.getAttribute('Target') ?? '', 'https://workbook.invalid/xl/workbook.xml');
    if (path.origin !== 'https://workbook.invalid') throw new Error('Unsupported external worksheet');
    const rows = sheetRows(await xml(path.pathname.slice(1)), shared);
    if (monthHeader(rows) >= 0) return rows;
  }
  throw new Error('No worksheet with month columns found in workbook');
}
