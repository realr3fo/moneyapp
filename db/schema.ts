import { pgEnum, pgTable, uuid, date, decimal, varchar, text, timestamp, integer, boolean, serial, uniqueIndex, index } from 'drizzle-orm/pg-core';

export const entryKind = pgEnum('entry_kind', ['expense', 'income']);
export type EntryKind = (typeof entryKind.enumValues)[number];

export const entries = pgTable('entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  date: date('date').notNull(),
  kind: entryKind('kind').notNull().default('expense'),
  amount: decimal('amount', { precision: 18, scale: 4 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull().default('SEK'),
  description: text('description').notNull(),
  amountSek: decimal('amount_sek', { precision: 18, scale: 4 }),
  fxRate: decimal('fx_rate', { precision: 18, scale: 10 }),
  fxRateDate: date('fx_rate_date'),
  rateStatus: varchar('rate_status', { length: 12 }).notNull().default('ready'),
  note: text('note'),
  importBatchId: uuid('import_batch_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ dateIdx: index('entries_date_idx').on(table.date) }));

export const fxRates = pgTable('fx_rates', {
  id: uuid('id').defaultRandom().primaryKey(),
  date: date('date').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  rate: decimal('rate', { precision: 18, scale: 10 }).notNull(),
  rateDate: date('rate_date').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ key: uniqueIndex('fx_rates_date_currency_key').on(table.date, table.currency) }));

export const monthlyFigures = pgTable('monthly_figures', {
  id: uuid('id').defaultRandom().primaryKey(),
  month: date('month').notNull(),
  importCreated: boolean('import_created').notNull().default(false),
  rent: decimal('rent', { precision: 18, scale: 2 }).notNull().default('8750'),
  investments: decimal('investments', { precision: 18, scale: 2 }).notNull().default('0'),
  income: decimal('income', { precision: 18, scale: 2 }).notNull().default('0'),
  splitwise: decimal('splitwise', { precision: 18, scale: 2 }).notNull().default('0'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({ monthKey: uniqueIndex('monthly_figures_month_key').on(table.month) }));

export const importBatches = pgTable('import_batches', {
  id: uuid('id').defaultRandom().primaryKey(),
  filename: text('filename').notNull(),
  fingerprint: text('fingerprint'),
  importedAt: timestamp('imported_at', { withTimezone: true }).defaultNow().notNull(),
  entryCount: integer('entry_count').notNull().default(0),
}, (table) => ({ fingerprintKey: uniqueIndex('import_batches_fingerprint_key').on(table.fingerprint) }));

export const importFigureChanges = pgTable('import_figure_changes', {
  id: serial('id').primaryKey(),
  batchId: uuid('batch_id').notNull().references(() => importBatches.id, { onDelete: 'cascade' }),
  month: date('month').notNull(),
  field: text('field').$type<'rent' | 'investments' | 'income' | 'splitwise'>().notNull(),
  previousValue: decimal('previous_value', { precision: 18, scale: 2 }).notNull(),
});

export type Entry = typeof entries.$inferSelect;
export type NewEntry = typeof entries.$inferInsert;
