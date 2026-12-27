/**
 * Tiered token price: every token costs what its own tier says, so buying one
 * more always raises the total and always lowers the average.
 */
export const TARIFF = [
  { upTo: 1, each: 25000 },
  { upTo: 5, each: 18750 },
  { upTo: 10, each: 15000 },
  { upTo: 25, each: 14000 },
  { upTo: 50, each: 13000 },
  { upTo: 100, each: 12000 },
] as const;
export const MAX_TOKENS = 100;

export function tokenTotal(quantity: number): number {
  const n = Math.min(MAX_TOKENS, Math.max(0, Math.floor(quantity)));
  let below = 0;
  return TARIFF.reduce((sum, tier) => {
    const inTier = Math.max(0, Math.min(n, tier.upTo) - below);
    below = tier.upTo;
    return sum + inTier * tier.each;
  }, 0);
}

/** Whole percent saved against buying the tokens one by one. */
export function tokenSaving(quantity: number): number {
  return quantity > 0 ? Math.round((1 - tokenTotal(quantity) / (quantity * TARIFF[0].each)) * 100) : 0;
}
