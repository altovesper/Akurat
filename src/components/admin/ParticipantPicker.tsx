'use client';

import { FC, KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export interface PickedParticipant {
  id: string;
  displayName: string;
  email: string;
  institution?: string;
  tokenBalance?: number;
  verificationStatus?: string;
  photoURL?: string | null;
}

const VERIFY_LABEL: Record<string, { text: string; cls: string }> = {
  verified: { text: 'Terverifikasi', cls: 'bg-emerald-50 text-emerald-700' },
  pending: { text: 'Menunggu', cls: 'bg-amber-50 text-amber-700' },
  rejected: { text: 'Ditolak', cls: 'bg-rose-50 text-rose-700' },
};

function Highlight({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="rounded bg-indigo-100 px-0.5 text-inherit">{text.slice(i, i + query.length)}</mark>{text.slice(i + query.length)}</>;
}

function Avatar({ p }: { p: PickedParticipant }) {
  if (p.photoURL) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.photoURL} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-slate-200" />;
  }
  return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">{(p.displayName || p.email || '?').charAt(0).toUpperCase()}</span>;
}

/**
 * Searches every Exam participant on the server (name, email, institution,
 * ID number). Arrow keys move, Enter picks, Escape closes.
 */
export const ParticipantPicker: FC<{
  value: PickedParticipant | null;
  onChange: (p: PickedParticipant | null) => void;
  inputId?: string;
}> = ({ value, onChange, inputId }) => {
  const { user } = useAuth();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickedParticipant[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (!user || q.length < 2) { setResults([]); setTotal(0); setLoading(false); return; }
    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/admin/exam-users?q=${encodeURIComponent(q)}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const body = await res.json();
        setResults(body.users ?? []);
        setTotal(body.total ?? 0);
        setCursor(0);
      } catch { /* aborted or offline: keep the last list */ }
      setLoading(false);
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [query, user]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (p: PickedParticipant) => { onChange(p); setQuery(''); setOpen(false); };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setCursor((c) => Math.min(c + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter' && open && results[cursor]) { e.preventDefault(); pick(results[cursor]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  if (value) {
    return (
      <div className="flex items-center gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5">
        <Avatar p={value} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-800">{value.displayName || value.email}</p>
          <p className="truncate text-[11px] text-slate-500">{value.email} · saldo {value.tokenBalance ?? 0} token</p>
        </div>
        <button type="button" onClick={() => onChange(null)} aria-label="Ganti peserta" className="rounded-md p-1 text-slate-500 hover:bg-white hover:text-slate-800">
          <X size={15} />
        </button>
      </div>
    );
  }

  const q = query.trim();
  const showPanel = open && q.length > 0;

  return (
    <div ref={boxRef} className="relative">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        id={inputId}
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder="Ketik nama, email, atau institusi"
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
      />
      {loading && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" />}

      {showPanel && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          {q.length < 2 ? (
            <p className="px-4 py-3 text-xs text-slate-500">Ketik minimal 2 huruf.</p>
          ) : loading && results.length === 0 ? (
            <p className="px-4 py-3 text-xs text-slate-500">Mencari...</p>
          ) : results.length === 0 ? (
            <p className="px-4 py-3 text-xs text-slate-500">Tidak ada peserta yang cocok dengan &quot;{q}&quot;.</p>
          ) : (
            <>
              <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto py-1">
                {results.map((p, i) => {
                  const v = VERIFY_LABEL[p.verificationStatus ?? ''];
                  return (
                    <li key={p.id} role="option" aria-selected={i === cursor}>
                      <button
                        type="button"
                        onMouseEnter={() => setCursor(i)}
                        onClick={() => pick(p)}
                        className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === cursor ? 'bg-indigo-50' : ''}`}
                      >
                        <Avatar p={p} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-slate-800"><Highlight text={p.displayName || '(tanpa nama)'} query={q} /></span>
                            {v && <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${v.cls}`}>{v.text}</span>}
                          </span>
                          <span className="block truncate text-xs text-slate-500">
                            <Highlight text={p.email} query={q} />{p.institution ? <> · <Highlight text={p.institution} query={q} /></> : null}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-bold tabular-nums text-slate-800">{p.tokenBalance ?? 0}</span>
                          <span className="block text-[10px] text-slate-400">token</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {total > results.length && (
                <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500">
                  Menampilkan {results.length} dari {total} hasil. Perjelas kata kunci untuk mempersempit.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
