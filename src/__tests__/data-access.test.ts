import { describe, expect, it } from 'vitest';
import { canAccess, stripProtectedFields, COLLECTION_ACCESS } from '@/lib/data-access';

const student = { uid: 'stu1', role: 'student' };
const noRole = { uid: 'stu2' };
const teacher = { uid: 'tch1', role: 'teacher' };
const admin = { uid: 'adm1', role: 'admin' };

describe('canAccess', () => {
  it.each(['exam_schedules', 'classes', 'assignments', 'msat_sessions', 'msat_waiting_room'])(
    'denies students reading %s',
    (collection) => {
      expect(canAccess(collection, 'read', student)).toBe('deny');
      expect(canAccess(collection, 'read', noRole)).toBe('deny');
    },
  );

  it.each(['classes', 'assignments', 'materials', 'questions', 'messages', 'class_messages', 'exam_schedules', 'exam_sessions', 'notifications'])(
    'keeps %s behind the classroom API, except for admins',
    (collection) => {
      expect(canAccess(collection, 'read', teacher)).toBe('deny');
      expect(canAccess(collection, 'write', teacher)).toBe('deny');
      expect(canAccess(collection, 'write', student)).toBe('deny');
      expect(canAccess(collection, 'read', admin)).toBe('all');
    },
  );

  it('keeps MSAT sessions admin-only for reads and writes', () => {
    expect(canAccess('msat_sessions', 'read', teacher)).toBe('deny');
    expect(canAccess('msat_sessions', 'write', student)).toBe('deny');
    expect(canAccess('msat_sessions', 'read', admin)).toBe('all');
  });

  it.each(['msat_question', 'msat_access_code'])('never shows %s to teachers', (collection) => {
    expect(canAccess(collection, 'read', teacher)).toBe('deny');
    expect(canAccess(collection, 'write', teacher)).toBe('deny');
  });

  it('does not let students write exam sessions', () => {
    expect(canAccess('exam_sessions', 'write', student)).toBe('deny');
  });

  it('denies unknown collections to non-admins', () => {
    expect(canAccess('app_config', 'read', student)).toBe('deny');
    expect(canAccess('app_config', 'read', admin)).toBe('all');
  });
});

describe('payment collections', () => {
  it.each(['exam_tokens', 'token_orders', 'exam_token_ledger'])('lets participants read but never write %s', (collection) => {
    expect(canAccess(collection, 'read', student)).toBe('owner');
    expect(canAccess(collection, 'write', student)).toBe('deny');
    expect(canAccess(collection, 'write', teacher)).toBe('deny');
    expect(canAccess(collection, 'write', noRole)).toBe('deny');
    expect(canAccess(collection, 'write', admin)).toBe('all');
  });

  it.each(['app_config', 'rate_limits'])('keeps %s admin-only', (collection) => {
    expect(canAccess(collection, 'read', student)).toBe('deny');
    expect(canAccess(collection, 'write', student)).toBe('deny');
    expect(canAccess(collection, 'write', admin)).toBe('all');
  });

  it('stops participants from editing balance, verification or status on their own profile', () => {
    const rules = COLLECTION_ACCESS.exam_users;
    const out = stripProtectedFields(rules, {
      displayName: 'A',
      tokenBalance: 999,
      verificationStatus: 'verified',
      verifiedAt: 'now',
      verificationNotes: 'ok',
      isActive: true,
      'tokenBalance.x': 1,
    }, student);
    expect(out).toEqual({ displayName: 'A' });
  });

  it('still lets participants edit ordinary profile fields', () => {
    const rules = COLLECTION_ACCESS.exam_users;
    const data = { displayName: 'A', phoneNumber: '0812', institution: 'SMA 1', lastLoginAt: 'now' };
    expect(stripProtectedFields(rules, data, student)).toEqual(data);
  });
});

describe('stripProtectedFields', () => {
  const rules = COLLECTION_ACCESS.users;

  it('removes protected top-level keys for non-admins', () => {
    const out = stripProtectedFields(rules, { role: 'admin', displayName: 'A' }, student);
    expect(out).toEqual({ displayName: 'A' });
  });

  it('removes protected keys written with dotted paths', () => {
    const out = stripProtectedFields(rules, { 'role.x': 1, 'settings.notifications': true }, student);
    expect(out).toEqual({ 'settings.notifications': true });
  });

  it('keeps everything for admins', () => {
    const data = { role: 'teacher' };
    expect(stripProtectedFields(rules, data, admin)).toEqual(data);
  });

  it('does not strip keys that merely share a prefix', () => {
    const out = stripProtectedFields(rules, { roleLabel: 'x' }, student);
    expect(out).toEqual({ roleLabel: 'x' });
  });
});
