'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveMonthFigures } from '@/lib/month/actions';
import { formatAmount, formatSek } from '@/lib/money';
import { monthForDate, stockholmToday, type MonthSummary } from '@/lib/money/month';

const amount = (value: string) => formatSek(value);
const signedClass = (value: string) => Number(value) < 0 ? 'negative' : 'positive';
const formatDay = (date: string) => new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Stockholm' }).format(new Date(`${date}T12:00:00Z`));
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function MonthClient({ summary, month, startDay }: { summary: MonthSummary; month: string; startDay: number }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [periodStart, setPeriodStart] = useState(startDay);
  const [figures, setFigures] = useState(summary.figures);
  const [message, setMessage] = useState('');
  const dailyValues = summary.days.map((day) => Number(day.total));
  const largestDay = Math.max(1, ...dailyValues.map(Math.abs));
  const chartValues = summary.days.flatMap((day) => [Number(day.running), Number(day.projected ?? day.running)]);
  const low = Math.min(0, ...chartValues);
  const high = Math.max(1, ...chartValues);
  const plot = (value: string, index: number) => {
    const x = 3 + index * 304 / Math.max(1, summary.days.length - 1);
    const y = 116 - (Number(value) - low) / (high - low) * 112;
    return `${x},${y}`;
  };
  const runningPoints = summary.days
    .flatMap((day, index) => index < summary.elapsedDays || Number(day.running) !== 0 && day.projected === null
      ? [plot(day.running, index)] : []).join(' ');
  const projectionPoints = summary.days.flatMap((day, index) => day.projected === null
    ? [] : [plot(day.projected, index)]).join(' ');
  const today = stockholmToday();
  const firstWeekday = (new Date(`${summary.start}T00:00:00Z`).getUTCDay() + 6) % 7;
  const cap = summary.safePerDay;
  const hasOutlook = summary.daysRemaining > 0 && Number(summary.totalIncome) > 0;
  const hrefForStart = (next: number) => {
    const target = month === monthForDate(today, startDay) ? monthForDate(today, next) : month;
    return `/month?month=${target}&startDay=${next}`;
  };

  useEffect(() => {
    const saved = Number(localStorage.getItem('moneyapp-month-start-day'));
    if (Number.isInteger(saved) && saved >= 1 && saved <= 31 && saved !== startDay) {
      const currentDate = stockholmToday();
      const target = month === monthForDate(currentDate, startDay) ? monthForDate(currentDate, saved) : month;
      router.replace(`/month?month=${target}&startDay=${saved}`);
    }
  }, [month, router, startDay]);
  const setStart = (value: number) => {
    const next = Math.min(31, Math.max(1, value || 1));
    setPeriodStart(next);
    localStorage.setItem('moneyapp-month-start-day', String(next));
    router.replace(hrefForStart(next));
  };
  const update = (key: keyof typeof figures, value: string) => setFigures((current) => ({ ...current, [key]: value }));
  const save = (event: React.FormEvent) => { event.preventDefault(); setMessage(''); startTransition(async () => { try { await saveMonthFigures(month, figures); setMessage('Saved'); router.refresh(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save'); } }); };

  return <>
    <div className="card stack" style={{ marginTop: 18 }}>
      <div className="row-between"><div><div className="eyebrow">Income − spent</div><div className={`amount ${signedClass(summary.remaining)}`}>{amount(summary.remaining)}</div></div><details><summary className="btn btn-ghost" aria-label="Formula information">ⓘ</summary><p className="muted" style={{ maxWidth: 250, marginBottom: 0 }}>Income − daily spending − investments − rent + signed Splitwise.</p></details></div>
      <div className="row-between"><span className="muted">Spending</span><strong className="amount">{amount(summary.spending)}</strong></div>
      <div className="row-between"><span className="muted">Manual income</span><strong className="amount amount-positive">+{amount(summary.figures.income)}</strong></div>
      <div className="row-between"><span className="muted">Sales income</span><strong className="amount amount-positive">+{amount(summary.incomeEntries)}</strong></div>
      <div className="row-between"><span className="muted">Total income</span><strong className="amount amount-positive">+{amount(summary.totalIncome)}</strong></div>
      <div className="row-between"><span className="muted">Average per day</span><strong>{amount(summary.perDay)}</strong></div>
      {summary.pendingCount > 0 && <div className="warning">{summary.pendingCount} entry rate{summary.pendingCount === 1 ? '' : 's'} pending</div>}
    </div>
    <section className="card outlook-card" aria-labelledby="outlook-heading">
      <div className="row-between"><h2 id="outlook-heading" className="section-heading" style={{ margin: 0 }}>Daily outlook</h2><span className="muted">cap 400 kr</span></div>
      {hasOutlook && cap !== null ? <><div className="outlook-value">{formatSek(cap)} <span className="muted">per day</span></div><div className="muted">{summary.daysRemaining} days remaining · projected balance {amount(summary.projectedEndBalance)}</div></> : <div className="muted">Add income and a monthly plan to see your remaining daily allowance.</div>}
    </section>
    <form className="card stack" style={{ marginTop: 10 }} onSubmit={save}>
      <div className="row-between"><h2 className="section-heading" style={{ margin: 0 }}>Monthly figures</h2><span className="muted">SEK</span></div>
      <div className="row" style={{ alignItems: 'end', flexWrap: 'wrap' }}>{([['rent', 'Rent'], ['investments', 'Investments'], ['income', 'Manual income'], ['splitwise', 'Splitwise ±']] as const).map(([key, label]) => <label className="field" style={{ flex: '1 1 45%' }} key={key}>{label}<input className="decimal-input" type="text" inputMode={key === 'splitwise' ? 'text' : 'decimal'} autoComplete="off" required aria-describedby="monthly-decimal-hint" value={figures[key]} onChange={(event) => update(key, event.target.value)} /></label>)}</div>
      <small id="monthly-decimal-hint" className="muted">Use a dot or comma for decimals.</small>
      <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Save figures'}</button>{message && <div className="muted" role="status">{message}</div>}
    </form>
    <div className="row-between" style={{ marginTop: 24 }}><h2 className="section-heading" style={{ margin: 0 }}>Daily spending</h2><span className="muted">{summary.elapsedDays}/{summary.totalDays} days</span></div>
    <div className="card" style={{ marginTop: 10 }}>
      <div className="chart-bars" role="img" aria-label="Daily spending chart">
        {summary.days.map((day, index) => <div className="bar-wrap" key={day.date} title={`${formatDay(day.date)}: ${amount(day.total)}`}>
          <span className={`bar${dailyValues[index] < 0 ? ' bar-negative' : ''}`} style={{ height: `${Math.max(1, Math.abs(dailyValues[index]) / largestDay * 100)}%` }} />
          <span className="bar-label">{index % 5 === 0 ? Number(day.date.slice(-2)) : ' '}</span>
        </div>)}
      </div>
    </div>
    <div className="row-between" style={{ marginTop: 24 }}><h2 className="section-heading" style={{ margin: 0 }}>Running total</h2><span className="muted">Projection {amount(summary.projection)}</span></div>
    <div className="card" style={{ marginTop: 10 }}>
      <svg className="chart-line" viewBox="0 0 310 120" preserveAspectRatio="none" role="img" aria-label="Running total in mint, projected spending in dashed gold">
        <polyline points={runningPoints} fill="none" stroke="var(--positive)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <polyline points={projectionPoints} fill="none" stroke="var(--warning)" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
    <div className="row-between" style={{ marginTop: 24 }}><h2 className="section-heading" style={{ margin: 0 }}>Calendar</h2><label className="row muted" style={{ fontSize: 13 }}>Starts day <input aria-label="Month starts on day" type="number" min="1" max="31" value={periodStart} onChange={(event) => setStart(Number(event.target.value))} style={{ width: 68, minHeight: 44, border: '1px solid var(--ink-line)', borderRadius: 8, background: 'var(--ink-raised)', color: '#fff', padding: 8 }} /></label></div>
    <div className="calendar-grid" style={{ marginTop: 10 }}>
      {weekdays.map((weekday) => <span key={weekday} className="calendar-weekday">{weekday}</span>)}
      {Array.from({ length: firstWeekday }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
      {summary.days.map((day) => <Link key={day.date} href={`/?date=${day.date}`} aria-label={`${formatDay(day.date)}: ${amount(day.total)}`} className={`calendar-day${day.date === today ? ' today' : ''}`}><span>{Number(day.date.slice(-2))}</span><strong>{Number(day.total) ? formatAmount(day.total) : '—'}</strong></Link>)}
    </div>
  </>;
}
