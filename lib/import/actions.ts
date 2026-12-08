'use server';

import { createHash } from 'node:crypto';
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { requireOwner } from '@/lib/auth/owner';
import { entries, importBatches, importFigureChanges, monthlyFigures } from '@/db/schema';
import type { MonthFigures } from '@/lib/money/month';
import { previewImport } from './index';

export async function listImports() {
  await requireOwner();
  if (!db) return [];
  return db.select({ id: importBatches.id, filename: importBatches.filename, entryCount: importBatches.entryCount, importedAt: importBatches.importedAt })
    .from(importBatches).orderBy(desc(importBatches.importedAt));
}

export async function confirmImport(filename: string, matrix: string[][], years: Record<string, number>) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  if (typeof filename !== 'string' || !filename.trim() || filename.length > 255) throw new Error('Invalid filename');
  const preview = previewImport(matrix, years);
  if (preview.errors.length) throw new Error(preview.errors[0]);
  const figures = preview.months.flatMap((m) => Object.entries(m.figures).map(([field, value]) => ({
    month: m.month + '-01', field: field as keyof MonthFigures, value,
  }))).sort((a, b) => a.month.localeCompare(b.month) || a.field.localeCompare(b.field));
  const fingerprint = createHash('sha256').update(JSON.stringify([preview.entries, figures])).digest('hex');
  return db.transaction(async (tx) => {
    // All imports and manual figure edits acquire this lock before touching the per-field undo history.
    await tx.execute(sql`lock table monthly_figures in share row exclusive mode`);
    const [existing] = await tx.select().from(importBatches).where(eq(importBatches.fingerprint, fingerprint));
    if (existing) return { id: existing.id, entryCount: existing.entryCount, duplicate: true };
    const [batch] = await tx.insert(importBatches).values({ filename, fingerprint, entryCount: preview.entryCount }).returning();
    for (let offset = 0; offset < preview.entryCount; offset += 500) {
      const rows = preview.entries.slice(offset, offset + 500).map((entry) => ({
        ...('currency' in entry ? entry : {
          ...entry, currency: 'SEK', amountSek: entry.amount, fxRate: '1',
          rateStatus: 'ready', description: 'Imported daily total',
        }),
        fxRateDate: entry.date, importBatchId: batch.id,
      }));
      await tx.insert(entries).values(rows);
    }
    for (const month of preview.months) {
      const fields = Object.keys(month.figures) as (keyof MonthFigures)[];
      if (!fields.length) continue;
      const date = month.month + '-01';
      await tx.insert(monthlyFigures).values({ month: date, importCreated: true }).onConflictDoNothing();
      const [old] = await tx.select().from(monthlyFigures).where(eq(monthlyFigures.month, date));
      await tx.insert(importFigureChanges).values(fields.map((field) => ({
        batchId: batch.id, month: date, field, previousValue: old[field],
      })));
      await tx.update(monthlyFigures).set({ ...month.figures, updatedAt: new Date() }).where(eq(monthlyFigures.month, date));
    }
    return { id: batch.id, entryCount: batch.entryCount, duplicate: false };
  });
}

export async function undoImport(id: string) {
  await requireOwner();
  if (!db) throw new Error('DATABASE_URL is not configured');
  await db.transaction(async (tx) => {
    await tx.execute(sql`lock table monthly_figures in share row exclusive mode`);
    const changes = await tx.select().from(importFigureChanges).where(eq(importFigureChanges.batchId, id));
    for (const change of changes) {
      const [later] = await tx.select().from(importFigureChanges).where(and(eq(importFigureChanges.month, change.month),
        eq(importFigureChanges.field, change.field), gt(importFigureChanges.id, change.id))).orderBy(asc(importFigureChanges.id)).limit(1);
      if (later) {
        // Undoing an older batch splices it out of the newer batch's restoration history.
        await tx.update(importFigureChanges).set({ previousValue: change.previousValue }).where(eq(importFigureChanges.id, later.id));
      } else {
        await tx.update(monthlyFigures).set({ [change.field]: change.previousValue, updatedAt: new Date() }).where(eq(monthlyFigures.month, change.month));
      }
    }
    await tx.delete(entries).where(eq(entries.importBatchId, id));
    await tx.delete(importBatches).where(eq(importBatches.id, id));
    for (const month of new Set(changes.map((change) => change.month))) {
      const [remaining] = await tx.select({ id: importFigureChanges.id }).from(importFigureChanges).where(eq(importFigureChanges.month, month)).limit(1);
      if (!remaining) await tx.delete(monthlyFigures).where(and(eq(monthlyFigures.month, month), eq(monthlyFigures.importCreated, true)));
    }
  });
}
