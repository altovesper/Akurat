'use client';

import { FC, useMemo, useState } from 'react';
import type { ContentTaxonomy } from '@/types/taxonomy';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { AddButton, SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { count, day, millis } from '../format';
import { TopicField } from '../TopicField';
import { Bar, Choice, Field, FormSheet, has, IconButton, Loading, Nothing, Page, State, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';
import type { UserRow } from './Users';

export interface ClassRow {
  id: string;
  name: string;
  teacherId: string;
  teacherName: string;
  studentIds: string[];
  joinCode: string;
  studentCount: number;
  createdAt: string | null;
  subject?: string;
  status?: 'active' | 'archived';
  taxonomy?: ContentTaxonomy | null;
}
export const SCHOOL_SIDE = '/api/admin/ujian';

const ClassForm: FC<{ item?: ClassRow; users: UserRow[]; onDone: () => void }> = ({ item, users, onDone }) => {
  const { call, act } = useAdmin();
  const { toast, close } = useSheet();
  const ask = useAsk();
  const copy = useCopy();
  const [name, setName] = useState(item?.name ?? '');
  const [teacherId, setTeacher] = useState(item?.teacherId ?? '');
  const [status, setStatus] = useState(item?.status ?? 'active');
  const [taxonomy, setTaxonomy] = useState<ContentTaxonomy>(item?.taxonomy ?? {});
  const students = (item?.studentIds ?? []).map((id) => users.find((u) => u.uid === id)?.displayName ?? 'Akun sudah dihapus').sort((a, b) => a.localeCompare(b, 'id'));
  const remove = async () => {
    if (!item || !(await ask({ title: `Hapus kelas ${item.name}?`, body: 'Kelas yang masih kosong dihapus. Kelas yang sudah punya siswa atau tugas diarsipkan supaya nilainya tidak hilang.', yes: 'Hapus kelas', danger: true }))) return;
    if (await act(() => call(`${SCHOOL_SIDE}?collection=classes&id=${item.id}`, { method: 'DELETE' }), 'Kelas tidak aktif lagi')) {
      close();
      onDone();
    }
  };
  return (
    <FormSheet
      title={item ? item.name : 'Buat kelas'}
      save={item ? 'Simpan perubahan' : 'Buat kelas'}
      disabled={!name.trim() || !teacherId}
      extra={
        item && (
          <TextButton danger onClick={() => void remove()}>
            Hapus kelas
          </TextButton>
        )
      }
      onSave={async () => {
        const data = { name: name.trim(), teacherId, status, taxonomy, subject: taxonomy.subject?.name ?? item?.subject ?? '' };
        await call(SCHOOL_SIDE, { method: item ? 'PATCH' : 'POST', body: item ? { collection: 'classes', id: item.id, data } : { collection: 'classes', data } });
        toast(item ? 'Kelas diperbarui' : 'Kelas dibuat');
        onDone();
      }}
    >
      {item && (
        <div className="a-code">
          <div>
            <small>Kode untuk siswa</small>
            <b>{item.joinCode}</b>
          </div>
          <button type="button" className="btn l kc1" onClick={() => copy(item.joinCode, 'Kode disalin')}>
            Salin
          </button>
        </div>
      )}
      <Field label="Nama kelas">{(id) => <input id={id} type="text" maxLength={100} autoFocus={!item} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field half label="Guru">
        {(id) => (
          <select id={id} value={teacherId} onChange={(e) => setTeacher(e.target.value)}>
            <option value="">Pilih guru</option>
            {users
              .filter((u) => u.role === 'teacher' || u.uid === teacherId)
              .map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.displayName}
                </option>
              ))}
          </select>
        )}
      </Field>
      <Field half label="Status">
        {(id) => (
          <select id={id} value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'archived')}>
            <option value="active">Berjalan</option>
            <option value="archived">Diarsipkan</option>
          </select>
        )}
      </Field>
      <TopicField value={taxonomy} onChange={setTaxonomy} />
      {item && (
        <details className="a-more">
          <summary>{count(students.length)} siswa di kelas ini</summary>
          {students.length ? (
            <ul className="a-names">
              {students.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="p">Belum ada. Siswa bergabung dengan kode di atas.</p>
          )}
        </details>
      )}
    </FormSheet>
  );
};

export const Classes: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ classes: ClassRow[] }>(SCHOOL_SIDE, { refreshInterval: 30_000 });
  const { data: people } = useAuthSWR<{ users: UserRow[] }>('/api/admin/users', { refreshInterval: 0 });
  const { open } = useSheet();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'active' | 'archived' | 'all'>('active');
  const classes = useMemo(() => data?.classes ?? [], [data]);
  const is = (c: ClassRow, s: typeof state) => s === 'all' || (c.status ?? 'active') === s;
  const rows = useMemo(() => classes.filter((c) => is(c, state) && has(query, c.name, c.teacherName, c.joinCode)), [classes, state, query]);
  const form = (item?: ClassRow) => open(<ClassForm item={item} users={people?.users ?? []} onDone={() => void mutate()} />, 'sdg');
  const active = classes.filter((c) => is(c, 'active'));
  const empty = active.filter((c) => !c.studentCount).length;
  return (
    <Page
      title="Kelas"
      about="Semua kelas dari semua sekolah: siapa gurunya, berapa siswanya, dan kode bergabungnya."
      facts={
        data && [
          { label: 'Kelas berjalan', value: count(active.length) },
          { label: 'Siswa per kelas', value: count(Math.round(active.reduce((n, c) => n + c.studentCount, 0) / Math.max(1, active.length))), note: 'rata-rata' },
          { label: 'Kelas kosong', value: count(empty), tone: empty ? 'warn' : undefined, note: empty ? 'belum ada siswa yang bergabung' : 'semua sudah berisi' },
          { label: 'Diarsipkan', value: count(classes.length - active.length) },
        ]
      }
      actions={<AddButton onClick={() => form()}>Buat kelas</AddButton>}
    >
      {!data ? (
        error ? (
          <Trouble onRetry={() => void mutate()} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <Bar>
            <SearchBox value={query} onChange={setQuery} label="Cari kelas, guru, atau kode" />
            <Choice
              label="Status"
              value={state}
              onChange={(v) => setState(v)}
              options={[
                ['active', 'Berjalan', active.length],
                ['archived', 'Diarsipkan', classes.length - active.length],
                ['all', 'Semua', classes.length],
              ]}
            />
          </Bar>
          <Table
            key={state}
            label="Daftar kelas"
            rows={rows}
            id={(c) => c.id}
            onOpen={form}
            empty={<Nothing title={query ? 'Tidak ada kelas yang cocok' : 'Belum ada kelas di sini'} />}
            columns={[
              { key: 'nama', label: 'Kelas', wide: true, sort: (c) => c.name, cell: (c) => <Two sub={c.taxonomy?.subject?.name ?? c.subject}>{c.name}</Two> },
              { key: 'guru', label: 'Guru', sort: (c) => c.teacherName, cell: (c) => c.teacherName },
              { key: 'kode', label: 'Kode siswa', cell: (c) => (c.status === 'archived' ? <State>Diarsipkan</State> : <span className="a-mono">{c.joinCode}</span>) },
              { key: 'siswa', label: 'Siswa', align: 'right', sort: (c) => c.studentCount, cell: (c) => (c.studentCount ? count(c.studentCount) : <State tone="wait">Kosong</State>) },
              { key: 'dibuat', label: 'Dibuat', align: 'right', extra: true, sort: (c) => millis(c.createdAt), cell: (c) => day(c.createdAt) },
            ]}
            actions={(c) => c.status !== 'archived' && <IconButton icon="copy" label={`Salin kode ${c.name}`} onClick={() => copy(c.joinCode, 'Kode disalin')} />}
          />
        </>
      )}
    </Page>
  );
};
