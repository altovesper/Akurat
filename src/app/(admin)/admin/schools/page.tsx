'use client';

import { FC, FormEvent, ReactNode, useMemo, useState } from 'react';
import { AdminErrorState, AdminPageHeader, AdminSection, AdminSkeleton } from '@/components/admin/AdminUI';
import { useAdminConfirm } from '@/components/admin/ConfirmProvider';
import { useAuth } from '@/context/AuthContext';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { useToast } from '@/hooks/useToast';
import type { SchoolRow, SchoolTeacher } from '@/server/schools';

const PAGE = 5;
const button = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const primary = 'inline-flex min-h-10 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60';
const field = 'h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20';
const link = 'text-sm font-semibold text-indigo-700 underline-offset-4 hover:underline disabled:opacity-50';

const Paged = <T,>({ items, children, empty }: { items: T[]; children: (item: T) => ReactNode; empty: string }) => {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / PAGE));
  const at = Math.min(page, pages - 1);
  return (
    <>
      <ul className="divide-y divide-slate-100">{items.slice(at * PAGE, at * PAGE + PAGE).map(children)}</ul>
      {!items.length && <p className="px-5 py-8 text-sm text-slate-600">{empty}</p>}
      {pages > 1 && (
        <nav className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3" aria-label="Halaman">
          <button type="button" className={button} disabled={!at} onClick={() => setPage(at - 1)}>Sebelumnya</button>
          <span className="text-sm tabular-nums text-slate-600">{at + 1} dari {pages}</span>
          <button type="button" className={button} disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Berikutnya</button>
        </nav>
      )}
    </>
  );
};

const AdminSchools: FC = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const confirm = useAdminConfirm();
  const { data, error, mutate } = useAuthSWR<{ schools: SchoolRow[]; teachers: SchoolTeacher[] }>('/api/admin/schools', { refreshInterval: 30_000 });
  const [picked, setPicked] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<{ id?: string; name: string; city: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      const answer = await fetch('/api/admin/schools', { method: 'POST', headers: { Authorization: `Bearer ${await user!.getIdToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const next = await answer.json().catch(() => ({}));
      if (!answer.ok) throw new Error(next.error || 'Perubahannya belum tersimpan. Coba lagi.');
      await mutate(next, { revalidate: false });
      addToast('success', done);
      return true;
    } catch (problem) {
      addToast('error', problem instanceof Error ? problem.message : 'Perubahannya belum tersimpan. Coba lagi.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const schools = data?.schools ?? [];
  const teachers = data?.teachers ?? [];
  const active = schools.filter((s) => !s.archived);
  const word = search.trim().toLowerCase();
  const shown = useMemo(() => (data?.schools ?? []).filter((s) => !word || `${s.name} ${s.city ?? ''} ${s.code}`.toLowerCase().includes(word)), [data, word]);
  const school = schools.find((s) => s.id === picked) ?? shown[0];
  const inSchool = (id: string) => teachers.filter((t) => t.schoolId === id);
  const homeless = teachers.filter((t) => !t.schoolId);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (form && (await run({ action: form.id ? 'rename' : 'create', ...form }, form.id ? 'Data sekolah disimpan.' : 'Sekolah dibuat. Bagikan kodenya ke guru.'))) setForm(null);
  };
  const place = (t: SchoolTeacher, schoolId: string) => run({ action: 'place', teacherId: t.id, schoolId: schoolId || null }, schoolId ? `${t.name} dipindahkan.` : `${t.name} dikeluarkan dari sekolah.`);

  const teacherRow = (t: SchoolTeacher) => (
    <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900">{t.name}{!t.active && <span className="font-normal text-slate-600"> (nonaktif)</span>}</p>
        <p className="truncate text-sm text-slate-600">{t.email}, {t.classes} kelas</p>
      </div>
      <select aria-label={`Sekolah ${t.name}`} className={`${field} sm:w-60`} value={t.schoolId ?? ''} disabled={busy} onChange={(event) => place(t, event.target.value)}>
        <option value="">Belum ada sekolah</option>
        {active.map((s) => <option key={s.id} value={s.id}>{s.name}{s.city ? `, ${s.city}` : ''}</option>)}
      </select>
    </li>
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Sekolah dan kode guru" description="Guru mendaftar dengan kode sekolahnya, lalu otomatis masuk ke kelompok sekolah itu. Guru satu sekolah berbagi bank soal lokal."
        actions={<button type="button" className={primary} onClick={() => setForm({ name: '', city: '' })}>Tambah sekolah</button>} />

      {form && (
        <form onSubmit={save} className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:grid-cols-[2fr_1fr_auto] lg:items-end">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">Nama sekolah
            <input autoFocus required maxLength={120} className={field} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">Kota
            <input maxLength={80} className={field} value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
          </label>
          <div className="flex gap-2">
            <button className={primary} disabled={busy}>{form.id ? 'Simpan' : 'Buat sekolah'}</button>
            <button type="button" className={button} onClick={() => setForm(null)}>Batal</button>
          </div>
        </form>
      )}

      {error && !data ? <AdminErrorState onRetry={() => mutate()} /> : !data ? <AdminSkeleton /> : (
        <>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <AdminSection title={`${active.length} sekolah`} actions={<input type="search" aria-label="Cari sekolah" placeholder="Cari nama, kota, atau kode" className={`${field} sm:w-64`} value={search} onChange={(event) => setSearch(event.target.value)} />}>
              <Paged items={shown} empty={word ? 'Tidak ada sekolah yang cocok.' : 'Belum ada sekolah. Buat satu supaya guru bisa mendaftar.'}>
                {(s) => (
                  <li key={s.id}>
                    <button type="button" aria-pressed={s.id === school?.id} onClick={() => setPicked(s.id)} className={`flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-slate-50 ${s.id === school?.id ? 'bg-indigo-50 hover:bg-indigo-50' : ''}`}>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{s.name}</span>
                        <span className="block truncate text-sm text-slate-600">{[s.city, s.archived ? 'diarsipkan' : `${inSchool(s.id).length} guru`].filter(Boolean).join(', ')}</span>
                      </span>
                      <span className={`font-mono text-base font-semibold tracking-wider ${s.archived ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{s.code}</span>
                    </button>
                  </li>
                )}
              </Paged>
            </AdminSection>

            {school && (
              <AdminSection key={school.id} title={school.name} description={[school.city, `${school.classes} kelas`, `${school.students} siswa`].filter(Boolean).join(', ')}
                actions={<button type="button" className={link} onClick={() => setForm({ id: school.id, name: school.name, city: school.city ?? '' })}>Ubah nama</button>}>
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-5">
                  <div>
                    <p className="text-sm text-slate-600">Kode untuk guru</p>
                    <p className="font-mono text-3xl font-semibold tracking-[0.14em] text-slate-900">{school.code}</p>
                  </div>
                  {school.archived ? (
                    <button type="button" className={button} disabled={busy} onClick={() => run({ action: 'restore', id: school.id }, 'Sekolah dipakai lagi.')}>Pakai lagi</button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                      <button type="button" className={button} onClick={() => navigator.clipboard.writeText(school.code).then(() => addToast('success', 'Kode disalin.'), () => addToast('error', 'Kodenya belum tersalin. Blok lalu salin sendiri.'))}>Salin kode</button>
                      <button type="button" className={link} disabled={busy} onClick={async () => (await confirm({ title: 'Ganti kode sekolah ini?', description: 'Kode lama langsung tidak berlaku. Guru yang sudah terdaftar tidak terpengaruh.', confirmLabel: 'Ganti kode', tone: 'warning' })) && run({ action: 'renewCode', id: school.id }, 'Kodenya sudah diganti.')}>Ganti kode</button>
                      {!inSchool(school.id).length && <button type="button" className={link} disabled={busy} onClick={() => run({ action: 'archive', id: school.id }, 'Sekolah diarsipkan.')}>Arsipkan</button>}
                    </div>
                  )}
                </div>
                <Paged items={inSchool(school.id)} empty="Belum ada guru yang memakai kode ini.">{teacherRow}</Paged>
              </AdminSection>
            )}
          </div>

          {homeless.length > 0 && (
            <AdminSection title={`${homeless.length} guru belum punya sekolah`} description="Mereka diminta mengetik kode sekolah saat membuka AKURAT. Kamu juga bisa memilihkannya di sini.">
              <Paged items={homeless} empty="">{teacherRow}</Paged>
            </AdminSection>
          )}
        </>
      )}
    </div>
  );
};

export default AdminSchools;
