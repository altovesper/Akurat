'use client';

import { FC, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { key } from '@/lib/question-file';
import { Icon } from '@/features/classroom/ui/icons';
import { count } from './format';

export interface Name {
  value: string;
  label: string;
  /** How many questions carry it. */
  used: number;
}
interface NameFieldProps {
  id: string;
  /** What is chosen here, in the middle of a sentence: "bab", "topik". */
  kind: string;
  names: Name[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}
/** A list to choose from that also takes a new name. Opening it always shows every name, whatever the field says; typing narrows it. */
export const NameField: FC<NameFieldProps> = ({ id, kind, names, value, onChange, placeholder }) => {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [at, setAt] = useState(-1);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const same = names.find((n) => key(n.value) === key(value));
  const shown = typed && value.trim() && !same ? names.filter((n) => key(n.label).includes(key(value))) : names;
  const fresh = typed && value.trim() && !same;
  const show = () => (setOpen(true), setTyped(false), setAt(-1));
  const shut = () => (setOpen(false), setAt(-1));
  const choose = (n: Name) => (onChange(n.value), shut());
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  useEffect(() => {
    if (at >= 0) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return show();
      setAt((n) => Math.max(0, Math.min(n + (e.key === 'ArrowDown' ? 1 : -1), shown.length - 1)));
    }
    if (e.key === 'Enter' && open) (e.preventDefault(), shown[at] ? choose(shown[at]) : shut());
    if (e.key === 'Escape' && open) (e.preventDefault(), e.stopPropagation(), e.nativeEvent.stopImmediatePropagation(), shut());
  };
  return (
    <div className="a-name" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && shut()}>
      <input
        ref={field}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && at >= 0 ? `${id}-${at}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        maxLength={80}
        placeholder={placeholder}
        value={same && !typed ? same.label : value}
        onClick={() => !open && (show(), field.current?.select())}
        onChange={(e) => (onChange(e.target.value), setOpen(true), setTyped(true), setAt(-1))}
        onKeyDown={keys}
      />
      <button type="button" tabIndex={-1} aria-label={open ? `Tutup daftar ${kind}` : `Buka daftar ${kind}`} onPointerDown={(e) => e.preventDefault()} onClick={() => (open ? shut() : (field.current?.focus(), show()))}>
        <Icon name="down" />
      </button>
      {open && (shown.length > 0 || fresh) && (
        <ul ref={list} id={`${id}-list`} role="listbox" aria-label={`Daftar ${kind}`}>
          {shown.map((n, i) => (
            <li key={n.value} id={`${id}-${i}`} role="option" aria-selected={n === same} className={i === at ? 'at' : ''} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(n)}>
              <span>{n.label}</span>
              <small>{n.used ? `${count(n.used)} soal` : 'belum ada soal'}</small>
            </li>
          ))}
          {fresh && (
            <li role="option" aria-selected={false} className="nw" onPointerDown={(e) => e.preventDefault()} onClick={shut}>
              <span>
                Pakai “{value.trim()}” sebagai {kind} baru
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
