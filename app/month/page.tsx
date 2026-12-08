import { requireOwner } from '@/lib/auth/owner';
import Link from 'next/link';
import { readMonth } from '@/lib/month/actions';
import { monthForDate, shiftMonth, stockholmToday } from '@/lib/money/month';
import { MonthClient } from './month-client';

export const dynamic = 'force-dynamic';

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function MonthPage({ searchParams }: { searchParams: Promise<{ month?: string; startDay?: string }> }) {
  await requireOwner();
  const params = await searchParams;
  const today = stockholmToday();
  const parsedStart = Number(params.startDay);
  const startDay = Number.isInteger(parsedStart) && parsedStart >= 1 && parsedStart <= 31 ? parsedStart : 1;
  const currentMonth = monthForDate(today, startDay);
  const month = params.month && monthPattern.test(params.month) ? params.month : currentMonth;
  const summary = await readMonth(month, startDay, today);
  const title = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'Europe/Stockholm' }).format(new Date(`${month}-15T12:00:00Z`));
  return <section>
    <header className="row-between"><div><div className="eyebrow">Monthly overview</div><h1 className="page-title">{title}</h1></div><Link className="btn btn-ghost" href={`/month?month=${currentMonth}&startDay=${startDay}`}>Today</Link></header>
    <div className="row-between" style={{ marginTop: 16 }}><Link className="btn btn-secondary" href={`/month?month=${shiftMonth(month, -1)}&startDay=${startDay}`} aria-label="Previous month">‹</Link><span className="mono muted">{summary.start} → {summary.end}</span><Link className="btn btn-secondary" href={`/month?month=${shiftMonth(month, 1)}&startDay=${startDay}`} aria-label="Next month">›</Link></div>
    <MonthClient key={month} summary={summary} month={month} startDay={startDay} />
  </section>;
}
