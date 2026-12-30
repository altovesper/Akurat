'use client';

import { FC, useEffect, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { PaidSwitch } from '../PaidSwitch';
import { Field, Loading, Page, Part, Switch, TextButton, Trouble } from '../ui';
import { Problem, useAdmin } from '../useAdmin';

interface Config {
  platformName: string;
  platformTagline: string;
  timezone: string;
  language: string;
  maintenanceMode: boolean;
  registrationOpen: boolean;
  maxExamAttempts: number;
  sessionTimeoutMinutes: number;
  emailNotifications: boolean;
  certificateAutoGenerate: boolean;
}
const SWITCHES = [
  ['registrationOpen', 'Pendaftaran akun baru', 'Siswa, guru, dan peserta boleh mendaftar sendiri.'],
  ['certificateAutoGenerate', 'Sertifikat otomatis', 'Dibuat begitu peserta menyelesaikan AKURAT Exam.'],
  ['emailNotifications', 'Pemberitahuan lewat email', 'Selain pemberitahuan di dalam aplikasi.'],
  ['maintenanceMode', 'Mode pemeliharaan', 'Hanya admin yang bisa masuk.'],
] as const;

export const Settings: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ config: Config }>('/api/admin/config', { refreshInterval: 0, revalidateOnFocus: false });
  const { call } = useAdmin();
  const { toast } = useSheet();
  const ask = useAsk();
  const [form, setForm] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const saved = data?.config;
  useEffect(() => {
    if (saved) setForm((old) => old ?? saved);
  }, [saved]);
  const changed = form && saved ? (Object.keys(form) as Array<keyof Config>).filter((k) => String(form[k]) !== String(saved[k])) : [];
  const dirty = changed.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [dirty]);
  const title = 'Pengaturan';
  if (!form || !saved) return <Page title={title}>{error ? <Trouble onRetry={() => void mutate()} /> : <Loading />}</Page>;
  const put = <K extends keyof Config>(key: K, value: Config[K]) => setForm({ ...form, [key]: value });
  const save = async () => {
    if (
      form.maintenanceMode &&
      !saved.maintenanceMode &&
      !(await ask({ title: 'Simpan mode pemeliharaan sebagai menyala?', body: 'Setelah aplikasi memakai pengaturan ini, siswa, guru, dan peserta tidak bisa masuk sampai kamu mematikannya.', yes: 'Simpan', danger: true }))
    )
      return;
    setBusy(true);
    setProblem('');
    try {
      const body = Object.fromEntries(changed.map((k) => [k, k === 'maxExamAttempts' || k === 'sessionTimeoutMinutes' ? Number(form[k]) : form[k]]));
      await call('/api/admin/config', { method: 'PATCH', body });
      await mutate({ config: { ...saved, ...body } as Config }, { revalidate: false });
      setForm({ ...saved, ...body } as Config);
      toast('Pengaturan disimpan');
    } catch (e) {
      setProblem(e instanceof Problem ? e.message : 'Belum tersimpan. Isianmu masih ada, coba lagi.');
    } finally {
      setBusy(false);
    }
  };
  const blank = !form.platformName.trim() ? 'Nama aplikasi wajib diisi.' : '';
  return (
    <Page title={title} about="Dua sakelar pertama langsung berlaku begitu diganti. Yang lainnya disimpan dulu.">
      <Part title="Langsung berlaku" about="Keduanya mengatur AKURAT Exam. Alasan setiap perubahan ikut dicatat.">
        <PaidSwitch kind="token" />
        <PaidSwitch kind="qris" />
      </Part>
      <Part title="Tersimpan, belum dipakai aplikasi" about="Nilainya tersimpan di basis data, tetapi belum ada bagian aplikasi yang membacanya. Mematikan pendaftaran di sini, misalnya, belum menutup halaman daftar.">
        {SWITCHES.map(([k, label, about]) => (
          <Switch key={k} label={label} about={about} on={form[k]} onChange={(on) => put(k, on)} />
        ))}
        <div className="a-form x-wide a-gaptop">
          <Field half label="Nama aplikasi" hint={blank ? <span className="no">{blank}</span> : undefined}>
            {(id) => <input id={id} type="text" maxLength={60} value={form.platformName} onChange={(e) => put('platformName', e.target.value)} />}
          </Field>
          <Field half label="Keterangan singkat">
            {(id) => <input id={id} type="text" maxLength={120} value={form.platformTagline} onChange={(e) => put('platformTagline', e.target.value)} />}
          </Field>
          <Field half label="Zona waktu">
            {(id) => (
              <select id={id} value={form.timezone} onChange={(e) => put('timezone', e.target.value)}>
                <option value="Asia/Jakarta">WIB, Jakarta</option>
                <option value="Asia/Makassar">WITA, Makassar</option>
                <option value="Asia/Jayapura">WIT, Jayapura</option>
              </select>
            )}
          </Field>
          <Field half label="Bahasa">
            {(id) => (
              <select id={id} value={form.language} onChange={(e) => put('language', e.target.value)}>
                <option value="id">Indonesia</option>
                <option value="en">Inggris</option>
              </select>
            )}
          </Field>
          <Field half label="Batas percobaan ujian">
            {(id) => <input id={id} type="number" min={1} max={20} value={form.maxExamAttempts} onChange={(e) => put('maxExamAttempts', e.target.value as unknown as number)} />}
          </Field>
          <Field half label="Batas waktu sesi, menit">
            {(id) => <input id={id} type="number" min={5} max={1440} value={form.sessionTimeoutMinutes} onChange={(e) => put('sessionTimeoutMinutes', e.target.value as unknown as number)} />}
          </Field>
        </div>
      </Part>
      {dirty && (
        <div className="x-ready">
          <p role="status">{problem ? <span className="a-problem">{problem}</span> : `${changed.length} pengaturan diubah, belum disimpan.`}</p>
          <div className="a-inline">
            <TextButton onClick={() => (setForm(saved), setProblem(''))}>Kembalikan</TextButton>
            <button type="button" className="btn" disabled={busy || !!blank} onClick={() => void save()}>
              {busy ? 'Menyimpan' : 'Simpan pengaturan'}
            </button>
          </div>
        </div>
      )}
    </Page>
  );
};
