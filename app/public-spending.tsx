import Link from 'next/link';
import { formatSek } from '@/lib/money';
import { readPublicSpending } from '@/lib/spending/summary';

const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function PublicSpending() {
  const months = await readPublicSpending();

  return (
    <section className="stack">
      <header className="stack">
        <h1 className="page-title">Monthly spending</h1>
        <div><Link className="btn btn-secondary" href="/unlock">Owner sign-in</Link></div>
      </header>
      {months.length ? (
        <dl className="stack spending-totals" aria-label="Monthly spending totals in SEK">
          {months.map(({ month, total }) => (
            <div className="card row-between" key={month}>
              <dt><time dateTime={month}>{monthLabel.format(new Date(month + '-01T00:00:00Z'))}</time></dt>
              <dd className="amount">{formatSek(total ?? '0')}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="muted">No monthly spending to show yet.</p>}
    </section>
  );
}
