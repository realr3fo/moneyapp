'use client';

import { useState, useTransition } from 'react';
import { confirmImport, listImports, undoImport } from '@/lib/import/actions';
import { parseCsv, previewImport, type ImportPreview } from '@/lib/import';
import { readXlsx } from '@/lib/import/xlsx';
import { formatSek } from '@/lib/money';

type Batch = { id: string; filename: string; entryCount: number; importedAt: Date | string };
type Years = Record<string, number>;

const MAX_FILE = 5 * 1024 * 1024;

export function ImportClient({ initialBatches }: { initialBatches: Batch[] }) {
  const [fileName, setFileName] = useState('');
  const [matrix, setMatrix] = useState<string[][]>();
  const [years, setYears] = useState<Years>({});
  const [yearText, setYearText] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportPreview>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [batches, setBatches] = useState(initialBatches);
  const [busy, startTransition] = useTransition();
  const invalidYears = Object.values(yearText).some((value) => !/^[1-9]\d{3}$/.test(value) || Number(value) > 9998);

  const makePreview = (nextMatrix: string[][], nextYears: Years) => {
    const result = previewImport(nextMatrix, nextYears);
    setPreview(result);
    setError(result.errors.join(' '));
  };
  const chooseFile = (file?: File) => {
    if (!file) return;
    setError(''); setMessage(''); setPreview(undefined); setMatrix(undefined); setYearText({}); setFileName(file.name);
    if (file.size > MAX_FILE) { setError('Files must be 5 MiB or smaller.'); return; }
    startTransition(async () => {
      try {
        const nextMatrix = file.name.toLowerCase().endsWith('.xlsx') ? await readXlsx(file) : parseCsv(await file.text());
        const nextYears: Years = {};
        setMatrix(nextMatrix); setYears(nextYears); makePreview(nextMatrix, nextYears);
      } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not read this file.'); }
    });
  };
  const updateYear = (column: string, value: string) => {
    setYearText((current) => ({ ...current, [column]: value }));
    if (!matrix || !/^[1-9]\d{3}$/.test(value) || Number(value) > 9998) return;
    const next = { ...years, [column]: Number(value) };
    setYears(next); makePreview(matrix, next);
  };
  const confirm = () => {
    if (!matrix || !preview || invalidYears || preview.errors.length > 0) return;
    setMessage('');
    startTransition(async () => {
      try {
        const result = await confirmImport(fileName, matrix, years);
        setMessage(result.duplicate ? 'This file was already imported.' : `Imported ${result.entryCount} entries.`);
        setBatches(await listImports());
      } catch (reason) { setError(reason instanceof Error ? reason.message : 'Import failed.'); }
    });
  };
  const undo = (id: string) => startTransition(async () => { try { await undoImport(id); setBatches(await listImports()); setMessage('Import undone.'); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not undo import.'); } });

  return <section>
    <header><div className="eyebrow">Data transfer</div><h1 className="page-title">Import</h1><p className="muted">Upload an entry CSV or the old spending sheet to review monthly totals.</p></header>
    <div className="card stack" style={{ marginTop: 18 }}>
      <label className="field">CSV or XLSX file<input type="file" disabled={busy} accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => chooseFile(event.target.files?.[0])} /></label>
      <div className="muted">Maximum 5 MiB. Nothing is uploaded until you confirm.</div>
      {busy && <div className="muted" role="status">Reading…</div>}
      {error && <div className="negative" role="alert">{error}</div>}
      {message && <div className="positive" role="status">{message}</div>}
    </div>
    {preview && <div className="stack" style={{ marginTop: 18 }}>
      <div className="card stack"><div className="row-between"><div><div className="eyebrow">Preview</div><div className="amount">{preview.entryCount} entries</div></div><button className="btn btn-primary" type="button" disabled={busy || invalidYears || preview.errors.length > 0} onClick={confirm}>{busy ? 'Importing…' : 'Confirm import'}</button></div>{preview.format === 'sheet' && <p className="muted" style={{ margin: 0 }}>Review any differences from the sheet before confirming.</p>}</div>
      {preview.format === 'sheet' && <div className="card stack">
        <h2 className="section-heading" style={{ margin: 0 }}>Month year mapping</h2>
        {preview.months.map((month) => <label className="field row-between" key={month.column}>
          {month.label}
          <input type="text" inputMode="numeric" pattern="[1-9][0-9]{3}" maxLength={4}
            style={{ width: 92 }}
            value={yearText[month.column] ?? String(month.year)}
            onChange={(event) => updateYear(month.column, event.target.value)} />
        </label>)}
        {invalidYears && <p className="warning" role="alert">Enter a four-digit year for each month.</p>}
      </div>}
      <div className="card stack">
        <h2 className="section-heading" style={{ margin: 0 }}>Monthly totals</h2>
        {preview.months.map((month) => <div className="row-between" key={month.column}>
          <span>{month.label} {month.year}</span>
          <div style={{ textAlign: 'right' }}>
            <span className="mono">{formatSek(month.total)}</span>
            {month.mismatch && month.expected !== null && <div className="warning">Mismatch · sheet {formatSek(month.expected)}</div>}
          </div>
        </div>)}
      </div>
    </div>}
    <div className="section-heading">Import history</div>
    {batches.length === 0 ? <div className="card muted">No imports yet.</div> : <div className="stack">{batches.map((batch) => <article className="card row-between" key={batch.id}><div><strong>{batch.filename}</strong><div className="muted">{batch.entryCount} entries · {new Date(batch.importedAt).toLocaleString()}</div></div><button className="btn btn-danger" type="button" disabled={busy} onClick={() => undo(batch.id)}>Undo</button></article>)}</div>}
  </section>;
}
