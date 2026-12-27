import { describe, expect, it } from 'vitest';
import {
  buildAdminMailto,
  effectiveStatus,
  findPackage,
  generateOrderCode,
  isOpen,
  randomUniqueCode,
  totalWithCode,
  validateReview,
  UNIQUE_CODE_MAX,
  UNIQUE_CODE_MIN,
} from '@/lib/token-orders';
import { ADMIN_EMAIL, MAX_OPEN_ORDERS, ORDER_TTL_MS, TOKEN_PACKAGES } from '@/lib/payment-config';

describe('findPackage', () => {
  it('returns the server-side package for a known id', () => {
    expect(findPackage('tk-5')).toMatchObject({ quantity: 5, price: 100000 });
  });

  it('rejects unknown or non-string ids', () => {
    expect(findPackage('tk-999')).toBeNull();
    expect(findPackage(5)).toBeNull();
    expect(findPackage(undefined)).toBeNull();
    expect(findPackage({ id: 'tk-1' })).toBeNull();
  });

  it('keeps package ids unique and prices positive', () => {
    const ids = TOKEN_PACKAGES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of TOKEN_PACKAGES) {
      expect(p.price).toBeGreaterThan(0);
      expect(Number.isInteger(p.quantity)).toBe(true);
    }
  });
});

describe('generateOrderCode', () => {
  it('builds AKR-YYMMDD-XXXX from the date and random bytes', () => {
    const code = generateOrderCode(new Date(2026, 11, 20), () => 0);
    expect(code).toBe('AKR-261220-AAAA');
  });

  it('only uses unambiguous characters', () => {
    let n = 0;
    const code = generateOrderCode(new Date(2026, 0, 5), () => n++ * 37);
    expect(code).toMatch(/^AKR-260105-[A-HJ-NP-Z2-9]{4}$/);
  });
});

describe('unique code', () => {
  it('stays inside the allowed range', () => {
    expect(randomUniqueCode(() => 0)).toBe(UNIQUE_CODE_MIN);
    expect(randomUniqueCode((max) => max - 1)).toBe(UNIQUE_CODE_MAX);
  });

  it('is added on top of the price', () => {
    expect(totalWithCode(25000, 37)).toBe(25037);
  });
});

describe('effectiveStatus', () => {
  const now = 1_000_000;

  it('keeps final states as they are', () => {
    for (const status of ['paid', 'rejected', 'cancelled'] as const) {
      expect(effectiveStatus({ status, expiresAtMs: now - 1 }, now)).toBe(status);
    }
  });

  it('turns an old pending order into expired', () => {
    expect(effectiveStatus({ status: 'pending', expiresAtMs: now - 1 }, now)).toBe('expired');
    expect(effectiveStatus({ status: 'pending', expiresAtMs: now }, now)).toBe('expired');
    expect(effectiveStatus({ status: 'pending', expiresAtMs: now + 1 }, now)).toBe('pending');
  });

  it('treats a missing expiry as still open', () => {
    expect(isOpen({ status: 'pending', expiresAtMs: null }, now)).toBe(true);
  });
});

describe('validateReview', () => {
  it('confirms a pending order without a note', () => {
    expect(validateReview('confirm', undefined, 'pending')).toEqual({ ok: true, action: 'confirm', note: '' });
  });

  it('lets an admin confirm a late payment on an expired order', () => {
    expect(validateReview('confirm', 'masuk terlambat', 'expired')).toMatchObject({ ok: true });
  });

  it('requires a reason to reject', () => {
    expect(validateReview('reject', '', 'pending')).toMatchObject({ ok: false });
    expect(validateReview('reject', 'abc', 'pending')).toMatchObject({ ok: false });
    expect(validateReview('reject', 'Dana belum masuk', 'pending')).toMatchObject({ ok: true, action: 'reject' });
  });

  it('never acts twice on a finished order', () => {
    for (const status of ['paid', 'rejected', 'cancelled'] as const) {
      expect(validateReview('confirm', '', status)).toMatchObject({ ok: false });
      expect(validateReview('reject', 'Alasan valid', status)).toMatchObject({ ok: false });
    }
  });

  it('rejects unknown actions and oversized notes', () => {
    expect(validateReview('refund', '', 'pending')).toMatchObject({ ok: false });
    expect(validateReview(undefined, '', 'pending')).toMatchObject({ ok: false });
    expect(validateReview('confirm', 'x'.repeat(201), 'pending')).toMatchObject({ ok: false });
  });
});

describe('buildAdminMailto', () => {
  const link = buildAdminMailto({ orderCode: 'AKR-261220-K7QD', userName: 'Ani & Budi', quantity: 5, totalAmount: 100037 });

  it('addresses the admin email, not WhatsApp', () => {
    expect(link.startsWith(`mailto:${ADMIN_EMAIL}?subject=`)).toBe(true);
    expect(ADMIN_EMAIL).toBe('hello.akurat@gmail.com');
    expect(link).not.toContain('wa.me');
  });

  it('carries the order code and amount, URL-encoded', () => {
    const params = new URLSearchParams(link.split('?')[1]);
    expect(params.get('subject')).toContain('AKR-261220-K7QD');
    const body = params.get('body') ?? '';
    expect(body).toContain('Ani & Budi');
    expect(body).toContain('5 token');
    expect(link).not.toContain(' ');
  });
});

describe('limits', () => {
  it('expires orders after a day and caps open orders', () => {
    expect(ORDER_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(MAX_OPEN_ORDERS).toBeGreaterThan(0);
  });
});

describe('invoice helpers', () => {
  it('derives the invoice number from the order code', async () => {
    const { invoiceNumber } = await import('@/lib/token-orders');
    expect(invoiceNumber('AKR-261220-K7QD')).toBe('INV-261220-K7QD');
  });

  it('writes amounts in Indonesian words', async () => {
    const { terbilang } = await import('@/lib/token-orders');
    expect(terbilang(100037)).toBe('Seratus ribu tiga puluh tujuh rupiah');
    expect(terbilang(25011)).toBe('Dua puluh lima ribu sebelas rupiah');
    expect(terbilang(175000)).toBe('Seratus tujuh puluh lima ribu rupiah');
    expect(terbilang(1000)).toBe('Seribu rupiah');
    expect(terbilang(2000000)).toBe('Dua juta rupiah');
    expect(terbilang(0)).toBe('Nol rupiah');
  });
});
