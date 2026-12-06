import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { fxRates } from '@/db/schema';
import { resolveEntryRate, type Currency } from './index';

export function historicalRate(date: string, currency: Currency) {
  return resolveEntryRate(date, currency, {
    async read(date, currency) {
      if (!db) return null;
      const [row] = await db.select().from(fxRates).where(and(eq(fxRates.date, date), eq(fxRates.currency, currency)));
      return row && { rate: row.rate, rateDate: row.rateDate, status: 'ready' };
    },
    async store(date, currency, result) {
      if (db) await db.insert(fxRates).values({ date, currency, rate: result.rate, rateDate: result.rateDate }).onConflictDoNothing();
    },
  });
}
