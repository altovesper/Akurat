'use client';

import { FC, useMemo, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import type { SchoolRow, SchoolTeacher } from '@/server/schools';
import { AddButton, SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { count, day } from '../format';
import { Bar, Field, FormSheet, has, IconButton, Loading, Nothing, Page, Part, State, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';

interface SchoolData {
  schools: SchoolRow[];
  teachers: SchoolTeacher[];
}
const URL = '/api/admin/schools';

function useSchools() {
  const { data, error, mutate } = useAuthSWR<SchoolData>(URL, { refreshInterval: 30_000 });
  const { call } = useAdmin();
  const change = async (body: Record<string, unknown>) => {
    await mutate(await call<SchoolData>(URL, { method: 'POST', body }), { revalidate: false });
  };
  return { data, error, mutate, change };
}

const SchoolForm: FC<{ school?: SchoolRow }> = ({ school }) => {
  const { change } = useSchools();
  const { toast } = useSheet();
  const [name, setName] = useState(school?.name ?? '');
  const [city, setCity] = useState(school?.city ?? '');
  return (
    <FormSheet
      title={school ? 'Ubah nama sekolah' : 'Tambah sekolah'}
      save={school ? 'Simpan perubahan' : 'Tambah sekolah'}
      disabled={name.trim().length < 3}
      onSave={async () => {
        await change(school ? { action: 'rename', id: school.id, name, city } : { action: 'create', name, city });
        toast(school ? 'Nama sekolah diubah' : 'Sekolah dibuat. Bagikan kodenya ke guru.');
      }}
    >
      <Field label="Nama sekolah">{(id) => <input id={id} type="text" autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Kota" hint="Boleh kosong. Membantu membedakan sekolah yang namanya sama.">
        {(id) => <input id={id} type="text" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />}
      </Field>
    </FormSheet>
  );
};

const PlaceSelect: FC<{ teacher: SchoolTeacher; schools: SchoolRow[]; onPlace: (schoolId: string) => void }> = ({ teacher, schools, onPlace }) => (
  <select className="a-place" aria-label={`Sekolah untuk ${teacher.name}`} value={teacher.schoolId ?? ''} onChange={(e) => onPlace(e.target.value)}>
    <option value="">{teacher.schoolId ? 'Keluarkan dari sekolah' : 'Pilih sekolah'}</option>
    {schools.map((s) => (
      <option key={s.id} value={s.id}>
        {s.name}
        {s.city ? `, ${s.city}` : ''}
      </option>
    ))}
  </select>
);

const SchoolSheet: FC<{ id: string }> = ({ id }) => {
  const { data, change } = useSchools();
  const { open } = useSheet();
  const { act } = useAdmin();
  const ask = useAsk();
  const copy = useCopy();
  const school = data?.schools.find((s) => s.id === id);
  if (!data || !school) return null;
  const mine = data.teachers.filter((t) => t.schoolId === id);
  const active = data.schools.filter((s) => !s.archived);
  return (
    <SheetFrame
      title={school.name}
      footer={
        <div className="br2">
          <button type="button" className="btn l" onClick={() => open(<SchoolForm school={school} />, 'kcl')}>
            Ubah nama
          </button>
          {school.archived ? (
            <button type="button" className="btn" onClick={() => void act(() => change({ action: 'restore', id }), 'Sekolah dipulihkan')}>
              Pulihkan
            </button>
          ) : (
            <TextButton
              danger
              disabled={mine.length > 0}
              onClick={async () => {
                if (await ask({ title: `Arsipkan ${school.name}?`, body: 'Kodenya tidak bisa dipakai lagi. Kelas dan nilainya tetap tersimpan, dan sekolah ini bisa dipulihkan kapan saja.', yes: 'Arsipkan', danger: true }))
                  await act(() => change({ action: 'archive', id }), 'Sekolah diarsipkan');
              }}
            >
              Arsipkan
            </TextButton>
          )}
        </div>
      }
    >
      <p className="p">{[school.city, `${count(school.classes)} kelas`, `${count(school.students)} siswa`].filter(Boolean).join(', ')}</p>
      {!school.archived && (
        <div className="a-code">
          <div>
            <small>Kode untuk guru</small>
            <b>{school.code}</b>
          </div>
          <button type="button" className="btn l kc1" onClick={() => copy(school.code, 'Kode disalin')}>
            Salin
          </button>
          <TextButton
            onClick={async () => {
              if (await ask({ title: 'Ganti kode sekolah?', body: 'Kode yang lama langsung tidak berlaku. Guru yang sudah bergabung tidak terpengaruh.', yes: 'Ganti kode' }))
                await act(() => change({ action: 'renewCode', id }), 'Kode sekolah diganti');
            }}
          >
            Ganti
          </TextButton>
        </div>
      )}
      <h3>Guru di sekolah ini</h3>
      {mine.length ? (
        <ul className="a-people">
          {mine.map((t) => (
            <li key={t.id}>
              <Two sub={`${t.email}, ${t.classes} kelas`}>
                {t.name}
                {!t.active && ' (dimatikan)'}
              </Two>
              <PlaceSelect teacher={t} schools={active} onPlace={(s) => void act(() => change({ action: 'place', teacherId: t.id, schoolId: s || null }), s ? `${t.name} dipindahkan` : `${t.name} dikeluarkan`)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="p">Belum ada guru. Bagikan kodenya, guru memasukkannya saat mendaftar atau lewat profilnya.</p>
      )}
      {mine.length > 0 && !school.archived && <p className="p">Sekolah bisa diarsipkan setelah semua gurunya dipindahkan.</p>}
    </SheetFrame>
  );
};

export const Schools: FC = () => {
  const { data, error, mutate, change } = useSchools();
  const { open } = useSheet();
  const { act } = useAdmin();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const rows = useMemo(() => (data?.schools ?? []).filter((s) => has(query, s.name, s.city, s.code)), [data, query]);
  const active = (data?.schools ?? []).filter((s) => !s.archived);
  const homeless = (data?.teachers ?? []).filter((t) => !t.schoolId);
  const create = () => open(<SchoolForm />, 'kcl');
  return (
    <Page
      title="Sekolah dan kode"
      about="Guru bergabung ke sekolahnya dengan kode 8 huruf. Kelas dan soal bersama mengikuti sekolah gurunya."
      actions={<AddButton onClick={create}>Tambah sekolah</AddButton>}
      facts={
        data && [
          { label: 'Sekolah aktif', value: count(active.length), note: data.schools.length > active.length ? `${count(data.schools.length - active.length)} diarsipkan` : undefined },
          { label: 'Guru bergabung', value: count(data.teachers.length - homeless.length) },
          { label: 'Guru tanpa sekolah', value: count(homeless.length), tone: homeless.length ? 'warn' : undefined, note: homeless.length ? 'pilih sekolahnya di bawah' : 'semua sudah punya sekolah' },
        ]
      }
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
            <SearchBox value={query} onChange={setQuery} label="Cari sekolah, kota, atau kode" />
          </Bar>
          <Table
            label="Daftar sekolah"
            rows={rows}
            id={(s) => s.id}
            onOpen={(s) => open(<SchoolSheet id={s.id} />, 'sdg')}
            mark={(s) => (s.archived ? 'off' : undefined)}
            empty={
              query ? (
                <Nothing title="Tidak ada sekolah yang cocok" />
              ) : (
                <Nothing title="Belum ada sekolah" action={<AddButton onClick={create}>Tambah sekolah</AddButton>}>
                  Buat satu sekolah, lalu bagikan kodenya ke guru.
                </Nothing>
              )
            }
            columns={[
              { key: 'nama', label: 'Sekolah', wide: true, sort: (s) => s.name, cell: (s) => <Two sub={s.city}>{s.name}</Two> },
              { key: 'kode', label: 'Kode guru', cell: (s) => (s.archived ? <State>Diarsipkan</State> : <span className="a-mono">{s.code}</span>) },
              { key: 'guru', label: 'Guru', align: 'right', sort: (s) => data.teachers.filter((t) => t.schoolId === s.id).length, cell: (s) => count(data.teachers.filter((t) => t.schoolId === s.id).length) },
              { key: 'kelas', label: 'Kelas', align: 'right', sort: (s) => s.classes, cell: (s) => count(s.classes) },
              { key: 'siswa', label: 'Siswa', align: 'right', sort: (s) => s.students, cell: (s) => count(s.students) },
            ]}
            actions={(s) => !s.archived && <IconButton icon="copy" label={`Salin kode ${s.name}`} onClick={() => copy(s.code, 'Kode disalin')} />}
          />
          {homeless.length > 0 && (
            <Part title="Guru tanpa sekolah" about="Pilih sekolahnya. Kelas dan soal yang sudah dibuat guru itu ikut pindah.">
              <Table
                label="Guru tanpa sekolah"
                rows={homeless}
                id={(t) => t.id}
                size={5}
                empty={null}
                columns={[
                  { key: 'nama', label: 'Guru', wide: true, sort: (t) => t.name, cell: (t) => <Two sub={t.email}>{t.name}</Two> },
                  { key: 'kelas', label: 'Kelas', align: 'right', cell: (t) => count(t.classes) },
                  {
                    key: 'sekolah',
                    label: 'Tempatkan di',
                    align: 'right',
                    cell: (t) => <PlaceSelect teacher={t} schools={active} onPlace={(s) => s && void act(() => change({ action: 'place', teacherId: t.id, schoolId: s }), `${t.name} ditempatkan`)} />,
                  },
                ]}
              />
            </Part>
          )}
        </>
      )}
    </Page>
  );
};

/* ---------- teachers ---------- */

interface TeacherRow {
  uid: string;
  displayName: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string | null;
  lastLoginAt: string | null;
  materialsCount: number;
  questionsCount: number;
  classesCount: number;
  studentsCount: number;
  schedulesCount: number;
  sessionsTotal: number;
  sessionsCompleted: number;
}
export const Teachers: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ teachers: TeacherRow[] }>('/api/admin/teachers', { refreshInterval: 30_000 });
  const { data: schools } = useAuthSWR<SchoolData>(URL, { refreshInterval: 30_000 });
  const { call, act } = useAdmin();
  const { open } = useSheet();
  const ask = useAsk();
  const copy = useCopy();
  const [query, setQuery] = useState('');
  const placeOf = (uid: string) => {
    const t = schools?.teachers.find((x) => x.id === uid || x.email === data?.teachers.find((y) => y.uid === uid)?.email);
    return schools?.schools.find((s) => s.id === t?.schoolId);
  };
  const teachers = (data?.teachers ?? []).filter((t) => t.role === 'teacher');
  const rows = useMemo(() => (data?.teachers ?? []).filter((t) => t.role === 'teacher' && has(query, t.displayName, t.email, placeOf(t.uid)?.name)), [data, schools, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = async (t: TeacherRow) => {
    if (t.isActive && !(await ask({ title: `Matikan akun ${t.displayName}?`, body: 'Guru ini tidak bisa masuk sampai akunnya dinyalakan lagi. Kelas dan nilainya tetap ada.', yes: 'Matikan akun', danger: true }))) return;
    if (await act(() => call(`/api/admin/users/${t.uid}`, { method: 'PATCH', body: { isActive: !t.isActive } }), t.isActive ? 'Akun dimatikan' : 'Akun dinyalakan'))
      void mutate((now) => now && { teachers: now.teachers.map((x) => (x.uid === t.uid ? { ...x, isActive: !t.isActive } : x)) }, { revalidate: false });
  };
  const promote = async (t: TeacherRow) => {
    if (!(await ask({ title: `Jadikan ${t.displayName} admin?`, body: 'Admin bisa melihat dan mengubah semua data di AKURAT, termasuk akun dan pembayaran.', yes: 'Jadikan admin', danger: true }))) return;
    if (await act(() => call(`/api/admin/users/${t.uid}`, { method: 'PATCH', body: { role: 'admin' } }), `${t.displayName} sekarang admin`))
      void mutate((now) => now && { teachers: now.teachers.filter((x) => x.uid !== t.uid) }, { revalidate: false });
  };
  const Detail: FC<{ t: TeacherRow }> = ({ t }) => (
    <SheetFrame title={t.displayName}>
      <dl className="a-facts">
        <dt>Email</dt>
        <dd>
          {t.email}{' '}
          <button type="button" className="lk" onClick={() => copy(t.email, 'Email disalin')}>
            Salin
          </button>
        </dd>
        <dt>Sekolah</dt>
        <dd>{placeOf(t.uid)?.name ?? 'Belum punya sekolah'}</dd>
        <dt>Bergabung</dt>
        <dd>{day(t.createdAt)}</dd>
        <dt>Terakhir masuk</dt>
        <dd>{day(t.lastLoginAt)}</dd>
        <dt>Kelas</dt>
        <dd>
          {count(t.classesCount)} kelas, {count(t.studentsCount)} siswa
        </dd>
        <dt>Buatannya</dt>
        <dd>
          {count(t.materialsCount)} materi, {count(t.questionsCount)} soal, {count(t.schedulesCount)} ujian
        </dd>
        <dt>Pengerjaan ujian</dt>
        <dd>{t.sessionsTotal ? `${count(t.sessionsCompleted)} selesai dari ${count(t.sessionsTotal)}` : 'Belum ada'}</dd>
      </dl>
      <div className="br2 a-gaptop">
        <TextButton onClick={() => void toggle(t)} danger={t.isActive}>
          {t.isActive ? 'Matikan akun' : 'Nyalakan akun'}
        </TextButton>
        <TextButton onClick={() => void promote(t)}>Jadikan admin</TextButton>
      </div>
    </SheetFrame>
  );
  return (
    <Page
      title="Guru"
      about="Apa yang sudah dibuat setiap guru, dan apakah kelasnya berjalan."
      facts={
        data && [
          { label: 'Guru', value: count(teachers.length) },
          { label: 'Kelas dibuat', value: count(teachers.reduce((s, t) => s + t.classesCount, 0)), note: `${count(teachers.reduce((s, t) => s + t.studentsCount, 0))} siswa di dalamnya` },
          { label: 'Soal ditulis', value: count(teachers.reduce((s, t) => s + t.questionsCount, 0)) },
          { label: 'Materi ditulis', value: count(teachers.reduce((s, t) => s + t.materialsCount, 0)) },
        ]
      }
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
            <SearchBox value={query} onChange={setQuery} label="Cari guru, email, atau sekolah" />
          </Bar>
          <Table
            label="Daftar guru"
            rows={rows}
            id={(t) => t.uid}
            first={{ key: 'nama' }}
            onOpen={(t) => open(<Detail t={t} />, 'sdg')}
            mark={(t) => (t.isActive ? undefined : 'off')}
            empty={<Nothing title={query ? 'Tidak ada guru yang cocok' : 'Belum ada guru'}>{!query && 'Guru mendaftar sendiri dengan kode sekolah.'}</Nothing>}
            columns={[
              { key: 'nama', label: 'Guru', wide: true, sort: (t) => t.displayName, cell: (t) => <Two sub={t.email}>{t.displayName}</Two> },
              { key: 'sekolah', label: 'Sekolah', sort: (t) => placeOf(t.uid)?.name ?? null, cell: (t) => placeOf(t.uid)?.name ?? (schools ? <State tone="wait">Belum ditempatkan</State> : '') },
              { key: 'kelas', label: 'Kelas', align: 'right', sort: (t) => t.classesCount, cell: (t) => count(t.classesCount) },
              { key: 'siswa', label: 'Siswa', align: 'right', sort: (t) => t.studentsCount, cell: (t) => count(t.studentsCount) },
              { key: 'soal', label: 'Soal', align: 'right', extra: true, sort: (t) => t.questionsCount, cell: (t) => count(t.questionsCount) },
              { key: 'ujian', label: 'Ujian', align: 'right', extra: true, sort: (t) => t.schedulesCount, cell: (t) => count(t.schedulesCount) },
              { key: 'status', label: 'Akun', extra: true, cell: (t) => (t.isActive ? 'Aktif' : <State tone="bad">Dimatikan</State>) },
            ]}
          />
        </>
      )}
    </Page>
  );
};
