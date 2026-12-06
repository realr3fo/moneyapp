'use client';

import { useEffect, useState, useTransition } from 'react';
import { readExport } from '@/lib/export/actions';
import { exportRange, formatExport, type ExportPayload } from '@/lib/export';
import { stockholmToday } from '@/lib/money/month';
import { formatSek } from '@/lib/money';

type Preset = 'this-month' | 'last-month' | 'last-three-months' | 'custom';

function download(payload: ExportPayload, format: 'csv' | 'json') {
  const blob = new Blob([formatExport(payload, format)], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = `moneyapp-${payload.start}-${payload.end}.${format}`; anchor.rel = 'noopener'; document.body.append(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportClient({ initialPayload }: { initialPayload: ExportPayload }) {
  const [payload, setPayload] = useState(initialPayload);
  const [preset, setPreset] = useState<Preset>('this-month');
  const [start, setStart] = useState(initialPayload.start);
  const [end, setEnd] = useState(initialPayload.end);
  const [status, setStatus] = useState('');
  const [copyFallback, setCopyFallback] = useState('');
  const [startDay, setStartDay] = useState(1);
  const [busy, startTransition] = useTransition();
  const dirtyCustom = preset === 'custom' && (start !== payload.start || end !== payload.end);
  useEffect(() => { const raw = Number(localStorage.getItem('moneyapp-month-start-day')); if (Number.isInteger(raw) && raw >= 1 && raw <= 31) window.setTimeout(() => setStartDay(raw), 0); }, []);
  const load = (nextPreset: Preset, nextStart = start, nextEnd = end) => startTransition(async () => { try { const today = stockholmToday(); const range = nextPreset === 'custom' ? { start: nextStart, end: nextEnd } : exportRange(nextPreset, today, startDay); if (range.start > range.end) throw new Error('Choose a valid date range'); setPreset(nextPreset); setStart(range.start); setEnd(range.end); setPayload(await readExport(range.start, range.end, startDay)); setStatus(`Loaded ${range.start} to ${range.end}`); } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not load export'); } });
  const copy = async () => { const value = formatExport(payload, 'text'); setCopyFallback(''); try { await navigator.clipboard.writeText(value); setStatus('Copied export text'); } catch { try { const area = document.createElement('textarea'); area.value = value; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select(); const copied = document.execCommand('copy'); area.remove(); if (copied) { setStatus('Copied export text'); return; } } catch { /* Safari may block both clipboard paths. */ } setCopyFallback(value); setStatus('Clipboard unavailable; select the text below'); } };

  return <section>
    <div className="eyebrow">Data out</div><h1 className="page-title">Export</h1>
    <div className="card stack" style={{ marginTop: 22 }}>
      <label className="field">Range<select value={preset} onChange={(e) => load(e.target.value as Preset)}><option value="this-month">This month</option><option value="last-month">Last month</option><option value="last-three-months">Last 3 months</option><option value="custom">Custom dates</option></select></label>
      {preset === 'custom' && <div className="row" style={{ flexWrap: 'wrap', alignItems: 'end' }}><label className="field" style={{ flex: '1 1 150px' }}>From<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label><label className="field" style={{ flex: '1 1 150px' }}>To<input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label><button className="btn btn-secondary" type="button" onClick={() => load('custom')} disabled={busy || !start || !end || start > end}>Apply</button></div>}
      <div className="row" style={{ flexWrap: 'wrap' }}><button className="btn btn-primary" type="button" onClick={() => download(payload, 'csv')} disabled={busy || dirtyCustom}>Download CSV</button><button className="btn btn-secondary" type="button" onClick={() => download(payload, 'json')} disabled={busy || dirtyCustom}>Download JSON</button><button className="btn btn-secondary" type="button" onClick={copy} disabled={busy || dirtyCustom}>Copy as text</button></div>
      {copyFallback && <textarea className="field" readOnly aria-label="Export text to copy" value={copyFallback} onFocus={(event) => event.currentTarget.select()} style={{ minHeight: 180, width: '100%', padding: 10 }} />}
    </div>
    <div className="card stack" style={{ marginTop: 12 }}><div className="row-between"><span>Range</span><strong>{payload.start} – {payload.end}</strong></div><div className="row-between"><span>Entries</span><strong>{payload.summary.entryCount}</strong></div><div className="row-between"><span>Spending</span><strong>{formatSek(payload.summary.spending)}</strong></div>{payload.summary.pendingCount > 0 && <div className="warning">{payload.summary.pendingCount} pending rate entries are included without SEK totals.</div>}</div>
    <p className="muted" role="status" aria-live="polite" style={{ minHeight: 24 }}>{status}</p>
  </section>;
}
