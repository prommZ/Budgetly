/**
 * Exact integer-paise (or minor-unit) monetary arithmetic utilities.
 * Prevents IEEE-754 floating-point drift across financial totals, splits, and budgets.
 */

export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Math.round(minor) / 100;
}

export function sumAmounts(amounts: number[]): number {
  let totalMinor = 0;
  for (const amt of amounts) {
    totalMinor += toMinorUnits(Number(amt) || 0);
  }
  return fromMinorUnits(totalMinor);
}

export function addAmounts(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) + toMinorUnits(b));
}

export function subtractAmounts(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

export function roundAmount(amount: number): number {
  return fromMinorUnits(toMinorUnits(amount));
}

/**
 * Splits a total amount equally across `count` participants in exact minor units,
 * distributing any remainder paise deterministically to the first participants
 * so the parts always sum strictly to `total`.
 */
export function splitEquallyExact(total: number, count: number): number[] {
  if (count <= 0) return [];
  const totalMinor = toMinorUnits(total);
  const base = Math.floor(totalMinor / count);
  const remainder = totalMinor - base * count;
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    result.push(fromMinorUnits(base + (i < remainder ? 1 : 0)));
  }
  return result;
}

/**
 * Splits a total amount by arbitrary numeric weights/shares in exact minor units.
 */
export function splitBySharesExact(total: number, shares: number[]): number[] {
  if (shares.length === 0) return [];
  const cleanShares = shares.map((s) => (Number.isFinite(s) && s > 0 ? s : 0));
  const totalShares = cleanShares.reduce((sum, s) => sum + s, 0);
  if (totalShares <= 0) return splitEquallyExact(total, shares.length);

  const totalMinor = toMinorUnits(total);
  const raw = cleanShares.map((s) => (totalMinor * s) / totalShares);
  const floors = raw.map((r) => Math.floor(r));
  let remainder = totalMinor - floors.reduce((s, v) => s + v, 0);

  // Largest remainder method for deterministic exact sum
  const order = raw
    .map((r, idx) => ({ idx, frac: r - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < order.length && remainder > 0; i++) {
    floors[order[i].idx] += 1;
    remainder -= 1;
  }

  return floors.map(fromMinorUnits);
}

/**
 * Splits a total amount by percentages (must sum to 100 within tolerance).
 */
export function splitByPercentagesExact(total: number, percentages: number[]): number[] {
  return splitBySharesExact(total, percentages);
}
