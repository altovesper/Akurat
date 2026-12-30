'use client';

import Link from 'next/link';
import { FC, ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Board, text, type BoardHandle } from '../board/Board';
import { colorOf, tint } from '../board/palette';
import type { BoardSpec, Klass, Material } from '../types';
import { useSheet } from './Sheet';
import { Icon, type IconName } from './icons';
import { Line } from './rich';

/** True on phones and small tablets. The first render is always the laptop one, so server and browser agree. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 820px)');
    const read = () => setPhone(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);
  return phone;
}
/** Redraws every `ms`, so times and countdowns stay true. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}
export const classColor = (k: Pick<Klass, 'id' | 'color'>) => colorOf(k.color, k.id);
export const materialColor = (m: Pick<Material, 'topicId' | 'color'>) => colorOf(m.color, m.topicId);
/** Long titles do not fit on a small board, so their first strong word stands in. */
const SMALL = new Set('dan atau dari dalam pada untuk yang dengan di ke the of pengantar pengenalan konsep materi bab'.split(' '));
export function coverOf(m: Pick<Material, 'cover' | 'title'>): BoardSpec {
  const known = m.cover as BoardSpec | null;
  if (known && known.kind && !(known.kind === 'text' && !known.text.trim())) return known;
  const words = m.title
    .replace(/[^\p{L}\p{N}\s₀-₉⁰-⁹]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !SMALL.has(w.toLowerCase()));
  // Two words when both fit; never a word that is cut in half.
  const pair = words.slice(0, 2).join(' ');
  return text((pair.length <= 16 ? pair : words[0]) || m.title.split(' ')[0]);
}

interface HeadProps {
  title: ReactNode;
  children?: ReactNode;
  /** Right next to the title. */
  action?: ReactNode;
  /** At the far end. */
  end?: ReactNode;
}
export const Head: FC<HeadProps> = ({ title, children, action, end }) => (
  <div className="jdl">
    <div>
      <div className="jd1">
        <h1>{title}</h1>
        {action}
      </div>
      {children && <p>{children}</p>}
    </div>
    {end && <div className="br2">{end}</div>}
  </div>
);
export const Mark: FC<{ color?: string; children: ReactNode }> = ({ color, children }) => (
  <span className="k" style={color ? ({ '--c': color } as React.CSSProperties) : undefined}>
    {children}
  </span>
);
export const AddButton: FC<{ onClick: () => void; children: ReactNode }> = ({ onClick, children }) => (
  <button type="button" className="btn sbl" onClick={onClick}>
    <Icon name="add" />
    {children}
  </button>
);
export const Back: FC<{ href: string; children: ReactNode }> = ({ href, children }) => (
  <Link className="blk" href={href}>
    <Icon name="left" />
    {children}
  </Link>
);
export const Section: FC<{ title: string; href?: string; more?: string; children: ReactNode; end?: ReactNode }> = ({ title, href, more, children, end }) => (
  <section>
    <div className="kpl">
      <h2>{title}</h2>
      {href && (
        <Link className="lk" href={href}>
          {more}
        </Link>
      )}
      {end}
    </div>
    {children}
  </section>
);

interface NumberTileProps {
  color: string;
  children: ReactNode;
  caption?: string;
  /** `md` is pale with a colour, `md1` pale and small. */
  look?: '' | 'md' | 'md1';
}
export const NumberTile: FC<NumberTileProps> = ({ color, children, caption, look = '' }) => (
  <span className={`ppn ${look}`} style={tint(color)}>
    {caption && <small>{caption}</small>}
    <b>{children}</b>
  </span>
);
interface RowProps {
  tile: ReactNode;
  title: string;
  sub?: ReactNode;
  end?: ReactNode;
  strong?: boolean;
  onClick?: () => void;
  href?: string;
}
export const Row: FC<RowProps> = ({ tile, title, sub, end, strong, onClick, href }) => {
  const inside = (
    <>
      {tile}
      <span>
        <b>
          <Line>{title}</Line>
        </b>
        <small>{sub}</small>
      </span>
      {end ? <em className={strong ? 'm' : ''}>{end}</em> : <Icon name="right" />}
    </>
  );
  return href ? (
    <Link className="brs" href={href}>
      {inside}
    </Link>
  ) : (
    <button type="button" className="brs" onClick={onClick}>
      {inside}
    </button>
  );
};

export interface TabItem {
  href: string;
  label: string;
  count?: number;
  on: boolean;
}
export const Tabs: FC<{ items: TabItem[]; label: string }> = ({ items, label }) => (
  <nav className="tab" aria-label={label}>
    {items.map((t) => (
      <Link key={t.href} href={t.href} scroll={false} aria-current={t.on ? 'page' : undefined}>
        {t.label}
        {t.count ? <span> {t.count}</span> : null}
      </Link>
    ))}
  </nav>
);
interface FilterProps<T extends string> {
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
  label?: string;
}
export const Filter = <T extends string>({ options, value, onChange, label = 'Saring' }: FilterProps<T>) => (
  <div className="srg" role="group" aria-label={label}>
    {options.map(([key, name]) => (
      <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
        {name}
      </button>
    ))}
  </div>
);
export const SearchBox: FC<{ value: string; onChange: (value: string) => void; label: string }> = ({ value, onChange, label }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  return (
    <label className="cr">
      <Icon name="search" />
      <input ref={ref} type="text" inputMode="search" enterKeyHint="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
};
export const Empty: FC<{ board: BoardSpec; color: string; title: string; children: ReactNode; action?: ReactNode }> = ({ board, color, title, children, action }) => (
  <section className="ksg" style={tint(color)}>
    <div className="ksp">
      <Board spec={board} color={color} cell={[8, 6]} />
    </div>
    <div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  </section>
);

/** Long lists show five rows at a time. Returns the rows and the pager to put below them. */
/** How many rows of one height fit in a box, so a list never needs to scroll. */
export function useRowsThatFit(height: number, least = 3): [(node: HTMLElement | null) => void, number] {
  const [rows, setRows] = useState(6);
  const watcher = useRef<ResizeObserver | null>(null);
  const box = useCallback(
    (node: HTMLElement | null) => {
      watcher.current?.disconnect();
      if (!node) return;
      watcher.current = new ResizeObserver(() => setRows(Math.max(least, Math.floor((node.clientHeight + 2) / height))));
      watcher.current.observe(node);
    },
    [height, least]
  );
  return [box, rows];
}
export function usePages<T>(items: T[], size = 5, first = 0): [T[], ReactNode] {
  const [page, setPage] = useState(first);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const at = Math.min(page, pages - 1);
  const pager =
    pages < 2 ? null : (
      <div className="pgr">
        <button type="button" aria-label="Sebelumnya" disabled={!at} onClick={() => setPage(at - 1)}>
          <Icon name="left" />
        </button>
        <span>
          {at + 1} dari {pages}
        </span>
        <button type="button" aria-label="Berikutnya" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
          <Icon name="right" />
        </button>
      </div>
    );
  return [items.slice(at * size, (at + 1) * size), pager];
}

interface MaterialTileProps {
  material: Material;
  href?: string;
  onClick?: () => void;
  big?: boolean;
  caption?: string;
  /** Share with colour. Defaults to what this person has read. */
  fill?: number;
}
export const MaterialTile: FC<MaterialTileProps> = ({ material: m, href, onClick, big, caption, fill }) => {
  const board = useRef<BoardHandle>(null);
  const share = fill ?? (m.sections ? m.read / m.sections : 0);
  const color = materialColor(m);
  const status = caption ?? (share >= 1 ? 'Selesai' : m.read ? `${m.read} dari ${m.sections} dibaca` : `${m.minutes} menit`);
  const inside = (
    <>
      <Board ref={board} spec={coverOf(m)} color={color} fill={share} cell={big ? [7, 5] : [5.5, 4]} />
      <span>
        <b>
          <Line>{m.title}</Line>
        </b>
        <small>{status}</small>
        {big && <em className="btn">{share ? 'Lanjutkan' : 'Mulai'}</em>}
      </span>
    </>
  );
  const props = {
    className: `ubin ${share >= 1 ? 'w' : ''} ${big ? 'bs' : ''}`,
    style: tint(color),
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === 'mouse' && board.current?.preview(true, e),
    onPointerLeave: (e: React.PointerEvent) => e.pointerType === 'mouse' && board.current?.preview(false, e),
  };
  return href ? (
    <Link {...props} href={href}>
      {inside}
    </Link>
  ) : (
    <button {...props} type="button" onClick={onClick}>
      {inside}
    </button>
  );
};
/** Columns, and how many of them the first tile takes, so every row ends at the same edge. */
export function rowsOf(n: number, most = 4): React.CSSProperties {
  const columns = n <= most ? Math.max(1, n) : Math.ceil(n / 2);
  return { '--c': columns, '--s': 1 + ((columns - (n % columns)) % columns) } as React.CSSProperties;
}
/** Tiles that fill whole rows, one screen at a time. */
export const TileGrid: FC<{ children: ReactNode[] }> = ({ children }) => {
  const [tiles, pager] = usePages(children, usePhone() ? 6 : 8);
  return (
    <>
      <div className="dinding ks" style={rowsOf(tiles.length)}>
        {tiles}
      </div>
      {pager}
    </>
  );
};

export type CodeState = 'typing' | 'wrong' | 'ok' | 'known';
interface CodeInputProps {
  /** Boxes to show. Older, longer codes add boxes while typing. */
  size: number;
  value: string;
  state: CodeState;
  onChange: (value: string) => void;
  label: string;
  /** Id of the line below that says what is going on. */
  hintId: string;
  autoFocus?: boolean;
  /** The longest code there is. */
  most?: number;
  color?: string;
}
/** Every letter that is typed becomes a small dot board. */
export const CodeInput: FC<CodeInputProps> = ({ size, value, state, onChange, label, hintId, autoFocus, most = 10, color = 'ungu' }) => {
  const boxes = Math.max(size, value.length);
  const specs = useMemo(() => Array.from({ length: boxes }, (_, i) => text(value[i] ?? '')), [boxes, value]);
  return (
    <div className={`kt k${size}`} style={{ '--n': boxes } as React.CSSProperties}>
      {specs.map((spec, i) => (
        <div key={i} className={`sl ${i === Math.min(boxes - 1, value.length) && value.length < boxes ? 'kini' : ''}`}>
          <Board spec={spec} color={!value[i] ? 'polos' : state === 'wrong' ? 'merah' : color} cell={[8, 5.5]} quick />
        </div>
      ))}
      <input
        type="text"
        aria-label={label}
        aria-describedby={hintId}
        maxLength={most + 4}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) =>
          onChange(
            e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, most)
          )
        }
      />
    </div>
  );
};
export const codeClass = (state: CodeState) => ({ typing: 'k-isi', wrong: 'k-salah', ok: 'k-ok', known: 'k-sudah' })[state];

const INITIAL = /^(Pak|Bu|Miss|Mr|Mrs|Dr|Drs|Dra|Ibu|Bapak)\.? /i;
export const initials = (name: string) =>
  name
    .replace(INITIAL, '')
    .split(/\s+/)
    .map((x) => x[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
export const Avatar: FC<{ name: string; photo?: string | null; color?: string; teacher?: boolean }> = ({ name, photo, color, teacher }) => {
  const [broken, setBroken] = useState(false);
  return (
    <i className={`ava ${teacher ? 'g' : ''}`} style={tint(color ?? colorOf('', name).replace('kuning', 'biru'))} aria-hidden="true">
      {photo && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        initials(name)
      )}
    </i>
  );
};
/** Someone's picture, or their initials, drawn in dots. */
export const FaceBoard: FC<{ me: { name: string; photo?: string | null }; color: string }> = ({ me, color }) => (
  <div className="wjh" style={tint(color)}>
    <Board spec={me.photo ? { kind: 'photo', url: me.photo } : text(initials(me.name))} color={color} cell={[8, 6]} />
  </div>
);
export const Facts: FC<{ items: Array<[string, ReactNode] | null | false> }> = ({ items }) => <dl className="akn">{items.flatMap((item) => (item ? [<dt key={`${item[0]}t`}>{item[0]}</dt>, <dd key={`${item[0]}d`}>{item[1]}</dd>] : []))}</dl>;
export const Field: FC<{ label: string; hint?: ReactNode; children: (id: string) => ReactNode }> = ({ label, hint, children }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small>{hint}</small>}
    </div>
  );
};
export function useCopy() {
  const { toast } = useSheet();
  return (value: string, done: string) => {
    navigator.clipboard?.writeText(value).then(
      () => toast(done),
      () => toast(`Belum bisa menyalin otomatis. Salin sendiri: ${value}`)
    );
  };
}
export function downloadCsv(name: string, rows: Array<Array<string | number | null | undefined>>) {
  // A leading apostrophe keeps a spreadsheet from running a name such as "=1+1" as a formula.
  const cell = (v: string | number | null | undefined) => {
    const raw = v === null || v === undefined ? '' : String(v);
    const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  saveFile(`${name}.csv`, `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\r\n')}`, 'text/csv;charset=utf-8');
}
export function saveFile(name: string, content: string, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name.replace(/[\\/:*?"<>|]+/g, ' ');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
export type { IconName };
