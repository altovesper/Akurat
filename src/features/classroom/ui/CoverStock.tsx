'use client';

import { FC, ReactNode, useMemo, useState } from 'react';
import { COVERS, SUBJECTS, coverUrl, suggestCovers, type Cover } from './covers';
import { Filter, usePages, usePhone } from './kit';

/** Ready-made pictures, the ones that fit the title or subject first. */
export const CoverStock: FC<{ about: string; value: string; onPick: (cover: Cover) => void; children?: ReactNode }> = ({ about, value, onPick, children }) => {
  const phone = usePhone();
  const [subject, setSubject] = useState('');
  const list = useMemo(() => (subject ? COVERS.filter((x) => x.subject === subject) : suggestCovers(about)), [subject, about]);
  const [rows, pager] = usePages(list, phone ? 4 : 6);
  return (
    <div className="stk">
      <Filter label="Mata pelajaran sampul" value={subject} onChange={setSubject} options={[['', 'Cocok'], ...SUBJECTS.map((s): [string, string] => [s, s])]} />
      <div className="stk-kisi">
        {rows.map((c) => (
          <button key={c.id} type="button" aria-pressed={value === c.id || value === coverUrl(c.id)} onClick={() => onPick(c)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverUrl(c.id)} alt="" loading="lazy" />
            {c.name}
          </button>
        ))}
      </div>
      <div className="stk-kaki">
        {pager}
        {children}
      </div>
    </div>
  );
};
