'use client';

import { missingIdentity } from '@/lib/exam-identity';
import { useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useExamAuth } from '@/context/ExamAuthContext';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { NETWORK_ERROR_MESSAGE, readHttpError } from '@/lib/http-error';
import type { MSATConclusions, MSATStageResponse } from '@/types/msat';
import type { ExamUser } from '@/types/exam-user';
import { millis, type Moment } from '@/features/admin/format';
import { useSheet } from '@/features/classroom/ui/Sheet';

/** A refusal from the server, in words meant for the participant. */
export class Refusal extends Error {
  constructor(
    message: string,
    public status: number,
    public body: Record<string, unknown> = {}
  ) {
    super(message);
  }
}
interface CallOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
  body?: unknown;
  /** Sent as it is, for pictures. */
  form?: FormData;
}

export function useCall() {
  const { user } = useAuth();
  const { toast } = useSheet();
  const holder = useRef(user);
  holder.current = user;
  const call = useCallback(async <T = Record<string, unknown>>(url: string, { method = 'GET', body, form }: CallOptions = {}): Promise<T> => {
    if (!holder.current) throw new Refusal('Sesimu sudah berakhir. Masuk lagi, ya.', 401);
    const token = await holder.current.getIdToken();
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
    }).catch(() => {
      throw new Refusal(NETWORK_ERROR_MESSAGE, 0);
    });
    if (!res.ok) {
      const copy = res.clone();
      throw new Refusal(await readHttpError(res), res.status, await copy.json().catch(() => ({})));
    }
    return (await res.json().catch(() => ({}))) as T;
  }, []);
  /** Runs one change and tells what went wrong. A second click while it runs does nothing. */
  const busy = useRef(false);
  const act = useCallback(
    async (work: () => Promise<unknown>, done?: string) => {
      if (busy.current) return false;
      busy.current = true;
      try {
        await work();
        if (done) toast(done);
        return true;
      } catch (error) {
        toast(error instanceof Refusal ? error.message : 'Belum berhasil. Coba lagi.');
        return false;
      } finally {
        busy.current = false;
      }
    },
    [toast]
  );
  return { call, act };
}

/* ---------- what the server sends ---------- */

export interface OpenExam {
  id: string;
  title: string;
  description: string;
  totalStages: number;
  questionsPerStage: number;
  durationPerStage: number;
  breakDuration: number;
  status: string;
  sessionStatus: string | null;
  sessionId: string | null;
  scheduledAt: string | null;
  closesAt: string | null;
}
export const useOpenExams = () => useAuthSWR<{ exams: OpenExam[] }>('/api/exam/scheduled', { refreshInterval: 30_000 });

export interface PastExam {
  sessionId: string;
  examTitle: string;
  examCode: string;
  finalScore: number | null;
  predikat: string | null;
  peringkat: number | null;
  stagePath: string[];
  stageResponses: MSATStageResponse[];
  conclusions: MSATConclusions | null;
  completedAt: Moment;
  resultsReleased: boolean;
}
export const usePastExams = () => useAuthSWR<{ history: PastExam[] }>('/api/msat/history', { refreshInterval: 20_000 });

export type OrderStatus = 'pending' | 'paid' | 'rejected' | 'cancelled' | 'expired';
export interface Order {
  id: string;
  orderCode: string;
  quantity: number;
  totalAmount: number;
  status: OrderStatus;
  createdAtMs: number | null;
  expiresAtMs: number | null;
  reportedAtMs: number | null;
  hasProof: boolean;
  reviewNote: string;
}
export interface Movement {
  id: string;
  delta: number;
  balanceAfter: number;
  type: string;
  reason: string;
  createdAtMs: number | null;
}
export interface TokenPack {
  id: string;
  quantity: number;
  price: number;
  label: string;
  badge?: string;
}
export interface Wallet {
  tokenBalance: number;
  paywallEnabled: boolean;
  joinCost: number;
  qrisEnabled: boolean;
  packages: TokenPack[];
  payee: { name: string; adminEmail: string };
  maxOpenOrders: number;
  orders: Order[];
  ledger: Movement[];
}
export const useWallet = () => useAuthSWR<Wallet>('/api/exam/tokens', { refreshInterval: 15_000 });
/** Still to be paid, or paid and waiting for the check. */
export const isOpen = (o: Order) => o.status === 'pending' || (o.status === 'expired' && (!!o.reportedAtMs || o.hasProof));

/* ---------- the participant ---------- */

/** What the participant card still misses, in words. */
export const missingFrom = (p: ExamUser | null) => (p ? missingIdentity(p as unknown as Record<string, unknown>) : []);

export function identityState(p: ExamUser | null): { say: string; tone: 'ok' | 'wait' | 'bad' } {
  if (!p) return { say: '', tone: 'wait' };
  if (missingFrom(p).length) return { say: 'Data diri belum lengkap', tone: 'bad' };
  if (p.verificationStatus === 'verified') return { say: 'Identitas sudah diperiksa', tone: 'ok' };
  if (p.verificationStatus === 'rejected') return { say: 'Identitas perlu diperbaiki', tone: 'bad' };
  return { say: 'Identitas sedang diperiksa admin', tone: 'wait' };
}
export function useParticipant() {
  const { user, examUser, refreshProfile } = useExamAuth();
  return { user, me: examUser, refresh: refreshProfile };
}
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'kamu';
export const isoDay = (value: Moment) => {
  const ms = millis(value);
  return ms === null ? null : new Date(ms).toISOString();
};
