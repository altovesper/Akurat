import { describe, expect, it } from 'vitest';
import { TOKEN_PACKAGES } from '@/lib/payment-config';
import { MAX_TOKENS, tokenSaving, tokenTotal } from '@/lib/token-tariff';

describe('token tariff', () => {
  it('keeps the price of the packages on sale', () => {
    TOKEN_PACKAGES.forEach((p) => expect(tokenTotal(p.quantity)).toBe(p.price));
  });

  it('raises the total and never raises the average with every extra token', () => {
    for (let n = 2; n <= MAX_TOKENS; n++) {
      expect(tokenTotal(n)).toBeGreaterThan(tokenTotal(n - 1));
      expect(tokenTotal(n) / n).toBeLessThan(tokenTotal(n - 1) / (n - 1));
    }
  });

  it('matches the published table', () => {
    expect([3, 7, 25, 50, 100].map(tokenTotal)).toEqual([62500, 130000, 385000, 710000, 1310000]);
    expect([1, 5, 10, 25, 100].map(tokenSaving)).toEqual([0, 20, 30, 38, 48]);
  });
});
