'use client';

import { FC, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { TAXONOMY_LEVEL_LABELS, type ContentTaxonomy, type TaxonomyLevel } from '@/types/taxonomy';
import { TextButton } from './ui';
import { useAdmin } from './useAdmin';

export interface LessonNode {
  id: string;
  name: string;
  level: TaxonomyLevel;
  description: string;
  parentId: string | null;
  ancestorIds: string[];
  order: number;
  status: 'active' | 'archived';
}
type Level = Exclude<TaxonomyLevel, 'learning_objective'>;
const LEVELS: Level[] = ['subject', 'curriculum', 'grade', 'unit', 'topic', 'subtopic'];
const NEW = '+';

/** Where something belongs in the lesson structure. Only the next open level is offered, so it never looks like six empty boxes. */
export const TopicField: FC<{ value: ContentTaxonomy; onChange: (value: ContentTaxonomy) => void }> = ({ value, onChange }) => {
  const { data, mutate } = useAuthSWR<{ nodes: LessonNode[] }>('/api/admin/taxonomy');
  const { call, act } = useAdmin();
  const [adding, setAdding] = useState<Level | null>(null);
  const [name, setName] = useState('');
  const nodes = data?.nodes ?? [];
  const put = (level: Level, node?: { id: string; name: string }) => {
    const next = { ...value };
    LEVELS.slice(LEVELS.indexOf(level)).forEach((key) => delete next[key]);
    if (node) next[level] = { id: node.id, name: node.name };
    onChange(next);
  };
  const parentOf = (level: Level) => {
    const i = LEVELS.indexOf(level);
    return i ? (value[LEVELS[i - 1]]?.id ?? null) : null;
  };
  const add = async (level: Level) => {
    if (!name.trim()) return;
    await act(async () => {
      const { node } = await call<{ node: LessonNode }>('/api/admin/taxonomy', { method: 'POST', body: { name: name.trim(), level, parentId: parentOf(level) } });
      await mutate();
      put(level, node);
      setAdding(null);
      setName('');
    });
  };
  const open = LEVELS.filter((level, i) => i === 0 || value[LEVELS[i - 1]]);
  return (
    <fieldset className="a-topic">
      <legend>Letak di struktur pelajaran</legend>
      <div>
        {open.map((level) => (
          <label key={level}>
            <span>{TAXONOMY_LEVEL_LABELS[level]}</span>
            <select
              value={adding === level ? NEW : (value[level]?.id ?? '')}
              onChange={(e) => {
                setAdding(e.target.value === NEW ? level : null);
                if (e.target.value !== NEW)
                  put(
                    level,
                    nodes.find((n) => n.id === e.target.value)
                  );
              }}
            >
              <option value="">Tidak ditentukan</option>
              {nodes
                .filter((n) => n.level === level && n.parentId === parentOf(level))
                .map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              <option value={NEW}>Tambah baru</option>
            </select>
          </label>
        ))}
      </div>
      {adding && (
        <div className="a-inline">
          <input
            type="text"
            autoFocus
            aria-label={`Nama ${TAXONOMY_LEVEL_LABELS[adding].toLowerCase()} baru`}
            placeholder={`Nama ${TAXONOMY_LEVEL_LABELS[adding].toLowerCase()} baru`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void add(adding))}
          />
          <TextButton onClick={() => void add(adding)} disabled={!name.trim()}>
            Tambah
          </TextButton>
        </div>
      )}
      <small>Boleh dikosongkan. Dipakai untuk mengelompokkan materi, soal, dan statistik.</small>
    </fieldset>
  );
};
