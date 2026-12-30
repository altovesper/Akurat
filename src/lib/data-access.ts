export type AccessLevel = 'deny' | 'owner' | 'all';

export interface DataUser {
  uid: string;
  role?: string;
}

export interface CollectionRule {
  read: string[];
  write: string[];
  ownerField?: string;
  writeOwnerField?: string;
  protectedFields?: string[];
}

export const COLLECTION_ACCESS: Record<string, CollectionRule> = {
  users: { read: ['admin', 'self'], write: ['admin', 'self'], ownerField: 'uid', protectedFields: ['role', 'uid', 'isActive', 'createdAt'] },
  audit_logs: { read: ['admin'], write: ['admin'] },
  // Participants edit their own profile, but never balance, verification or status.
  exam_users: {
    read: ['admin', 'self'],
    write: ['admin', 'self'],
    ownerField: 'uid',
    protectedFields: ['tokenBalance', 'isActive', 'role', 'verificationStatus', 'verificationNotes', 'verifiedAt', 'uid', 'email', 'createdAt'],
  },
  // Money records are written by server routes only; participants may read their own.
  exam_tokens: { read: ['admin', 'self'], write: ['admin'], ownerField: 'userId' },
  token_orders: { read: ['admin', 'self'], write: ['admin'], ownerField: 'userId' },
  exam_token_ledger: { read: ['admin', 'self'], write: ['admin'], ownerField: 'userId' },
  app_config: { read: ['admin'], write: ['admin'] },
  rate_limits: { read: ['admin'], write: ['admin'] },
  exam_certificates: { read: ['admin', 'self'], write: ['admin'], ownerField: 'userId' },
  exam_schedule_tokens: { read: ['admin'], write: ['admin'] },
  msat_access_code: { read: ['admin'], write: ['admin'] },
  msat_question: { read: ['admin'], write: ['admin'] },
  msat_sessions: { read: ['admin'], write: ['admin'] },
  msat_waiting_room: { read: ['admin'], write: ['admin'] },
  taxonomy_nodes: { read: ['*'], write: ['admin'] },
  config: { read: ['admin'], write: ['admin'] },
};

export function canAccess(collection: string, action: 'read' | 'write', user: DataUser): AccessLevel {
  const rules = COLLECTION_ACCESS[collection];
  if (!rules) return user.role === 'admin' ? 'all' : 'deny';
  const allowed = rules[action];

  if (allowed.includes('*')) return 'all';
  if (allowed.includes('admin') && user.role === 'admin') return 'all';
  if (allowed.includes('teacher') && (user.role === 'teacher' || user.role === 'admin')) return 'all';
  if (allowed.includes('self')) return 'owner';
  return 'deny';
}

export function writeOwnerField(rules: CollectionRule | undefined): string | undefined {
  return rules?.writeOwnerField ?? rules?.ownerField;
}

export function isOwner(rules: CollectionRule, docData: Record<string, unknown>, user: DataUser): boolean {
  if (!rules.ownerField) return true;
  return docData[rules.ownerField] === user.uid;
}

function isProtectedKey(key: string, fields: string[]): boolean {
  return fields.some((f) => key === f || key.startsWith(`${f}.`));
}

export function stripProtectedFields(rules: CollectionRule, data: unknown, user: DataUser): Record<string, unknown> {
  const rec = (data ?? {}) as Record<string, unknown>;
  if (user.role === 'admin' || !rules.protectedFields) return rec;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rec)) {
    if (!isProtectedKey(key, rules.protectedFields)) out[key] = value;
  }
  return out;
}

export class ForbiddenError extends Error {
  constructor() {
    super('Forbidden');
  }
}
