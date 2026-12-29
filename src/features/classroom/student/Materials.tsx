'use client';

import { FC, useState } from 'react';
import { useRoom } from '../data';
import { readShare } from '../lookup';
import { Page } from '../shell/Page';
import type { Material } from '../types';
import { Filter, Head, MaterialTile, SearchBox } from '../ui/kit';
import { readable } from './Home';

/** Groups that keep the order of the list. */
export function groupBy<T>(items: T[], key: (item: T) => string): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return Array.from(groups);
}
/** Subjects when there are several, otherwise the modules of the only subject. */
export function shelves<T extends { subject: string; module: string }>(items: T[]): { names: string[]; of: (item: T) => string } {
  const subjects = Array.from(new Set(items.map((x) => x.subject)));
  if (subjects.length > 1) return { names: subjects, of: (x) => x.subject };
  return { names: Array.from(new Set(items.map((x) => x.module))), of: (x) => x.module };
}

export const StudentMaterials: FC = () => {
  const room = useRoom();
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState('');
  const [size, setSize] = useState(8);
  const all = readable(room);
  const { names, of } = shelves(all);
  const q = query.toLowerCase().trim();
  const found = all.filter((m) => (!shelf || of(m) === shelf) && (!q || `${m.title} ${m.topic} ${m.module} ${m.subject}`.toLowerCase().includes(q)));
  const groups = groupBy<Material>(found, (m) => m.topic);
  const done = all.filter((m) => readShare(m) >= 1).length;
  return (
    <Page title="Materi" scene="materials">
      <Head title="Materi" end={<SearchBox value={query} onChange={setQuery} label="Cari materi" />}>
        {done ? `${done} dari ${all.length} sudah selesai kamu baca. Yang berwarna sudah kamu baca, yang titik-titik belum.` : `${all.length} bacaan. Setiap bagian yang kamu baca mewarnai ubinnya.`}
      </Head>
      {names.length > 1 && (
        <Filter
          value={shelf}
          onChange={(v) => {
            setShelf(v);
            setSize(8);
          }}
          options={[['', 'Semua'], ...names.map((n) => [n, n] as const)]}
        />
      )}
      <div id="dnd">
        {groups.slice(0, size).map(([topic, list]) => {
          const read = list.filter((m) => readShare(m) >= 1).length;
          return (
            <section key={topic} className="grp" style={{ '--n': list.length } as React.CSSProperties}>
              <div className="top2">
                <h2>{topic}</h2>
                <p className="p">{read ? `${read} dari ${list.length} selesai` : list[0].module}</p>
              </div>
              <div className="dinding">
                {list.map((m) => (
                  <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} />
                ))}
              </div>
            </section>
          );
        })}
        {groups.length > size && (
          <div className="tlb">
            <button type="button" className="btn l" onClick={() => setSize(size + 8)}>
              Tampilkan {groups.length - size} topik lagi
            </button>
          </div>
        )}
        {!groups.length && <p className="p">{q ? `Tidak ada materi dengan kata “${query}”.` : 'Belum ada materi yang bisa dibaca.'}</p>}
      </div>
    </Page>
  );
};
