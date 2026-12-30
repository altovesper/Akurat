'use client';

import { useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { NETWORK_ERROR_MESSAGE, readHttpError } from '@/lib/http-error';
import { useSheet } from '@/features/classroom/ui/Sheet';

/** A refusal from the server, in words meant for the admin. */
export class Problem extends Error {
  constructor(
    message: string,
    public status: number,
    public body: Record<string, unknown> = {}
  ) {
    super(message);
  }
}
interface CallOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

export function useAdmin() {
  const { user } = useAuth();
  const { toast } = useSheet();

  const send = useCallback(
    async (url: string, { method = 'GET', body }: CallOptions = {}) => {
      if (!user) throw new Problem('Sesimu sudah berakhir. Masuk lagi, ya.', 401);
      const token = await user.getIdToken();
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }).catch(() => {
        throw new Problem(NETWORK_ERROR_MESSAGE, 0);
      });
      if (!res.ok) {
        const copy = res.clone();
        throw new Problem(await readHttpError(res), res.status, await copy.json().catch(() => ({})));
      }
      return res;
    },
    [user]
  );
  const call = useCallback(async <T = Record<string, unknown>>(url: string, options?: CallOptions): Promise<T> => (await send(url, options)).json().catch(() => ({})) as Promise<T>, [send]);

  /** Runs one change and says how it went. Returns whether it worked; a second click while it runs does nothing. */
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
        toast(error instanceof Problem ? error.message : 'Belum berhasil. Coba lagi.');
        return false;
      } finally {
        busy.current = false;
      }
    },
    [toast]
  );
  const download = useCallback(
    async (url: string, name: string) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await (await send(url)).blob());
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    },
    [send]
  );
  return { send, call, act, download };
}
