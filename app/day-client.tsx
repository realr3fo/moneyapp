'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { deleteEntry, getDisplayRate, listEntries, restoreEntry, retryPendingRate, saveEntry, suggestions, type EntryInput } from '@/lib/entries/actions';
import { amountFromSek, formatAmount, formatSek, sumAmounts } from '@/lib/money';
import { SUPPORTED_CURRENCIES as currencies, type Currency } from '@/lib/fx';
import type { Entry } from '@/db/schema';

const todayInStockholm = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
const shiftDate = (date: string, days: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const readableDate = (date: string) => new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Stockholm' }).format(new Date(`${date}T12:00:00Z`));

export function DayClient({ initialDate, initialEntries }: { initialDate: string; initialEntries: Entry[] }) {
  const [date, setDate] = useState(initialDate);
  const [items, setItems] = useState<Entry[]>(initialEntries);
  const [form, setForm] = useState<EntryInput>({ date: initialDate, amount: '', currency: 'SEK', description: '', kind: 'expense' });
  const [editing, setEditing] = useState<string>();
  const [matches, setMatches] = useState<string[]>([]);
  const [toast, setToast] = useState<{ entry: Entry; message: string }>();
  const [displayCurrency, setDisplayCurrency] = useState(() => typeof window === 'undefined' ? 'SEK' : localStorage.getItem('moneyapp-display-currency') || 'SEK');
  const [displayRate, setDisplayRate] = useState('1');
  const [displayPending, setDisplayPending] = useState(false);
  const [error, setError] = useState('');
  const suggestionRequest = useRef(0);
  useEffect(() => { const storedCurrency = localStorage.getItem('moneyapp-last-currency') as EntryInput['currency'] | null; const storedDisplay = localStorage.getItem('moneyapp-display-currency'); window.setTimeout(() => { if (storedCurrency) setForm((current) => ({ ...current, currency: storedCurrency })); if (storedDisplay && currencies.includes(storedDisplay as typeof currencies[number])) setDisplayCurrency(storedDisplay); }, 0); }, []);
  const [busy, startTransition] = useTransition();
  const spending = useMemo(() => sumAmounts(items.filter((item) => item.kind !== 'income' && item.amountSek !== null).map((item) => item.amountSek as string)), [items]);
  const income = useMemo(() => sumAmounts(items.filter((item) => item.kind === 'income' && item.amountSek !== null).map((item) => item.amountSek as string)), [items]);
  useEffect(() => { let active = true; const reset = window.setTimeout(() => { if (displayCurrency === 'SEK') { setDisplayRate('1'); setDisplayPending(false); } else setDisplayPending(true); }, 0); if (displayCurrency === 'SEK') return () => { active = false; window.clearTimeout(reset); }; getDisplayRate(date, displayCurrency as Currency).then((result) => { if (!active) return; window.setTimeout(() => { if (result?.status === 'ready') { setDisplayRate(result.rate); setDisplayPending(false); } else setDisplayPending(true); }, 0); }).catch(() => active && window.setTimeout(() => setDisplayPending(true), 0)); return () => { active = false; window.clearTimeout(reset); }; }, [date, displayCurrency]);

  const loadDay = (nextDate: string) => startTransition(async () => { setDate(nextDate); setForm((f) => ({ ...f, date: nextDate })); setItems(await listEntries(nextDate)); });
  const changeDate = (days: number) => loadDay(shiftDate(date, days));
  const update = (key: keyof EntryInput, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const submit = (event: React.FormEvent) => { event.preventDefault(); setError(''); startTransition(async () => { try { const saved = await saveEntry(form); setItems((current) => form.id ? current.map((e) => e.id === saved.id ? saved : e) : [saved, ...current]); localStorage.setItem('moneyapp-last-currency', form.currency); if (saved.date !== date) loadDay(saved.date); setForm({ date: saved.date, amount: '', currency: form.currency, description: '' }); setEditing(undefined); setMatches([]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save entry'); } }); };
  const edit = (entry: Entry) => { setEditing(entry.id); setForm({ id: entry.id, date: entry.date, amount: entry.amount, currency: entry.currency as EntryInput['currency'], description: entry.description, kind: entry.kind ?? 'expense', note: entry.note ?? '', manualRate: entry.rateStatus === 'manual' ? entry.fxRate : undefined }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const retry = (entry: Entry) => startTransition(async () => { try { const saved = await retryPendingRate(entry.id); if (saved) setItems((current) => current.map((item) => item.id === saved.id ? saved : item)); } catch (e) { setError(e instanceof Error ? e.message : 'Retry failed'); } });
  const remove = (entry: Entry) => startTransition(async () => { await deleteEntry(entry.id); setItems((current) => current.filter((e) => e.id !== entry.id)); setToast({ entry, message: 'Entry deleted' }); setTimeout(() => setToast(undefined), 5000); });
  const undo = () => { if (!toast) return; const deleted = toast.entry; startTransition(async () => { const restored = await restoreEntry(deleted); if (restored) setItems((current) => [restored, ...current]); setToast(undefined); }); };

  return <section onTouchStart={(event) => { const t = event.touches[0]; const el = event.currentTarget as HTMLElement; el.dataset.touchX = String(t.clientX); el.dataset.touchY = String(t.clientY); }} onTouchEnd={(event) => { const el = event.currentTarget as HTMLElement; const dx = event.changedTouches[0].clientX - Number(el.dataset.touchX); const dy = event.changedTouches[0].clientY - Number(el.dataset.touchY); if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.4) changeDate(dx < 0 ? 1 : -1); }}>
    <header className="row-between"><div><div className="brand-lockup">moneyapp</div><h1 className="page-title">Quick add</h1></div><button className="btn btn-ghost" type="button" onClick={() => loadDay(todayInStockholm())}>Today</button></header>
    <div className="row-between" style={{ marginTop: 12 }}><span className="muted">Display currency</span><select id="display-currency" className="btn btn-secondary" value={displayCurrency} onChange={(e) => { setDisplayCurrency(e.target.value); localStorage.setItem('moneyapp-display-currency', e.target.value); }}>{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></div>
    <form className="card stack quick-add-form" onSubmit={submit} style={{ marginTop: 22 }}>
      <div className="entry-kind" role="group" aria-label="Entry type"><button className={`btn ${form.kind !== 'income' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={form.kind !== 'income'} onClick={() => update('kind', 'expense')}>Expense</button><button className={`btn ${form.kind === 'income' ? 'btn-primary' : 'btn-secondary'}`} type="button" aria-pressed={form.kind === 'income'} onClick={() => update('kind', 'income')}>Income</button></div>
      <div className="row" style={{ alignItems: 'end' }}><label className="field" style={{ flex: 1 }}>Amount<input required className="decimal-input" type="text" inputMode="decimal" autoComplete="off" value={form.amount} onChange={(e) => update('amount', e.target.value)} placeholder="0.00" /></label><label className="field" style={{ width: 104 }}>Currency<select value={form.currency} onChange={(e) => { update('currency', e.target.value); localStorage.setItem('moneyapp-last-currency', e.target.value); }}>{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label></div>
      <label className="field">Description<input required autoComplete="off" value={form.description} onChange={(e) => { const query = e.target.value; const request = ++suggestionRequest.current; update('description', query); if (!query.trim()) { setMatches([]); return; } void suggestions(query).then((found) => { if (request === suggestionRequest.current) setMatches(found); }).catch(() => undefined); }} placeholder="What was it?" />{matches.length > 0 && <span className="row entry-suggestions">{matches.map((match) => <button className="btn btn-secondary" type="button" key={match} onClick={() => { update('description', match); setMatches([]); }}>{match}</button>)}</span>}</label>
      <details><summary className="muted" style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>Advanced rate</summary><label className="field" style={{ marginTop: 10 }}>Manual rate to SEK<input className="decimal-input" type="text" inputMode="decimal" autoComplete="off" value={form.manualRate ?? ''} onChange={(e) => setForm((current) => ({ ...current, manualRate: e.target.value || null }))} placeholder="Optional override" /></label></details>
      <div className="form-actions">
        <label className="field date-field">
          Date
          <input required type="date" value={form.date} onChange={(e) => update('date', e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={busy}>
          {editing ? 'Save changes' : form.kind === 'income' ? 'Add income' : 'Add expense'}
        </button>
      </div>
      {editing && <button className="btn btn-ghost" type="button" onClick={() => { setEditing(undefined); setForm({ date, amount: '', currency: form.currency, description: '', kind: 'expense' }); }}>Cancel edit</button>}
      {error && <div className="negative" role="alert">{error}</div>}
    </form>
    <div className="row-between day-summary" style={{ marginTop: 26 }}><button className="btn btn-secondary" type="button" aria-label="Previous day" onClick={() => changeDate(-1)}>‹</button><div style={{ textAlign: 'center' }}><div className="eyebrow">{readableDate(date)}</div><div className="amount amount-negative">−{displayCurrency === 'SEK' ? formatSek(spending) : displayPending ? 'Rate pending' : `${formatAmount(amountFromSek(spending, displayRate))} ${displayCurrency}`}</div><div className="amount amount-positive">+{displayCurrency === 'SEK' ? formatSek(income) : displayPending ? 'Rate pending' : `${formatAmount(amountFromSek(income, displayRate))} ${displayCurrency}`}</div>{displayCurrency !== 'SEK' && <div className="muted">{formatSek(spending)} spent · {formatSek(income)} income</div>}</div><button className="btn btn-secondary" type="button" aria-label="Next day" onClick={() => changeDate(1)}>›</button></div>
    <div className="section-heading">Entries · swipe to change day</div>
    {items.length === 0 ? <div className="card muted">Nothing logged yet.</div> : <div>{items.map((entry) => <article className="card row-between" key={entry.id}><div className="entry-details"><div className={`amount ${entry.kind === 'income' ? 'amount-positive' : 'amount-negative'}`}>{entry.kind === 'income' ? '+' : '−'}{entry.currency === 'SEK' ? formatSek(entry.amount) : `${formatAmount(entry.amount)} ${entry.currency}`}</div><div>{entry.description} <span className="muted">· {entry.kind === 'income' ? 'Income' : 'Expense'}</span></div>{entry.currency !== 'SEK' && <div className="muted">{formatSek(entry.amountSek ?? '0')}</div>}{entry.rateStatus === 'pending' && <div className="warning">Rate pending</div>}</div><div className="row entry-actions"><button className="btn btn-ghost" type="button" onClick={() => edit(entry)}>Edit</button>{entry.rateStatus === 'pending' && <button className="btn btn-secondary" type="button" onClick={() => retry(entry)} disabled={busy}>Retry</button>}<button className="btn btn-danger" type="button" onClick={() => remove(entry)}>Delete</button></div></article>)}</div>}
    {toast && <div className="card row-between" style={{ position: 'fixed', right: 18, bottom: 92, left: 18, zIndex: 20 }}><span>{toast.message}</span><button className="btn btn-primary" type="button" onClick={undo}>Undo</button></div>}
  </section>;
}
