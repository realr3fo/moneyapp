import { isOwner } from '@/lib/auth/owner';
import { listEntries } from '@/lib/entries/actions';
import { validDate } from '@/lib/fx';
import { stockholmToday } from '@/lib/money/month';
import { DayClient } from './day-client';
import { PublicSpending } from './public-spending';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  if (!(await isOwner())) return <PublicSpending />;

  const requested = (await searchParams).date;
  const date = typeof requested === 'string' && validDate(requested) ? requested : stockholmToday();
  const entries = await listEntries(date);
  return <DayClient key={date} initialDate={date} initialEntries={entries} />;
}
