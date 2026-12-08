type Decimal = string | number;

export function normalizeDecimalInput(value: string): string {
  return value.trim().replace(',', '.').replace(/^(-?)\.(?=\d)/, (_, sign: string) => sign + '0.');
}

function fraction(value: Decimal) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!match) throw new Error('Invalid decimal');
  const digits = match[3] ?? '';
  return { units: BigInt(match[1] + match[2] + digits), scale: 10n ** BigInt(digits.length) };
}

function rounded(numerator: bigint, denominator: bigint) {
  if (denominator <= 0n) throw new Error('Invalid divisor');
  const absolute = numerator < 0n ? -numerator : numerator;
  const result = (2n * absolute + denominator) / (2n * denominator);
  return numerator < 0n ? -result : result;
}

export function toCents(value: Decimal): bigint {
  const { units, scale } = fraction(value);
  return rounded(units * 100n, scale);
}

export function fromCents(cents: bigint): string {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return (cents < 0n ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2);
}

export function sumAmounts(values: readonly Decimal[]): string {
  return fromCents(values.reduce<bigint>((sum, value) => sum + toCents(value), 0n));
}

export function amountInSek(amount: Decimal, rate: Decimal): string {
  const a = fraction(amount);
  const r = fraction(rate);
  if (r.units <= 0n) throw new Error('Rate must be positive');
  return fromCents(rounded(a.units * r.units * 100n, a.scale * r.scale));
}

export function amountFromSek(amount: Decimal, rate: Decimal): string {
  const a = fraction(amount);
  const r = fraction(rate);
  return fromCents(rounded(a.units * r.scale * 100n, a.scale * r.units));
}

export function formatAmount(value: Decimal): string {
  const [whole, cents] = fromCents(toCents(value)).split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + cents;
}

export function formatSek(value: Decimal): string {
  return formatAmount(value) + ' kr';
}
