'use server';

import { and, asc, between, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { requireOwner } from '@/lib/auth/owner';
import { entries, importFigureChanges, monthlyFigures } from '@/db/schema';
import { normalizeDecimalInput, toCents } from '@/lib/money';
import { defaultMonthFigures, getMonthPeriod, stockholmToday, summarizeMonth, type MonthFigures } from '@/lib/money/month';

export async function readMonth(month: string, startDay = 1, today = stockholmToday()) {
  await requireOwner();
  const { start, end } = getMonthPeriod(month, startDay);
  if (!db) throw new Error('DATABASE_URL is not configured');
  const [rows, [figures]] = await Promise.all([
    db.select({ kind: entries.kind, date: entries.date, amountSek: entries.amountSek, rateStatus: entries.rateStatus }).from(entries)
      .where(between(entries.date, start, end)).orderBy(asc(entries.date)),
    db.select({ rent: monthlyFigures.rent, income: monthlyFigures.income, investments: monthlyFigures.investments, splitwise: monthlyFigures.splitwise })
      .from(monthlyFigures).where(eq(monthlyFigures.month, month + '-01')),
  ]);
  return summarizeMonth(month, startDay, today, rows, figures ?? defaultMonthFigures);
}

export async function saveMonthFigures(month: string, values: MonthFigures) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  const { start } = getMonthPeriod(month);
  const numbers = { rent: values.rent, income: values.income, investments: values.investments, splitwise: values.splitwise };
  for (const field of Object.keys(numbers) as (keyof MonthFigures)[]) {
    const value = numbers[field];
    const pattern = field === 'splitwise' ? /^-?\d{1,16}(?:\.\d{1,2})?$/ : /^\d{1,16}(?:\.\d{1,2})?$/;
    const normalized = typeof value === 'string' ? normalizeDecimalInput(value) : '';
    if (!pattern.test(normalized)) throw new Error('Enter ' + field + ' in SEK with up to two decimals');
    numbers[field] = normalized;
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`lock table monthly_figures in share row exclusive mode`);
    const [current] = await tx.select().from(monthlyFigures).where(eq(monthlyFigures.month, start));
    if (!current) {
      await tx.insert(monthlyFigures).values({ month: start, ...numbers });
      return;
    }
    const changed = (Object.keys(numbers) as (keyof MonthFigures)[]).filter((field) => toCents(current[field]) !== toCents(numbers[field]));
    if (!changed.length) return;
    await tx.delete(importFigureChanges).where(and(eq(importFigureChanges.month, start), inArray(importFigureChanges.field, changed)));
    await tx.update(monthlyFigures).set({ ...numbers, importCreated: false, updatedAt: new Date() }).where(eq(monthlyFigures.month, start));
  });
}
