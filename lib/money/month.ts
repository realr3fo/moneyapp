import type { EntryKind } from '../../db/schema.ts';
import { amountFromSek, fromCents, toCents } from './index.ts';

export type MonthFigures = { rent: string; investments: string; income: string; splitwise: string };
export const defaultMonthFigures: MonthFigures = { rent: '8750.00', investments: '0.00', income: '0.00', splitwise: '0.00' };
export type MonthEntry = { kind?: EntryKind; date: string; amountSek: string | null; rateStatus: string };

export function stockholmToday(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function monthStart(month: string) {
  if (!/^\d{4}-(0[1-9]|1[012])$/.test(month) || month.startsWith('0000')) throw new Error('Invalid month');
  return new Date(month + '-01T00:00:00Z');
}

function dateKey(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function shiftMonth(month: string, by: number) {
  const first = monthStart(month);
  first.setUTCMonth(first.getUTCMonth() + by);
  return dateKey(first).slice(0, 7);
}

function clampedStart(month: string, startDay: number) {
  const first = monthStart(month);
  first.setUTCMonth(first.getUTCMonth() + 1, 0);
  first.setUTCDate(Math.min(startDay, first.getUTCDate()));
  return first;
}

export function getMonthPeriod(month: string, startDay = 1) {
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > 31) throw new Error('Start day must be between 1 and 31');
  const start = clampedStart(month, startDay);
  const end = clampedStart(shiftMonth(month, 1), startDay);
  end.setUTCDate(end.getUTCDate() - 1);
  return { start: dateKey(start), end: dateKey(end) };
}

export function monthForDate(date: string, startDay = 1) {
  const month = date.slice(0, 7);
  return date < getMonthPeriod(month, startDay).start ? shiftMonth(month, -1) : month;
}

function scaledAverage(cents: bigint, days: number, weight = 1) {
  return days ? amountFromSek(fromCents(cents * BigInt(weight)), days) : '0.00';
}

export function summarizeMonth(month: string, startDay: number, today: string, entries: readonly MonthEntry[], figures: MonthFigures = defaultMonthFigures) {
  const { start, end } = getMonthPeriod(month, startDay);
  const daily = new Map<string, { cents: bigint; income: bigint; pendingCount: number }>();
  let spending = 0n;
  let incomeEntries = 0n;
  let pendingCount = 0;
  let throughToday = 0n;
  for (const entry of entries) {
    if (entry.date < start || entry.date > end) continue;
    const day = daily.get(entry.date) ?? { cents: 0n, income: 0n, pendingCount: 0 };
    if (entry.rateStatus === 'pending' || entry.amountSek === null) {
      day.pendingCount++;
      pendingCount++;
    } else {
      const cents = toCents(entry.amountSek);
      if (entry.kind === 'income') {
        day.income += cents;
        incomeEntries += cents;
      } else {
        day.cents += cents;
        spending += cents;
        if (entry.date <= today) throughToday += cents;
      }
    }
    daily.set(entry.date, day);
  }

  const dates: string[] = [];
  const cursor = new Date(start + 'T00:00:00Z');
  while (dateKey(cursor) <= end) {
    dates.push(dateKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const elapsedDays = dates.filter((value) => value <= today).length;
  let running = 0n;
  const days = dates.map((date, index) => {
    const day = daily.get(date);
    running += day?.cents ?? 0n;
    return {
      date, income: fromCents(day?.income ?? 0n), total: fromCents(day?.cents ?? 0n), running: fromCents(running), pendingCount: day?.pendingCount ?? 0,
      projected: elapsedDays > 0 && today <= date ? scaledAverage(throughToday, elapsedDays, index + 1) : null,
    };
  });

  const daysRemaining = dates.filter((date) => date >= today).length;
  const totalIncome = toCents(figures.income) + incomeEntries;
  const remaining = totalIncome - spending - toCents(figures.investments) - toCents(figures.rent) + toCents(figures.splitwise);
  const dailyAllowance = daysRemaining && remaining > 0n ? remaining / BigInt(daysRemaining) : 0n;
  const safePerDay = dailyAllowance > 40000n ? 40000n : dailyAllowance;
  return {
    month, start, end, totalDays: dates.length, elapsedDays, figures, days, pendingCount,
    spending: fromCents(spending), perDay: scaledAverage(spending, elapsedDays),
    projection: scaledAverage(throughToday, elapsedDays, dates.length),
    incomeEntries: fromCents(incomeEntries), totalIncome: fromCents(totalIncome),
    remaining: fromCents(remaining), daysRemaining, safePerDay: fromCents(safePerDay),
    projectedEndBalance: fromCents(remaining - safePerDay * BigInt(daysRemaining)),
  };
}

export type MonthSummary = ReturnType<typeof summarizeMonth>;
