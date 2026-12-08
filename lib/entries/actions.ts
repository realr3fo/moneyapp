'use server';

import { and, asc, desc, eq, ilike } from 'drizzle-orm';
import { db } from '@/db';
import { requireOwner } from '@/lib/auth/owner';
import { entries, type EntryKind } from '@/db/schema';
import { amountInSek, normalizeDecimalInput } from '@/lib/money';
import { SUPPORTED_CURRENCIES, validDate, validRate, type Currency } from '@/lib/fx';
import { historicalRate } from '@/lib/fx/cache';

export type EntryInput = { kind?: EntryKind; date: string; amount: string; currency: Currency; description: string; note?: string; id?: string; manualRate?: string | null };

export async function listEntries(date: string) {
  await requireOwner();
  if (!db) return [];
  return db.select().from(entries).where(eq(entries.date, date)).orderBy(desc(entries.createdAt));
}

export async function suggestions(query = '') {
  await requireOwner();
  if (!db) return [];
  const rows = await db.select({ description: entries.description }).from(entries)
    .where(query ? ilike(entries.description, `%${query}%`) : undefined)
    .groupBy(entries.description).orderBy(asc(entries.description)).limit(8);
  return rows.map((row) => row.description);
}

export async function getDisplayRate(date: string, currency: Currency) {
  await requireOwner();
  return historicalRate(date, currency);
}

export async function saveEntry(input: EntryInput) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  if (input.kind !== undefined && input.kind !== 'expense' && input.kind !== 'income') throw new Error('Invalid entry kind');
  const description = input.description.trim();
  const amount = normalizeDecimalInput(input.amount);
  if (!description || !/^\d{1,14}(?:\.\d{1,4})?$/.test(amount) || !/[1-9]/.test(amount)) throw new Error('Enter a description and a positive amount with up to four decimal places');
  if (!validDate(input.date) || !SUPPORTED_CURRENCIES.includes(input.currency)) throw new Error('Invalid date or currency');
  const manual = input.manualRate == null ? input.manualRate : normalizeDecimalInput(input.manualRate);
  if (manual && (input.currency === 'SEK' || !validRate(manual))) throw new Error('Enter a positive exchange rate with up to ten decimal places');

  const [existing] = input.id ? await db.select().from(entries).where(eq(entries.id, input.id)) : [];
  if (input.id && !existing) throw new Error('Entry no longer exists');
  const metadata = { kind: input.kind, description, note: input.note === undefined ? existing?.note ?? null : input.note.trim() || null };
  const sameBasis = existing && existing.date === input.date && existing.currency === input.currency;
  const keepRate = sameBasis && input.manualRate === undefined;

  if (keepRate && equivalentAmount(existing.amount, amount)) {
    const [saved] = await db.update(entries).set({ ...metadata, importBatchId: existing.description === metadata.description && existing.note === metadata.note && (input.kind === undefined || input.kind === existing.kind) ? existing.importBatchId : null, updatedAt: new Date() }).where(eq(entries.id, existing.id)).returning();
    if (!saved) throw new Error('Entry no longer exists');
    return saved;
  }

  const fx = manual ? { rate: manual, rateDate: input.date, status: 'manual' }
    : keepRate ? { rate: existing.fxRate, rateDate: existing.fxRateDate, status: existing.rateStatus }
    : await historicalRate(input.date, input.currency);
  const values = { ...metadata, date: input.date, amount, currency: input.currency,
    amountSek: fx.rate === null ? null : amountInSek(amount, fx.rate),
    fxRate: fx.rate, fxRateDate: fx.rateDate, rateStatus: fx.status };
  if (existing) {
    const [saved] = await db.update(entries).set({ ...values, importBatchId: null, updatedAt: new Date() }).where(eq(entries.id, existing.id)).returning();
    if (!saved) throw new Error('Entry no longer exists');
    return saved;
  }
  return (await db.insert(entries).values(values).returning())[0];
}

function equivalentAmount(left: string, right: string) {
  const normalize = (value: string) => value.replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return normalize(left) === normalize(right);
}

export async function retryPendingRate(id: string) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  const [entry] = await db.select().from(entries).where(eq(entries.id, id));
  if (!entry || entry.rateStatus !== 'pending') return entry ?? null;
  const fx = await historicalRate(entry.date, entry.currency as Currency);
  if (fx.status === 'ready') {
    // Recheck the financial inputs in the UPDATE after awaiting the provider.
    const [updated] = await db.update(entries).set({
      amountSek: amountInSek(entry.amount, fx.rate), fxRate: fx.rate,
      fxRateDate: fx.rateDate, rateStatus: fx.status, updatedAt: new Date(),
    }).where(and(eq(entries.id, id), eq(entries.rateStatus, 'pending'), eq(entries.amount, entry.amount),
      eq(entries.date, entry.date), eq(entries.currency, entry.currency))).returning();
    if (updated) return updated;
  }
  return (await db.select().from(entries).where(eq(entries.id, id)))[0] ?? null;
}

export async function deleteEntry(id: string) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  return db.delete(entries).where(eq(entries.id, id)).returning({ id: entries.id });
}

export async function restoreEntry(entry: typeof entries.$inferSelect) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  return (await db.insert(entries).values({ ...entry, createdAt: new Date(entry.createdAt), updatedAt: new Date() }).onConflictDoNothing().returning())[0];
}
