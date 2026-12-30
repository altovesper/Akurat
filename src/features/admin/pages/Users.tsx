'use client';

import { FC, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { AddButton, Avatar, SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { DownloadSheet } from '../Download';
import { useAsk } from '../Confirm';
import { ago, count, day, decimal, millis } from '../format';
import { Bar, Choice, Field, FormSheet, has, IconButton, Loading, Nothing, Page, Pick, State, Switch, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';
import { ROLE } from '../words';

export interface UserRow {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string | null;
  role: 'student' | 'teacher' | 'admin';
  isActive: boolean;
  stats?: { totalLessons?: number; totalQuizzes?: number };
  profile?: Record<string, string>;
  createdAt?: string | null;
  lastLoginAt?: string | null;
  examSessions: number;
  examCompleted: number;
  examAvgScore: number;
  quizCount: number;
}
type Role = UserRow['role'];
const ROLES: Array<[Role, string]> = [
  ['student', 'Siswa'],
  ['teacher', 'Guru'],
  ['admin', 'Admin'],
];

export const Who: FC<{ name: string; email?: string; photo?: string | null }> = ({ name, email, photo }) => (
  <span className="a-who">
    <Avatar name={name || '?'} photo={photo} />
    <Two sub={email}>{name || 'Tanpa nama'}</Two>
  </span>
);

export const EditUser: FC<{ user: UserRow; onDone: () => void }> = ({ user, onDone }) => {
  const { call } = useAdmin();
  const { close, toast } = useSheet();
  const ask = useAsk();
  const copy = useCopy();
  const [name, setName] = useState(user.displayName);
  const [role, setRole] = useState<Role>(user.role);
  const [active, setActive] = useState(user.isActive);
  const [lessons, setLessons] = useState(String(user.stats?.totalLessons ?? 0));
  const [quizzes, setQuizzes] = useState(String(user.stats?.totalQuizzes ?? 0));
  const url = `/api/admin/users/${user.uid}`;
  const save = async () => {
    const changes: Record<string, unknown> = {};
    if (name.trim() !== user.displayName) changes.displayName = name.trim();
    if (role !== user.role) changes.role = role;
    if (active !== user.isActive) changes.isActive = active;
    if (Number(lessons) !== (user.stats?.totalLessons ?? 0) || Number(quizzes) !== (user.stats?.totalQuizzes ?? 0)) changes.stats = { ...user.stats, totalLessons: Number(lessons), totalQuizzes: Number(quizzes) };
    if (!Object.keys(changes).length) return;
    await call(url, { method: 'PATCH', body: changes });
    toast('Akun diperbarui');
    onDone();
  };
  const remove = async () => {
    if (!(await ask({ title: `Hapus akun ${user.displayName}?`, body: 'Akun dan profilnya hilang selamanya. Kalau hanya ingin menutup aksesnya, matikan akunnya saja.', yes: 'Hapus akun', danger: true }))) return;
    try {
      await call(url, { method: 'DELETE' });
      close();
      toast('Akun dihapus');
      onDone();
    } catch (error) {
      toast((error as Error).message);
    }
  };
  return (
    <FormSheet
      title={user.displayName || 'Tanpa nama'}
      save="Simpan perubahan"
      onSave={save}
      disabled={!name.trim()}
      extra={
        <TextButton danger onClick={() => void remove()}>
          Hapus akun
        </TextButton>
      }
    >
      <dl className="a-facts">
        <dt>Email</dt>
        <dd>
          {user.email}{' '}
          <button type="button" className="lk" onClick={() => copy(user.email, 'Email disalin')}>
            Salin
          </button>
        </dd>
        <dt>Terdaftar</dt>
        <dd>{day(user.createdAt)}</dd>
        <dt>Terakhir masuk</dt>
        <dd>{ago(user.lastLoginAt)}</dd>
        <dt>Ujian sekolah</dt>
        <dd>{user.examSessions ? `${count(user.examCompleted)} selesai dari ${count(user.examSessions)}, rata-rata ${decimal(user.examAvgScore)}` : 'Belum pernah'}</dd>
      </dl>
      <Field label="Nama">{(id) => <input id={id} type="text" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Peran" hint={role !== user.role ? 'Halaman yang bisa dibukanya langsung berubah.' : undefined}>
        {(id) => (
          <select id={id} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field half label="Pelajaran selesai">
        {(id) => <input id={id} type="number" min={0} value={lessons} onChange={(e) => setLessons(e.target.value)} />}
      </Field>
      <Field half label="Latihan selesai">
        {(id) => <input id={id} type="number" min={0} value={quizzes} onChange={(e) => setQuizzes(e.target.value)} />}
      </Field>
      <Switch label="Akun aktif" about="Akun yang dimatikan tidak bisa masuk. Datanya tetap ada." on={active} onChange={setActive} />
    </FormSheet>
  );
};

const CreateUser: FC<{ onDone: () => void }> = ({ onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [form, setForm] = useState({ displayName: '', email: '', password: '', role: 'student' as Role });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <FormSheet
      title="Buat akun"
      save="Buat akun"
      disabled={!form.displayName.trim() || !form.email.trim() || form.password.length < 8}
      onSave={async () => {
        await call('/api/admin/users', { method: 'POST', body: { ...form, displayName: form.displayName.trim(), email: form.email.trim() } });
        toast('Akun dibuat');
        onDone();
      }}
    >
      <Field label="Nama">{(id) => <input id={id} type="text" autoFocus maxLength={100} value={form.displayName} onChange={set('displayName')} />}</Field>
      <Field label="Email">{(id) => <input id={id} type="text" inputMode="email" autoComplete="off" value={form.email} onChange={set('email')} />}</Field>
      <Field label="Kata sandi sementara" hint="Minimal 8 huruf atau angka. Minta pemiliknya menggantinya setelah masuk.">
        {(id) => <input id={id} type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={set('password')} />}
      </Field>
      <Field label="Peran">
        {(id) => (
          <select id={id} value={form.role} onChange={set('role')}>
            {ROLES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
    </FormSheet>
  );
};

export const Users: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ users: UserRow[] }>('/api/admin/users', { dedupingInterval: 3000 });
  const { call, act } = useAdmin();
  const { open } = useSheet();
  const ask = useAsk();
  const params = useSearchParams();
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<Role | 'all'>((params.get('peran') as Role) || 'all');
  const [state, setState] = useState<'all' | 'on' | 'off'>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const refresh = () => void mutate();
  const users = useMemo(() => data?.users ?? [], [data]);
  const edit = (u: UserRow) => open(<EditUser user={u} onDone={refresh} />, 'sdg');

  const wanted = params.get('cari');
  useEffect(() => {
    const found = wanted && users.find((u) => u.uid === wanted);
    if (found) edit(found);
    // Opens once for the address that asked for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, !users.length]);

  const rows = useMemo(() => users.filter((u) => (role === 'all' || u.role === role) && (state === 'all' || u.isActive === (state === 'on')) && has(query, u.displayName, u.email)), [users, role, state, query]);
  const all = async (action: string, done: string, extra: object = {}) => {
    const uids = Array.from(picked);
    if (await act(() => call('/api/admin/bulk', { method: 'POST', body: { action, uids, ...extra } }), `${count(uids.length)} akun ${done}`)) {
      setPicked(new Set());
      refresh();
    }
  };
  const table = (list: UserRow[]) => [
    ['Nama', 'Email', 'Peran', 'Akun', 'Mendaftar', 'Terakhir masuk', 'Ujian selesai', 'Rata-rata ujian'],
    ...list.map((u) => [u.displayName, u.email, ROLE[u.role], u.isActive ? 'Aktif' : 'Dimatikan', day(u.createdAt), u.lastLoginAt ? day(u.lastLoginAt) : 'Belum pernah', u.examCompleted, u.examCompleted ? u.examAvgScore : null]),
  ];
  const save = () => open(<DownloadSheet name={['Akun AKURAT']} about={`${count(users.length)} akun.`} rows={() => table(users)} n={users.length} part={{ label: 'Yang tampil sekarang', n: rows.length, rows: () => table(rows) }} />, 'sdg');
  const n = (r: Role) => users.filter((u) => u.role === r).length;
  return (
    <Page
      title="Semua akun"
      about="Siswa, guru, dan admin di sisi sekolah. Peserta AKURAT Exam punya daftarnya sendiri."
      actions={
        <>
          <button type="button" className="btn l kc1" onClick={save}>
            Unduh
          </button>
          <AddButton onClick={() => open(<CreateUser onDone={refresh} />, 'sdg')}>Buat akun</AddButton>
        </>
      }
    >
      <Bar>
        <SearchBox value={query} onChange={setQuery} label="Cari nama atau email" />
        <Choice
          label="Peran"
          value={role}
          onChange={(v) => setRole(v)}
          options={[
            ['all', 'Semua', users.length],
            ['student', 'Siswa', n('student')],
            ['teacher', 'Guru', n('teacher')],
            ['admin', 'Admin', n('admin')],
          ]}
        />
        <Pick
          label="Status"
          value={state}
          onChange={(v) => setState(v)}
          options={[
            ['all', 'Semua'],
            ['on', 'Aktif'],
            ['off', 'Dimatikan'],
          ]}
        />
      </Bar>
      {picked.size > 0 && (
        <div className="a-picked" role="region" aria-label="Akun yang dipilih">
          <b>{count(picked.size)} dipilih</b>
          <TextButton onClick={() => void all('activate', 'dinyalakan')}>Nyalakan</TextButton>
          <TextButton onClick={() => void all('deactivate', 'dimatikan')}>Matikan</TextButton>
          <TextButton onClick={() => void all('set_role', 'dijadikan siswa', { role: 'student' })}>Jadikan siswa</TextButton>
          <TextButton onClick={() => void all('set_role', 'dijadikan guru', { role: 'teacher' })}>Jadikan guru</TextButton>
          <TextButton
            danger
            onClick={async () => {
              if (await ask({ title: `Hapus ${count(picked.size)} akun?`, body: 'Semua akun yang dipilih hilang selamanya. Akun admin tidak bisa dihapus lewat cara ini.', yes: 'Hapus semuanya', danger: true })) await all('delete', 'dihapus');
            }}
          >
            Hapus
          </TextButton>
          <IconButton icon="close" label="Batalkan pilihan" onClick={() => setPicked(new Set())} />
        </div>
      )}
      {!data ? (
        error ? (
          <Trouble onRetry={refresh} />
        ) : (
          <Loading />
        )
      ) : (
        <Table
          key={`${role}${state}${query}`}
          label="Daftar akun"
          rows={rows}
          id={(u) => u.uid}
          picked={picked}
          onPick={setPicked}
          onOpen={edit}
          first={{ key: 'nama' }}
          mark={(u) => (u.isActive ? undefined : 'off')}
          empty={<Nothing title="Tidak ada akun yang cocok">Coba kata lain, atau lihat semua peran.</Nothing>}
          columns={[
            { key: 'nama', label: 'Nama', wide: true, sort: (u) => u.displayName, cell: (u) => <Who name={u.displayName} email={u.email} photo={u.photoURL} /> },
            { key: 'peran', label: 'Peran', sort: (u) => ROLE[u.role], cell: (u) => ROLE[u.role] },
            { key: 'status', label: 'Status', sort: (u) => Number(u.isActive), cell: (u) => (u.isActive ? 'Aktif' : <State tone="bad">Dimatikan</State>) },
            { key: 'ujian', label: 'Ujian', align: 'right', extra: true, sort: (u) => u.examSessions, cell: (u) => count(u.examSessions) },
            { key: 'nilai', label: 'Rata-rata', align: 'right', extra: true, sort: (u) => (u.examCompleted ? u.examAvgScore : null), cell: (u) => (u.examCompleted ? decimal(u.examAvgScore) : 'Belum ada') },
            { key: 'masuk', label: 'Terakhir masuk', align: 'right', sort: (u) => millis(u.lastLoginAt), cell: (u) => ago(u.lastLoginAt) },
          ]}
        />
      )}
    </Page>
  );
};
