import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEntryRate, type ReadyRate } from './index.ts';
import { amountInSek, amountFromSek, sumAmounts, formatSek } from '../money/index.ts';

function memoryCache() {
  const values = new Map<string, ReadyRate>();
  return {
    read: async (date: string, currency: string) => values.get(date + currency) ?? null,
    store: async (date: string, currency: string, value: ReadyRate) => { values.set(date + currency, value); },
  };
}

test('rounds exact products and inverse conversions to cents, away from zero at a tie', () => {
  assert.equal(amountInSek('1.005', '1'), '1.01');
  assert.equal(amountInSek('-1.005', '1'), '-1.01');
  assert.equal(amountInSek('99999999999999.9949', '1'), '99999999999999.99');
  assert.equal(amountInSek('2000000', '0.00058482'), '1169.64');
  assert.equal(amountFromSek('1169.64', '0.00058482'), '2000000.00');
  assert.equal(sumAmounts(['0.10', '0.20', '-0.01']), '0.29');
  assert.equal(formatSek('1234.5'), '1 234,50 kr');
});

test('SEK uses identity. Repeated weekend requests retain Friday effective date and use cache', async () => {
  let calls = 0;
  const cache = memoryCache();
  const request = async (input: RequestInfo | URL) => {
    calls++;
    const url = new URL(String(input));
    const base = url.searchParams.get('base');
    return Response.json({ date: '2025-01-03', base, rates: { SEK: base === 'IDR' ? 0.0006 : 10 } });
  };
  const lookup = (day: string, currency: 'IDR' | 'USD' | 'SEK') => resolveEntryRate(day, currency, cache, request);
  assert.equal((await lookup('2025-01-05', 'SEK')).rate, '1');
  const weekend = await lookup('2025-01-05', 'IDR');
  assert.equal(weekend.rateDate, '2025-01-03');
  assert.deepEqual(await lookup('2025-01-05', 'IDR'), weekend);
  await lookup('2025-01-04', 'IDR');
  await lookup('2025-01-05', 'USD');
  assert.equal(calls, 3);
});

test('invalid or unavailable quotes stay pending and can recover on retry', async () => {
  const cache = memoryCache();
  const good = { base: 'USD', date: '2025-01-03', rates: { SEK: 10 } };
  const responses = [
    new Response(null, { status: 500 }), Response.json({}), Response.json({ ...good, date: '2025-01-06' }),
    Response.json({ ...good, base: 'EUR' }), Response.json({ ...good, rates: { SEK: -1 } }),
    Response.json({ ...good, rates: { SEK: '10' } }), Response.json({ ...good, rates: { SEK: 0 } }),
  ];
  for (const response of responses) {
    assert.deepEqual(await resolveEntryRate('2025-01-05', 'USD', cache, async () => response),
      { rate: null, rateDate: null, status: 'pending' });
  }
  assert.equal((await resolveEntryRate('2025-01-05', 'USD', cache, async () => Response.json(good))).status, 'ready');
});

test('a valid provider rate is usable when the cache is offline', async () => {
  const offline = async () => { throw new Error('offline'); };
  const quote = await resolveEntryRate('2025-01-05', 'PLN', { read: offline, store: offline },
    async () => Response.json({ date: '2025-01-03', base: 'PLN', rates: { SEK: 2.7 } }));
  assert.equal(quote.rate, '2.7000000000');
});
