'use client';

import { FC, KeyboardEvent, useEffect, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { count } from './format';

export interface Participant {
  id: string;
  displayName: string;
  email: string;
  tokenBalance?: number;
}
/** Finds one participant by name or email. Arrow keys move, Enter picks. */
export const PersonPicker: FC<{ id: string; value: Participant | null; onChange: (p: Participant | null) => void }> = ({ id, value, onChange }) => {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => (setQuery(text.trim()), setAt(0)), 220);
    return () => clearTimeout(timer);
  }, [text]);
  const { data } = useAuthSWR<{ users: Participant[] }>(query.length >= 2 ? `/api/admin/exam-users?q=${encodeURIComponent(query)}` : null, { refreshInterval: 0 });
  const found = (query.length >= 2 && data?.users.slice(0, 6)) || [];
  if (value)
    return (
      <p className="a-one">
        <span>
          <b>{value.displayName}</b>
          <small>
            {value.email}, saldo {count(value.tokenBalance ?? 0)} token
          </small>
        </span>
        <button type="button" className="lk" onClick={() => (onChange(null), setText(''))}>
          Ganti
        </button>
      </p>
    );
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setAt((n) => Math.min(n + 1, found.length - 1)));
    if (e.key === 'ArrowUp') (e.preventDefault(), setAt((n) => Math.max(n - 1, 0)));
    if (e.key === 'Enter' && found[at]) (e.preventDefault(), onChange(found[at]));
  };
  return (
    <div className="a-find">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={found.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={found[at] ? `${id}-${at}` : undefined}
        autoComplete="off"
        placeholder="Ketik nama atau email"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={keys}
      />
      {found.length > 0 ? (
        <ul id={`${id}-list`} role="listbox" aria-label="Peserta">
          {found.map((p, i) => (
            <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => (e.preventDefault(), onChange(p))}>
              <b>{p.displayName}</b>
              <small>
                {p.email}, {count(p.tokenBalance ?? 0)} token
              </small>
            </li>
          ))}
        </ul>
      ) : (
        query.length >= 2 && data && <small className="no">Tidak ada peserta dengan nama atau email itu.</small>
      )}
    </div>
  );
};
