'use client';

import { FC, useMemo, useState } from 'react';
import { TAXONOMY_LEVEL_LABELS, TAXONOMY_LEVEL_ORDER, type TaxonomyLevel } from '@/types/taxonomy';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { AddButton, SearchBox } from '@/features/classroom/ui/kit';
import { Icon } from '@/features/classroom/ui/icons';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import type { LessonNode } from '../TopicField';
import { count } from '../format';
import { Bar, Field, FormSheet, has, IconButton, Loading, Nothing, Page, Pager, Part, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';

const URL = '/api/admin/taxonomy';

/** One whole branch, to show what belongs at every level. */
const EXAMPLE: Record<TaxonomyLevel, [name: string, about: string, says: string]> = {
  subject: ['Kimia', 'Ilmu tentang zat, susunannya, dan perubahannya', 'Nama pelajarannya, seperti di rapor.'],
  curriculum: ['Kurikulum Merdeka', 'Capaian pembelajaran fase E dan F', 'Kurikulum yang dipakai sekolah.'],
  grade: ['Kelas XI', 'Fase F', 'Kelas atau fase.'],
  unit: ['Stoikiometri', 'Perhitungan dalam reaksi kimia', 'Bab besar di buku pelajaran.'],
  topic: ['Konsep mol', 'Hubungan mol, massa, dan jumlah partikel', 'Satu pokok bahasan, kira-kira satu minggu.'],
  subtopic: ['Bilangan Avogadro', 'Mengubah mol menjadi jumlah partikel dan sebaliknya', 'Satu pertemuan atau satu bagian materi.'],
  learning_objective: ['Menghitung jumlah partikel dari mol', 'Siswa memakai N = n × 6,02 × 10²³', 'Yang bisa dilakukan siswa setelah belajar. Mulai dengan kata kerja.'],
};

const NodeForm: FC<{ node?: LessonNode; level: TaxonomyLevel; parent: LessonNode | null; onDone: () => Promise<unknown> }> = ({ node, level, parent, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [name, setName] = useState(node?.name ?? '');
  const [description, setDescription] = useState(node?.description ?? '');
  const what = TAXONOMY_LEVEL_LABELS[level].toLowerCase();
  const [sample, about, says] = EXAMPLE[level];
  return (
    <FormSheet
      title={node ? `Ubah ${what}` : `Tambah ${what}`}
      save={node ? 'Simpan perubahan' : `Tambah ${what}`}
      disabled={!name.trim()}
      onSave={async () => {
        await call(node ? `${URL}/${node.id}` : URL, node ? { method: 'PATCH', body: { name, description } } : { method: 'POST', body: { name, description, level, parentId: parent?.id ?? null } });
        await onDone();
        toast(node ? 'Perubahan disimpan' : `${name.trim()} ditambahkan`);
      }}
    >
      {parent && !node && <p className="p">Di dalam {parent.name}.</p>}
      <Field label="Nama" hint={says}>
        {(id) => <input id={id} type="text" autoFocus maxLength={120} placeholder={`Misalnya: ${sample}`} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Keterangan" hint="Boleh kosong.">
        {(id) => <input id={id} type="text" maxLength={300} placeholder={`Misalnya: ${about}`} value={description} onChange={(e) => setDescription(e.target.value)} />}
      </Field>
    </FormSheet>
  );
};

const PAGE = 5;
interface BranchProps {
  parent: string | null;
  kids: Map<string | null, LessonNode[]>;
  open: Set<string>;
  onToggle: (id: string) => void;
  onAdd: (parent: LessonNode) => void;
  onEdit: (n: LessonNode) => void;
  onArchive: (n: LessonNode) => void;
}
/** Everything inside one node, five at a time, each openable in its place. */
const Branch: FC<BranchProps> = ({ parent, kids, open, onToggle, onAdd, onEdit, onArchive }) => {
  const list = kids.get(parent) ?? [];
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages - 1);
  return (
    <ul>
      {list.slice(at * PAGE, at * PAGE + PAGE).map((n) => {
        const inside = kids.get(n.id)?.length ?? 0;
        const wide = open.has(n.id);
        const next = TAXONOMY_LEVEL_ORDER[TAXONOMY_LEVEL_ORDER.indexOf(n.level) + 1];
        return (
          <li key={n.id} className={`l-${TAXONOMY_LEVEL_ORDER.indexOf(n.level) + 1}`}>
            <div className="row">
              <button type="button" className="t-open" aria-expanded={inside ? wide : undefined} onClick={() => (inside ? onToggle(n.id) : onEdit(n))}>
                {inside ? <Icon name={wide ? 'down' : 'right'} /> : <i aria-hidden="true" />}
                <span>
                  <b>{n.name}</b>
                  {n.description && <small>{n.description}</small>}
                </span>
              </button>
              <span className="t-level">{TAXONOMY_LEVEL_LABELS[n.level]}</span>
              <span className="t-n">{next ? (inside ? `${count(inside)} ${TAXONOMY_LEVEL_LABELS[next].toLowerCase()}` : 'Belum ada isi') : ''}</span>
              <span className="t-acts">
                {next && <IconButton icon="add" label={`Tambah ${TAXONOMY_LEVEL_LABELS[next].toLowerCase()} di ${n.name}`} onClick={() => onAdd(n)} />}
                <IconButton icon="edit" label={`Ubah ${n.name}`} onClick={() => onEdit(n)} />
                <IconButton icon="trash" danger label={`Arsipkan ${n.name}`} onClick={() => onArchive(n)} />
              </span>
            </div>
            {wide && inside > 0 && <Branch parent={n.id} {...{ kids, open, onToggle, onAdd, onEdit, onArchive }} />}
          </li>
        );
      })}
      {pages > 1 && (
        <li className="t-more">
          <Pager at={at} pages={pages} onGo={setPage}>
            {at * PAGE + 1} sampai {Math.min(list.length, at * PAGE + PAGE)} dari {count(list.length)}
          </Pager>
        </li>
      )}
    </ul>
  );
};

/** The seven levels with one real branch, so it is clear what to type where. */
const Levels: FC<{ counts?: Record<string, number> }> = ({ counts }) => (
  <ol className="t-levels">
    {TAXONOMY_LEVEL_ORDER.map((l, i) => (
      <li key={l} className={`l-${i + 1}`}>
        <b>{TAXONOMY_LEVEL_LABELS[l]}</b>
        {counts && <em>{count(counts[l] ?? 0)}</em>}
        <span>{EXAMPLE[l][0]}</span>
        <small>{EXAMPLE[l][2]}</small>
      </li>
    ))}
  </ol>
);

export const Lessons: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ nodes: LessonNode[] }>(URL);
  const { open: show, toast } = useSheet();
  const { call, act } = useAdmin();
  const ask = useAsk();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const nodes = useMemo(() => data?.nodes ?? [], [data]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const kids = useMemo(() => {
    const map = new Map<string | null, LessonNode[]>();
    nodes.forEach((n) => map.set(n.parentId, [...(map.get(n.parentId) ?? []), n]));
    return map;
  }, [nodes]);
  const counts = useMemo(() => nodes.reduce<Record<string, number>>((s, n) => ({ ...s, [n.level]: (s[n.level] ?? 0) + 1 }), {}), [nodes]);
  // Opens down to the units, where the work usually is.
  const wide = open ?? new Set(nodes.filter((n) => TAXONOMY_LEVEL_ORDER.indexOf(n.level) < 3).map((n) => n.id));
  const rows = nodes.filter((n) => has(query, n.name, n.description));
  const form = (level: TaxonomyLevel, parent: LessonNode | null, node?: LessonNode) =>
    show(
      <NodeForm
        node={node}
        level={level}
        parent={parent}
        onDone={async () => {
          if (parent) setOpen(new Set(wide).add(parent.id));
          await mutate();
        }}
      />,
      'kcl'
    );
  const edit = (n: LessonNode) => form(n.level, null, n);
  const archive = async (n: LessonNode) => {
    if (!(await ask({ title: `Arsipkan ${n.name}?`, body: 'Tidak muncul lagi sebagai pilihan. Materi dan soal yang sudah memakainya tidak berubah.', yes: 'Arsipkan', danger: true }))) return;
    await act(() => call(`${URL}/${n.id}`, { method: 'PATCH', body: { status: 'archived' } }), `${n.name} diarsipkan`);
    await mutate();
  };
  /** Makes the example branch, for the admin to rename. */
  const start = async () => {
    setBusy(true);
    await act(async () => {
      let parentId: string | null = null;
      for (const level of TAXONOMY_LEVEL_ORDER) {
        const [name, description] = EXAMPLE[level];
        const made: { node?: { id: string }; id?: string } = await call(URL, { method: 'POST', body: { name, description, level, parentId } });
        parentId = made.node?.id ?? made.id ?? null;
      }
      toast('Contoh dibuat. Ubah namanya sesuai sekolahmu.');
    });
    await mutate();
    setBusy(false);
  };
  const add = <AddButton onClick={() => form('subject', null)}>Tambah mata pelajaran</AddButton>;
  return (
    <Page
      title="Struktur pelajaran"
      about="Susunan dari mata pelajaran sampai tujuan belajar. Materi, soal, kelas, dan statistik dikelompokkan dengan susunan ini."
      actions={add}
      facts={
        nodes.length > 0 && [
          { label: 'Mata pelajaran', value: count(counts.subject ?? 0) },
          { label: 'Unit', value: count(counts.unit ?? 0) },
          { label: 'Topik', value: count(counts.topic ?? 0), note: `${count(counts.subtopic ?? 0)} subtopik` },
          { label: 'Tujuan pembelajaran', value: count(counts.learning_objective ?? 0) },
        ]
      }
    >
      {!data ? (
        error ? (
          <Trouble onRetry={() => void mutate()} />
        ) : (
          <Loading />
        )
      ) : !nodes.length ? (
        <Part title="Isinya seperti ini" about="Satu cabang lengkap, dari yang paling besar sampai yang paling kecil. Kamu tidak harus memakai semua tingkat.">
          <Levels />
          <div className="a-acts a-gaptop">
            <button type="button" className="btn kc1" disabled={busy} onClick={() => void start()}>
              {busy ? 'Membuat contoh' : 'Buat dari contoh ini'}
            </button>
            <button type="button" className="btn l kc1" onClick={() => form('subject', null)}>
              Mulai dari kosong
            </button>
          </div>
        </Part>
      ) : (
        <div className="t-room">
          <section className="a-panel">
            <Bar>
              <SearchBox value={query} onChange={setQuery} label="Cari di semua tingkat" />
              <TextButton onClick={() => setOpen(new Set(nodes.map((n) => n.id)))}>Buka semua</TextButton>
              <TextButton onClick={() => setOpen(new Set())}>Tutup semua</TextButton>
            </Bar>
            {query ? (
              <Table
                label="Hasil pencarian"
                rows={rows}
                id={(n) => n.id}
                onOpen={edit}
                empty={<Nothing title="Tidak ada yang cocok" />}
                columns={[
                  {
                    key: 'nama',
                    label: 'Nama',
                    wide: true,
                    sort: (n) => n.name,
                    cell: (n) => (
                      <Two
                        sub={n.ancestorIds
                          .map((x) => byId.get(x)?.name)
                          .filter(Boolean)
                          .join(', ')}
                      >
                        {n.name}
                      </Two>
                    ),
                  },
                  { key: 'tingkat', label: 'Tingkat', cell: (n) => TAXONOMY_LEVEL_LABELS[n.level] },
                ]}
              />
            ) : (
              <div className="t-tree">
                <Branch
                  parent={null}
                  kids={kids}
                  open={wide}
                  onToggle={(id) => {
                    const now = new Set(wide);
                    if (!now.delete(id)) now.add(id);
                    setOpen(now);
                  }}
                  onAdd={(p) => form(TAXONOMY_LEVEL_ORDER[TAXONOMY_LEVEL_ORDER.indexOf(p.level) + 1], p)}
                  onEdit={edit}
                  onArchive={(n) => void archive(n)}
                />
              </div>
            )}
          </section>
          <Part title="Tujuh tingkat" about="Contoh isi tiap tingkat.">
            <Levels counts={counts} />
          </Part>
        </div>
      )}
    </Page>
  );
};
