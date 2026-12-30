type Data = Record<string, unknown>;
export type IdentityCheck = 'unverified' | 'pending' | 'verified' | 'rejected';

/** Everything a participant fills in before an admin can check who they are. */
export const IDENTITY_NEEDS = [
  ['displayName', 'nama lengkap'],
  ['phoneNumber', 'nomor telepon'],
  ['gender', 'jenis kelamin'],
  ['birthPlace', 'tempat lahir'],
  ['birthDate', 'tanggal lahir'],
  ['identityType', 'jenis identitas'],
  ['identityNumber', 'nomor identitas'],
  ['institution', 'asal instansi'],
  ['address', 'alamat'],
] as const;
/** What the admin vouches for. Changing any of it calls for a new check. */
const VOUCHED = ['displayName', 'gender', 'birthPlace', 'birthDate', 'identityType', 'identityNumber', 'institution'];

const filled = (p: Data, key: string) => !!String(p[key] ?? '').trim();
export const missingIdentity = (p: Data): string[] => IDENTITY_NEEDS.filter(([key]) => !filled(p, key)).map(([, name]) => name);

/** Complete details that nobody has looked at yet are waiting, also when they were filled in before this rule. */
export function identityCheck(p: Data): IdentityCheck {
  const said = p.verificationStatus;
  if (said === 'verified' || said === 'rejected') return said;
  return missingIdentity(p).length ? 'unverified' : 'pending';
}
/** The state after someone saves their details. */
export function afterEdit(before: Data, updates: Data): IdentityCheck {
  const after = { ...before, ...updates };
  if (missingIdentity(after).length) return 'unverified';
  const changed = VOUCHED.some((key) => key in updates && String(updates[key] ?? '') !== String(before[key] ?? ''));
  return changed ? 'pending' : identityCheck(after);
}
