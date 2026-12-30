import { describe, expect, it } from 'vitest';
import { afterEdit, identityCheck, missingIdentity } from '@/lib/exam-identity';

const full = { displayName: 'Naufal', phoneNumber: '08', gender: 'L', birthPlace: 'Garut', birthDate: '2005-02-03', identityType: 'NIM', identityNumber: '1', institution: 'Kampus', address: 'Jalan' };

describe('participant identity', () => {
  it('names what is missing', () => {
    expect(missingIdentity({ ...full, address: ' ', gender: undefined })).toEqual(['jenis kelamin', 'alamat']);
  });
  it('waits for a check once everything is filled in', () => {
    expect(identityCheck({ ...full, verificationStatus: 'unverified' })).toBe('pending');
    expect(identityCheck({ ...full, address: '', verificationStatus: 'pending' })).toBe('unverified');
    expect(identityCheck({ ...full, verificationStatus: 'verified' })).toBe('verified');
  });
  it('asks for a new check when a vouched detail changes', () => {
    const before = { ...full, verificationStatus: 'verified' };
    expect(afterEdit(before, { displayName: 'Orang Lain' })).toBe('pending');
    expect(afterEdit(before, { displayName: 'Naufal', address: 'Jalan baru', photoURL: '/x' })).toBe('verified');
    expect(afterEdit({ ...full, verificationStatus: 'rejected' }, { identityNumber: '2' })).toBe('pending');
    expect(afterEdit({ ...full, verificationStatus: 'rejected' }, { address: 'Baru' })).toBe('rejected');
  });
});
