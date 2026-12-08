'use server';

import { asc, between } from 'drizzle-orm';
import { db } from '@/db';
import { requireOwner } from '@/lib/auth/owner';
import { entries, monthlyFigures } from '@/db/schema';
import { stockholmToday } from '@/lib/money/month';
import { buildExport, exportBounds } from './index';

export async function readExport(start: string, end: string, startDay = 1) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  const { first, last, periodStart, periodEnd } = exportBounds(start, end, startDay);
  return db.transaction(async (tx) => {
    const rows = await tx.select({
      kind: entries.kind, date: entries.date, amount: entries.amount, currency: entries.currency, amount_sek: entries.amountSek,
      description: entries.description, rate_status: entries.rateStatus, fx_rate: entries.fxRate,
      fx_rate_date: entries.fxRateDate, note: entries.note,
    }).from(entries).where(between(entries.date, periodStart, periodEnd)).orderBy(asc(entries.date), asc(entries.createdAt), asc(entries.id));
    const figures = await tx.select({ month: monthlyFigures.month, rent: monthlyFigures.rent, investments: monthlyFigures.investments,
      income: monthlyFigures.income, splitwise: monthlyFigures.splitwise }).from(monthlyFigures).where(between(monthlyFigures.month, first + '-01', last + '-01'));
    return buildExport(start, end, startDay, stockholmToday(), rows, new Map(figures.map(({ month, ...values }) => [month.slice(0, 7), values])));
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
