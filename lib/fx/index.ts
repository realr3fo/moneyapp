export const SUPPORTED_CURRENCIES = ['SEK', 'PLN', 'IDR', 'USD', 'EUR', 'SAR'] as const;
export type Currency = typeof SUPPORTED_CURRENCIES[number];
export type ReadyRate = { rate: string; rateDate: string; status: 'ready' };
export type EntryRate = ReadyRate | { rate: null; rateDate: null; status: 'pending' };

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const utc = new Date(value + 'T00:00:00Z');
  return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === value;
}

export function validRate(value: string): boolean {
  return /^\d{1,8}(?:\.\d{1,10})?$/.test(value) && /[1-9]/.test(value);
}

type RateCache = {
  read(date: string, currency: Currency): Promise<ReadyRate | null>;
  store(date: string, currency: Currency, result: ReadyRate): Promise<void>;
};

export async function resolveEntryRate(date: string, currency: Currency, cache: RateCache, request = fetch): Promise<EntryRate> {
  if (!validDate(date) || !SUPPORTED_CURRENCIES.includes(currency)) throw new Error('Invalid date or currency');
  if (currency === 'SEK') return { rate: '1', rateDate: date, status: 'ready' };
  const existing = await cache.read(date, currency).catch(() => null);
  if (existing && validRate(existing.rate) && validDate(existing.rateDate) && existing.rateDate <= date) return existing;
  try {
    const options = { cache: 'no-store' as const, signal: AbortSignal.timeout(4500) };
    let value: unknown, rateDate: string;
    if (currency === 'SAR') {
      // Frankfurter v1 has no SAR series. Its v2 feed returns individual dated quotes.
      const start = new Date(date + 'T00:00:00Z');
      start.setUTCDate(start.getUTCDate() - 7);
      const from = start.toISOString().slice(0, 10);
      const response = await request(`https://api.frankfurter.dev/v2/rates?from=${from}&to=${date}&base=SAR&quotes=SEK`, options);
      if (!response.ok) throw new Error('Rate unavailable');
      const quotes = await response.json();
      if (!Array.isArray(quotes)) throw new Error('Invalid provider response');
      const latest = quotes.filter((q) => q?.base === 'SAR' && q.quote === 'SEK' && validDate(q.date) && q.date >= from && q.date <= date)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (!latest) throw new Error('Rate unavailable');
      rateDate = latest.date;
      value = latest.rate;
    } else {
      const response = await request(`https://api.frankfurter.dev/v1/${date}?base=${currency}&symbols=SEK`, options);
      if (!response.ok) throw new Error('Rate unavailable');
      const data = await response.json();
      if (data.base !== currency || !validDate(data.date) || data.date > date) throw new Error('Invalid provider response');
      rateDate = data.date;
      value = data.rates?.SEK;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error('Invalid provider response');
    const rate = value.toFixed(10);
    if (!validRate(rate)) throw new Error('Rate outside supported precision');
    const result = { rate, rateDate, status: 'ready' as const };
    await cache.store(date, currency, result).catch(() => {});
    return result;
  } catch {
    return { rate: null, rateDate: null, status: 'pending' };
  }
}
