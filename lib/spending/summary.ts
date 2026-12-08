import 'server-only';

import { and, desc, eq, isNotNull, ne, sql, sum } from 'drizzle-orm';
import { db } from '@/db';
import { entries } from '@/db/schema';

export async function readPublicSpending() {
  if (!db) return [];

  const month = sql<string>`to_char(${entries.date}, 'YYYY-MM')`;
  // Round each settled entry to cents, matching the private monthly totals.
  const settledAmount = sql`round(${entries.amountSek}, 2)`;
  return db.select({ month, total: sum(settledAmount) }).from(entries)
    .where(and(eq(entries.kind, 'expense'), ne(entries.rateStatus, 'pending'), isNotNull(entries.amountSek)))
    .groupBy(month)
    .orderBy(desc(month));
}
