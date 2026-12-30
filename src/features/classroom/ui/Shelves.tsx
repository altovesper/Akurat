'use client';

import { CSSProperties, FC, ReactNode } from 'react';
import type { Material } from '../types';
import { usePhone } from './kit';
import { spans, widths } from './rows';

/** Shown of one group while all groups are on the page. */
const MOST = 8;

interface ShelvesProps {
  groups: Array<[name: string, items: Material[]]>;
  /** Behind the name of a group, such as how much of it has been read. */
  about: (items: Material[]) => string;
  tile: (item: Material) => ReactNode;
  /** Opens one group. Left out while a single group is shown. */
  onMore?: (name: string) => void;
}
/** All readings on one page, group by group. Long readings are wide, so a row never looks like the one above it. */
export const Shelves: FC<ShelvesProps> = ({ groups, about, tile, onMore }) => {
  const columns = usePhone() ? 2 : 4;
  const shown = groups.map(([, items]) => (onMore ? items.slice(0, MOST) : items));
  const wide = widths(
    shown.map((items) => items.map((m) => m.minutes)),
    columns
  );
  return (
    <div className="rak" style={{ '--c': columns } as CSSProperties}>
      {groups.map(([name, items], g) => {
        const each = spans(
          shown[g].map((m) => m.minutes),
          wide[g]
        );
        return (
          <section key={name} style={{ '--w': wide[g] } as CSSProperties}>
            {name && (
              <header>
                <h2>{name}</h2>
                <p>{about(items)}</p>
                {items.length > shown[g].length && (
                  <button type="button" className="lk" onClick={() => onMore?.(name)}>
                    Lihat semua {items.length}
                  </button>
                )}
              </header>
            )}
            <div>
              {shown[g].map((m, i) => (
                <div key={m.id} className={each[i] > 1 ? 'lb' : undefined} style={{ '--w': each[i] } as CSSProperties}>
                  {tile(m)}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};
