import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({ adminDb: {} }));

import { validateSwitch } from '@/lib/payment-settings';

describe('validateSwitch', () => {
  it('accepts closing and opening with a reason', () => {
    expect(validateSwitch(false, 'Tutup sementara', true)).toEqual({ ok: true, enabled: false, reason: 'Tutup sementara' });
    expect(validateSwitch(true, 'Buka kembali', false)).toMatchObject({ ok: true, enabled: true });
  });

  it('rejects a change to the state it already has', () => {
    expect(validateSwitch(true, 'Alasan valid', true)).toMatchObject({ ok: false });
    expect(validateSwitch(false, 'Alasan valid', false)).toMatchObject({ ok: false });
  });

  it('requires a boolean and a 5-200 character reason', () => {
    expect(validateSwitch('true', 'Alasan valid', false)).toMatchObject({ ok: false });
    expect(validateSwitch(true, 'abc', false)).toMatchObject({ ok: false });
    expect(validateSwitch(true, 'x'.repeat(201), false)).toMatchObject({ ok: false });
    expect(validateSwitch(true, undefined, false)).toMatchObject({ ok: false });
  });
});
