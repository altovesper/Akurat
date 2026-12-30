'use client';

import { FC, useState } from 'react';
import { useRoom } from '../data';
import { readShare } from '../lookup';
import { Page } from '../shell/Page';
import type { Material } from '../types';
import { Filter, Head, MaterialTile, SearchBox } from '../ui/kit';
import { Shelves } from '../ui/Shelves';
import { readable } from './Home';

/** Groups that keep the order of the list. */
export function groupBy<T>(items: T[], key: (item: T) => string): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return Array.from(groups);
}
/** Subjects when there are several, then modules, then topics. */
export function shelves<T extends { subject: string; module: string; topic?: string }>(items: T[]): { names: string[]; of: (item: T) => string } {
  const subjects = Array.from(new Set(items.map((x) => x.subject)));
  if (subjects.length > 1) return { names: subjects, of: (x) => x.subject };
  const modules = Array.from(new Set(items.map((x) => x.module)));
  if (modules.length > 1 || !items[0]?.topic) return { names: modules, of: (x) => x.module };
  // One module: its topics help only when they hold more than one reading.
  const topics = Array.from(new Set(items.map((x) => x.topic!)));
  return { names: topics.length < items.length ? topics : [], of: (x) => x.topic! };
}

export const StudentMaterials: FC = () => {
  const room = useRoom();
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState('');
  const all = readable(room);
  const { names, of } = shelves(all);
  const q = query.toLowerCase().trim();
  const found = all.filter((m) => (!shelf || of(m) === shelf) && (!q || `${m.title} ${m.topic} ${m.module} ${m.subject}`.toLowerCase().includes(q)));
  const done = all.filter((m) => readShare(m) >= 1).length;
  return (
    <Page title="Materi" scene="materials">
      <Head title="Materi" end={<SearchBox value={query} onChange={setQuery} label="Cari materi" />}>
        {done ? `${done} dari ${all.length} sudah selesai kamu baca. Yang berwarna sudah kamu baca, yang titik-titik belum.` : `${all.length} bacaan. Setiap bagian yang kamu baca mewarnai ubinnya.`}
      </Head>
      {names.length > 1 && <Filter value={shelf} onChange={setShelf} options={[['', 'Semua'], ...names.map((n) => [n, n] as const)]} />}
      <Shelves
        key={shelf}
        groups={names.length > 1 ? groupBy(found, of) : found.length ? [['', found]] : []}
        about={(items) => {
          const read = items.filter((m) => readShare(m) >= 1).length;
          return read ? `${read} dari ${items.length} selesai` : `${items.length} bacaan`;
        }}
        tile={(m) => <MaterialTile material={m} href={`/materi/${m.id}`} />}
        onMore={shelf || q || names.length < 2 ? undefined : setShelf}
      />
      {!found.length && <p className="p">{q ? `Tidak ada materi dengan kata “${query}”.` : 'Belum ada materi yang bisa dibaca.'}</p>}
    </Page>
  );
};
