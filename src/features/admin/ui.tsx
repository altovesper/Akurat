'use client';

import { CSSProperties, FC, FormEvent, ReactNode, useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getActiveNavigationPath } from '@/lib/admin-navigation';
import { Icon, type IconName } from '@/features/classroom/ui/icons';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { DotSign } from './DotSign';
import { PAGES } from './menu';
import { Problem } from './useAdmin';

/* ---------- page ---------- */

/** The menu entry of the address that is open now. */
export function useHere() {
  const path = usePathname();
  const active = getActiveNavigationPath(
    path,
    PAGES.map((p) => p.href)
  );
  return PAGES.find((p) => p.href === active) ?? PAGES[0];
}

interface PageProps {
  title: ReactNode;
  /** What this page is for, in one sentence. */
  about?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  /** The numbers that sum up this page. */
  facts?: Figure[];
  children: ReactNode;
}
export const Page: FC<PageProps> = ({ title, about, actions, back, facts, children }) => {
  const here = useHere();
  return (
    <>
      <header className="a-band">
        <div className="top">
          <div>
            {back && (
              <Link className="blk" href={back.href}>
                <Icon name="left" />
                {back.label}
              </Link>
            )}
            <h1>{title}</h1>
            {about && <p>{about}</p>}
            {actions && <div className="a-acts">{actions}</div>}
          </div>
          <DotSign sign={here.icon} />
        </div>
        {!!facts?.length && (
          <dl className="a-facts-band">
            {facts.map((f) => (
              <div key={f.label} className={f.tone ? `t-${f.tone}` : ''}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
                {f.note && <small>{f.note}</small>}
              </div>
            ))}
          </dl>
        )}
      </header>
      {children}
    </>
  );
};

interface PartProps {
  title?: ReactNode;
  about?: ReactNode;
  end?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}
/** One subject on its own sheet: a heading, a line, and what belongs to it. */
export const Part: FC<PartProps> = ({ title, about, end, children, className = '', id }) => (
  <section className={`a-part ${className}`} id={id}>
    {(title || end) && (
      <div className="a-parthead">
        <div>
          {title && <h2>{title}</h2>}
          {about && <p>{about}</p>}
        </div>
        {end}
      </div>
    )}
    <div className="a-partbody">{children}</div>
  </section>
);

/** Figures in one line. The first says the most, so it is the largest. */
export interface Figure {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: 'sekolah' | 'exam' | 'akun' | 'warn';
}
export const Figures: FC<{ items: Figure[] }> = ({ items }) => (
  <dl className="a-figs">
    {items.map((f) => (
      <div key={f.label} className={f.tone ? `t-${f.tone}` : ''}>
        <dt>{f.label}</dt>
        <dd>{f.value}</dd>
        {f.note && <small>{f.note}</small>}
      </div>
    ))}
  </dl>
);

/* ---------- loading, trouble, nothing ---------- */

export const Loading: FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div className="a-load" role="status">
    <span className="sr">Memuat</span>
    {Array.from({ length: rows }, (_, i) => (
      <i key={i} style={{ '--w': `${88 - ((i * 17) % 40)}%` } as CSSProperties} />
    ))}
  </div>
);
export const Trouble: FC<{ onRetry: () => void; children?: ReactNode }> = ({ onRetry, children }) => (
  <div className="a-none" role="alert">
    <h3>Datanya belum termuat</h3>
    <p>{children ?? 'Periksa koneksi, lalu coba lagi. Tidak ada data yang berubah.'}</p>
    <button type="button" className="btn l kc1" onClick={onRetry}>
      Coba lagi
    </button>
  </div>
);
export const Nothing: FC<{ title: string; children?: ReactNode; action?: ReactNode }> = ({ title, children, action }) => (
  <div className="a-none">
    <h3>{title}</h3>
    {children && <p>{children}</p>}
    {action}
  </div>
);

/* ---------- table ---------- */

export interface Column<T> {
  key: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** Makes the heading sortable. */
  sort?: (row: T) => string | number | null;
  align?: 'right';
  /** Share of the width, for the columns that may grow. */
  wide?: boolean;
  /** Not needed on a phone; the row's own sheet shows it. */
  extra?: boolean;
}
interface TableProps<T> {
  label: string;
  rows: T[];
  columns: Column<T>[];
  id: (row: T) => string;
  /** The buttons at the end of a row. */
  actions?: (row: T) => ReactNode;
  onOpen?: (row: T) => void;
  empty: ReactNode;
  first?: { key: string; down?: boolean };
  size?: number;
  picked?: Set<string>;
  onPick?: (ids: Set<string>) => void;
  mark?: (row: T) => 'warn' | 'off' | undefined;
}
const SIZES = [5, 10, 25, 50];
export function Table<T>({ label, rows, columns, id, actions, onOpen, empty, first, size: start = 5, picked, onPick, mark }: TableProps<T>) {
  const [order, setOrder] = useState(first ?? null);
  const [size, setSize] = useState(start);
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => {
    const by = columns.find((c) => c.key === order?.key)?.sort;
    if (!by || !order) return rows;
    const way = order.down ? -1 : 1;
    return [...rows].sort((a, b) => {
      const [x, y] = [by(a), by(b)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return way * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id', { numeric: true }));
    });
    // Columns are written inline by every page, so only the order and the rows count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, order]);
  if (!rows.length) return <>{empty}</>;
  const pages = Math.ceil(sorted.length / size);
  const at = Math.min(page, pages - 1);
  const shown = sorted.slice(at * size, (at + 1) * size);
  const all = shown.length > 0 && shown.every((r) => picked?.has(id(r)));
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(picked);
    ids.forEach((x) => (on ? next.add(x) : next.delete(x)));
    onPick?.(next);
  };
  return (
    <div className="a-table">
      <table>
        <caption className="sr">{label}</caption>
        <thead>
          <tr>
            {onPick && (
              <th className="pick">
                <input type="checkbox" aria-label="Pilih semua di halaman ini" checked={all} onChange={(e) => toggle(shown.map(id), e.target.checked)} />
              </th>
            )}
            {columns.map((c) => {
              const on = order?.key === c.key;
              return (
                <th key={c.key} className={`${c.align ?? ''} ${c.wide ? 'wide' : ''} ${c.extra ? 'extra' : ''}`} aria-sort={on ? (order.down ? 'descending' : 'ascending') : undefined}>
                  {c.sort ? (
                    <button type="button" onClick={() => (setOrder({ key: c.key, down: on ? !order.down : c.align === 'right' }), setPage(0))}>
                      {c.label}
                      <Icon name={on && !order.down ? 'up' : 'down'} />
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
            {actions && (
              <th className="acts">
                <span className="sr">Tindakan</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={id(row)} className={`${onOpen ? 'open' : ''} ${mark?.(row) ?? ''}`} onClick={onOpen ? (e) => !(e.target as HTMLElement).closest('button, a, input, select, label') && onOpen(row) : undefined}>
              {onPick && (
                <td className="pick">
                  <input type="checkbox" aria-label="Pilih baris ini" checked={!!picked?.has(id(row))} onChange={(e) => toggle([id(row)], e.target.checked)} />
                </td>
              )}
              {columns.map((c, i) => (
                <td key={c.key} data-label={c.label} className={`${c.align ?? ''} ${c.wide ? 'wide' : ''} ${c.extra ? 'extra' : ''}`}>
                  {i === 0 && onOpen ? (
                    <button type="button" className="a-open" onClick={() => onOpen(row)}>
                      {c.cell(row)}
                    </button>
                  ) : (
                    c.cell(row)
                  )}
                </td>
              ))}
              {actions && (
                <td className="acts">
                  <div>{actions(row)}</div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > SIZES[0] && (
        <div className="a-foot">
          <span>
            {at * size + 1} sampai {Math.min(sorted.length, (at + 1) * size)} dari {sorted.length.toLocaleString('id-ID')}
          </span>
          <label>
            Baris
            <select value={size} onChange={(e) => (setSize(Number(e.target.value)), setPage(0))}>
              {Array.from(new Set([start, ...SIZES]))
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          </label>
          <div>
            <button type="button" className="a-ico" aria-label="Halaman sebelumnya" disabled={!at} onClick={() => setPage(at - 1)}>
              <Icon name="left" />
            </button>
            <button type="button" className="a-ico" aria-label="Halaman berikutnya" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
              <Icon name="right" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
/** Steps through pages of a short list. */
export const Pager: FC<{ at: number; pages: number; onGo: (page: number) => void; children?: ReactNode }> = ({ at, pages, onGo, children }) => (
  <div className="a-foot">
    <span>{children ?? `Halaman ${at + 1} dari ${pages}`}</span>
    <div>
      <button type="button" className="a-ico" aria-label="Halaman sebelumnya" disabled={!at} onClick={() => onGo(at - 1)}>
        <Icon name="left" />
      </button>
      <button type="button" className="a-ico" aria-label="Halaman berikutnya" disabled={at >= pages - 1} onClick={() => onGo(at + 1)}>
        <Icon name="right" />
      </button>
    </div>
  </div>
);
/** Two lines in one cell: what it is, and what tells it apart. */
export const Two: FC<{ children: ReactNode; sub?: ReactNode }> = ({ children, sub }) => (
  <span className="a-two">
    <b>{children}</b>
    {sub && <small>{sub}</small>}
  </span>
);
export const IconButton: FC<{ icon: IconName; label: string; onClick: () => void; danger?: boolean; disabled?: boolean }> = ({ icon, label, onClick, danger, disabled }) => (
  <button type="button" className={`a-ico ${danger ? 'red' : ''}`} aria-label={label} title={label} data-word={label.startsWith('Jadikan') ? 'Jadikan draf' : label.split(' ')[0]} onClick={onClick} disabled={disabled}>
    <Icon name={icon} />
  </button>
);
export const TextButton: FC<{ onClick: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }> = ({ onClick, children, danger, disabled }) => (
  <button type="button" className={`a-txt ${danger ? 'red' : ''}`} onClick={onClick} disabled={disabled}>
    {children}
  </button>
);
export const State: FC<{ tone?: 'ok' | 'wait' | 'bad' | 'off'; children: ReactNode }> = ({ tone = 'off', children }) => <span className={`a-state ${tone}`}>{children}</span>;

/** A word that sorts a thing, in the colour of its kind. */
export const Tag: FC<{ tone?: 'violet' | 'blue' | 'green' | 'sun' | 'red'; children: ReactNode }> = ({ tone, children }) => <span className={`a-tag ${tone ?? ''}`}>{children}</span>;
/** A share as a short bar with its number. */
export const Share: FC<{ value: number | null; none?: string }> = ({ value, none = 'Belum ada' }) =>
  value === null ? (
    <span className="a-share none">{none}</span>
  ) : (
    <span className={`a-share ${value < 40 ? 'low' : value < 70 ? 'mid' : ''}`}>
      <i>
        <u style={{ width: `${Math.max(3, Math.min(100, value))}%` }} />
      </i>
      <b>{Math.round(value)}%</b>
    </span>
  );
/** How hard something is, as steps. */
export const Steps: FC<{ of: number; at: number; children: ReactNode }> = ({ of, at, children }) => (
  <span className="a-steps">
    <span aria-hidden="true">
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < at ? 'on' : ''} />
      ))}
    </span>
    {children}
  </span>
);

interface TilesProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ key: T; name: string; n: number; icon: IconName; note: string; tone?: string }>;
}
/** The few kinds a page is made of, as large boxes with their count. */
export const Tiles = <T extends string>({ label, value, onChange, options }: TilesProps<T>) => (
  <div className="a-tiles" role="group" aria-label={label}>
    {options.map((o) => (
      <button key={o.key} type="button" className={`k-${o.tone ?? 'all'}`} aria-pressed={o.key === value} onClick={() => onChange(o.key)}>
        <i>
          <Icon name={o.icon} />
        </i>
        <span>
          <b>{o.name}</b>
          <small>{o.note}</small>
        </span>
        <strong>{o.n.toLocaleString('id-ID')}</strong>
      </button>
    ))}
  </div>
);

/** Search and choices in one line above a table. */
export const Bar: FC<{ children: ReactNode }> = ({ children }) => <div className="a-bar">{children}</div>;
interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<readonly [T, string, number?]>;
}
export const Choice = <T extends string>({ label, value, onChange, options }: ChoiceProps<T>) => (
  <div className="a-choice" role="group" aria-label={label}>
    {options.map(([key, name, n]) => (
      <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
        {name}
        {n !== undefined && <span>{n.toLocaleString('id-ID')}</span>}
      </button>
    ))}
  </div>
);
export const Pick = <T extends string>({ label, value, onChange, options }: ChoiceProps<T>) => (
  <label className="a-pick">
    <span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  </label>
);
export const has = (query: string, ...parts: Array<string | null | undefined>) => {
  const q = query.trim().toLowerCase();
  return !q || parts.some((p) => p?.toLowerCase().includes(q));
};

/* ---------- forms in a sheet ---------- */

interface FormSheetProps {
  title: string;
  save: string;
  /** Throws to keep the sheet open and show why. */
  onSave: () => Promise<unknown>;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
  extra?: ReactNode;
}
export const FormSheet: FC<FormSheetProps> = ({ title, save, onSave, disabled, danger, children, extra }) => {
  const { close } = useSheet();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const id = useId();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy || disabled) return;
    setBusy(true);
    setProblem('');
    try {
      await onSave();
      close();
    } catch (error) {
      setProblem(error instanceof Problem ? error.message : 'Belum tersimpan. Isianmu masih ada, coba lagi.');
      setBusy(false);
    }
  };
  return (
    <SheetFrame
      title={title}
      footer={
        <>
          {problem && (
            <p className="m a-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="br2">
            <button type="submit" form={id} className={`btn${danger ? ' mrh' : ''}`} disabled={busy || disabled}>
              {busy ? 'Menyimpan' : save}
            </button>
            {extra ?? (
              <button type="button" className="btn l" onClick={close}>
                Batal
              </button>
            )}
          </div>
        </>
      }
    >
      <form id={id} className="a-form" onSubmit={submit}>
        {children}
      </form>
    </SheetFrame>
  );
};
export const Field: FC<{ label: string; hint?: ReactNode; children: (id: string) => ReactNode; half?: boolean }> = ({ label, hint, children, half }) => {
  const id = useId();
  return (
    <div className={half ? 'half' : ''}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small>{hint}</small>}
    </div>
  );
};
export const Switch: FC<{ label: string; about?: ReactNode; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }> = ({ label, about, on, onChange, disabled }) => {
  const id = useId();
  return (
    <div className="a-switch">
      <div>
        <b id={id}>{label}</b>
        {about && <small>{about}</small>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-labelledby={id} disabled={disabled} onClick={() => onChange(!on)}>
        <i />
        <span>{on ? 'Menyala' : 'Mati'}</span>
      </button>
    </div>
  );
};

/** Ticks once a second, for countdowns. Starts empty so the first paint matches the server. */
export function useTick(ms = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}
