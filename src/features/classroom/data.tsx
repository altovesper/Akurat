'use client';

import { createContext, FC, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { mutate as mutateAll } from 'swr';
import type { ActionName, ActionResult, ViewName, ViewResult } from '@/server/classroom';
import { useAuth } from '@/context/AuthContext';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { PageLoader } from '@/components/ui/PageLoader';
import { DataTrouble } from '@/components/ui/DataTrouble';
import type { Workspace } from './types';
import { useSheet } from './ui/Sheet';

const BASE = '/api/classroom';
const RoomContext = createContext<Workspace | null>(null);

/** Everything a page needs. Only available below RoomProvider, which waits for the first answer. */
export function useRoom(): Workspace {
  const room = useContext(RoomContext);
  if (!room) throw new Error('useRoom needs RoomProvider');
  return room;
}

export const RoomProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { data, error, mutate } = useAuthSWR<Workspace>(BASE, { refreshInterval: 20_000, keepPreviousData: true });
  if (!data) return error ? <DataTrouble retry={async () => { await mutate(); }} /> : <PageLoader />;
  return <RoomContext.Provider value={data}>{children}</RoomContext.Provider>;
};

/** Extra data for one page. `every` is how often it refreshes, in milliseconds; 0 loads it once. */
export function useView<K extends ViewName>(name: K | null, input: Record<string, string | number | undefined> = {}, every = 20_000) {
  const query = new URLSearchParams(Object.entries(input).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]]))).toString();
  return useAuthSWR<ViewResult<K>>(name ? `${BASE}/${name}${query ? `?${query}` : ''}` : null, { refreshInterval: every, revalidateOnFocus: every > 0, keepPreviousData: false });
}

export const refreshRoom = () => mutateAll((key) => Array.isArray(key) && String(key[0]).startsWith(BASE));

export class ActionError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}
export async function send<K extends ActionName>(token: string, name: K, input: Record<string, unknown>): Promise<ActionResult<K>> {
  let answer: Response;
  try {
    answer = await fetch(`${BASE}/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  } catch {
    throw new ActionError('Internetnya terputus. Isianmu masih ada, coba lagi setelah tersambung.', 0);
  }
  const body = await answer.json().catch(() => ({}));
  if (!answer.ok) throw new ActionError(body.error || 'Ada gangguan. Coba lagi sebentar.', answer.status);
  return body;
}

/** Sends one action, refreshes the screen, and says in a toast what went wrong. Returns null on failure. */
export function useAct() {
  const { user } = useAuth();
  const { toast } = useSheet();
  const [busy, setBusy] = useState(false);
  const act = useCallback(
    async <K extends ActionName>(name: K, input: Record<string, unknown> = {}, options: { quiet?: boolean; refresh?: boolean } = {}): Promise<ActionResult<K> | null> => {
      setBusy(true);
      try {
        const result = await send(await user!.getIdToken(), name, input);
        if (options.refresh !== false) await refreshRoom();
        return result ?? ({} as ActionResult<K>);
      } catch (error) {
        if (!options.quiet) toast(error instanceof Error ? error.message : 'Ada gangguan. Coba lagi sebentar.');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [user, toast],
  );
  return useMemo(() => ({ act, busy }), [act, busy]);
}

export function useUpload() {
  const { user } = useAuth();
  const { toast } = useSheet();
  return useCallback(
    async (file: File): Promise<string | null> => {
      if (!file.type.startsWith('image/')) {
        toast('Pilih berkas gambar, misalnya JPG atau PNG.');
        return null;
      }
      const body = new FormData();
      body.append('file', await shrink(file));
      try {
        const answer = await fetch(`${BASE}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${await user!.getIdToken()}` }, body });
        const result = await answer.json().catch(() => ({}));
        if (!answer.ok) throw new Error(result.error);
        return result.url as string;
      } catch (error) {
        toast((error instanceof Error && error.message !== 'Failed to fetch' && error.message) || 'Gambarnya belum terkirim. Cek internetmu lalu coba lagi.');
        return null;
      }
    },
    [user, toast],
  );
}
/** Phone photos are often far larger than the 5 MB limit. */
async function shrink(file: File): Promise<File> {
  if (file.size < 1_500_000 || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * k);
    canvas.height = Math.round(bitmap.height * k);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
