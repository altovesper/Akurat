'use client';

import { useRouter } from 'next/navigation';
import { FC, FormEvent, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { getAuthErrorMessage } from '@/lib/auth-errors';
import { changePassword, deleteOwnAccount, hasPasswordProvider, signOut } from '@/services/auth';
import { useAct, useRoom, useUpload } from '../data';
import { Page } from '../shell/Page';
import { FaceBoard, Field, Filter } from '../ui/kit';
import { SheetFrame, useSheet } from '../ui/Sheet';

export const GOALS = [
  ['10', '10 menit'],
  ['20', '20 menit'],
  ['30', '30 menit'],
  ['60', '1 jam'],
] as const;
const problem = (error: unknown, fallback: string) => getAuthErrorMessage(error) || (error instanceof Error ? error.message : fallback);

/** Phone cameras give wide pictures, so the middle is cut out as a square. */
async function square(file: File): Promise<File> {
  try {
    const picture = await createImageBitmap(file);
    const side = Math.min(picture.width, picture.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    canvas.getContext('2d')!.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 320, 320);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88));
    return blob ? new File([blob], 'foto.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

const Photo: FC = () => {
  const { me } = useRoom();
  const { act } = useAct();
  const { toast } = useSheet();
  const upload = useUpload();
  const [busy, setBusy] = useState(false);
  const change = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const url = await upload(file.type.startsWith('image/') ? await square(file) : file);
    if (url && (await act('profile.photo', { url }))) toast('Foto profil diganti.');
    setBusy(false);
  };
  return (
    <header className="pfl">
      <FaceBoard me={me} color={me.role === 'student' ? 'ungu' : 'malam'} />
      <div>
        <h1>{me.name}</h1>
        <p>{me.email}</p>
        <div className="br2">
          <input
            className="sr"
            type="file"
            id="profile-photo"
            accept="image/*"
            disabled={busy}
            onChange={(e) => {
              void change(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <label htmlFor="profile-photo" className="btn l">
            {busy ? 'Mengunggah' : me.photo ? 'Ganti foto' : 'Pasang foto'}
          </label>
          {me.ownPhoto && (
            <button type="button" className="lk" onClick={async () => (await act('profile.photo', { url: null })) && toast(me.googlePhoto ? 'Memakai foto dari akun Google.' : 'Fotonya dihapus.')}>
              {me.googlePhoto ? 'Pakai foto Google' : 'Hapus foto'}
            </button>
          )}
        </div>
        <small>Yang tampil ke {me.role === 'student' ? 'guru dan teman sekelasmu' : 'siswamu'} hanya nama dan foto.</small>
      </div>
    </header>
  );
};

const Identity: FC = () => {
  const { me } = useRoom();
  const { act, busy } = useAct();
  const { refreshProfile } = useAuth();
  const { toast } = useSheet();
  const student = me.role === 'student';
  const [form, setForm] = useState({ name: me.name, school: me.profile.school ?? '', city: me.profile.city ?? '', grade: me.profile.grade ?? '' });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!(await act('profile.save', form))) return;
    toast('Profilmu tersimpan.');
    void refreshProfile();
  };
  return (
    <form className="frm" onSubmit={save}>
      <Field label="Nama yang tampil di kelas">{(id) => <input id={id} type="text" required maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />}</Field>
      {me.place ? (
        <div className="pfs">
          <b>Sekolah</b>
          <p>
            {me.place.name}
            {me.place.city ? `, ${me.place.city}` : ''}
          </p>
          <small>{me.place.teachers > 1 ? `Bersama ${me.place.teachers - 1} guru lain. ` : 'Kamu guru pertama di sini. '}Kalau pindah sekolah, hubungi admin AKURAT.</small>
        </div>
      ) : (
        <Field label="Sekolah">{(id) => <input id={id} type="text" maxLength={120} autoComplete="organization" value={form.school} onChange={set('school')} />}</Field>
      )}
      <div className={me.place ? undefined : 'dr'}>
        {!me.place && <Field label="Kota">{(id) => <input id={id} type="text" maxLength={80} autoComplete="address-level2" value={form.city} onChange={set('city')} />}</Field>}
        <Field label={student ? 'Kelas' : 'Mengajar'}>{(id) => <input id={id} type="text" maxLength={20} placeholder={student ? 'Misalnya XI IPA 2' : 'Misalnya Kimia'} value={form.grade} onChange={set('grade')} />}</Field>
      </div>
      <div className="br2">
        <button className="btn" disabled={busy}>
          Simpan profil
        </button>
      </div>
    </form>
  );
};

const Preferences: FC = () => {
  const { me } = useRoom();
  const { act } = useAct();
  const { toast } = useSheet();
  const student = me.role === 'student';
  const on = me.preferences.notifications !== false;
  const goal = String(me.preferences.dailyGoal ?? 10);
  const options = GOALS.some(([v]) => v === goal) ? [...GOALS] : [[goal, `${goal} menit`] as const, ...GOALS];
  return (
    <>
      <label className="sak">
        <input
          type="checkbox"
          checked={on}
          onChange={async (e) => {
            const wanted = e.target.checked;
            if (wanted && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
            if (await act('profile.preferences', { notifications: wanted })) toast(wanted ? 'Kamu akan dikabari lagi.' : 'Pemberitahuan dimatikan.');
          }}
        />{' '}
        Kabari aku kalau ada {student ? 'tugas, ujian, dan nilai baru' : 'jawaban masuk dan pesan baru'}
      </label>
      {student && (
        <fieldset className="tgt">
          <legend>Target belajar sehari</legend>
          <Filter label="Target belajar sehari" value={goal} onChange={async (v) => (await act('profile.preferences', { dailyGoal: Number(v) })) && toast('Targetmu tersimpan.')} options={options} />
          <small>Dipakai untuk memilih berapa bacaan yang disarankan di minggumu.</small>
        </fieldset>
      )}
    </>
  );
};

const PasswordSheet: FC = () => {
  const { close, toast } = useSheet();
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (form.next.length < 8) return setError('Kata sandi baru minimal 8 karakter.');
    if (form.next !== form.again) return setError('Dua kata sandi barunya belum sama.');
    if (form.next === form.current) return setError('Kata sandi baru harus berbeda dari yang lama.');
    setBusy(true);
    setError('');
    try {
      await changePassword(form.current, form.next);
      close();
      toast('Kata sandimu sudah diganti.');
    } catch (failure) {
      setError(problem(failure, 'Kata sandinya belum bisa diganti. Coba lagi.'));
    }
    setBusy(false);
  };
  return (
    <SheetFrame
      title="Ganti kata sandi"
      footer={
        <button className="btn" form="password-form" disabled={busy}>
          {busy ? 'Menyimpan' : 'Ganti kata sandi'}
        </button>
      }>
      <form className="frm" id="password-form" onSubmit={save}>
        <Field label="Kata sandi sekarang">{(id) => <input id={id} type="password" autoComplete="current-password" required value={form.current} onChange={set('current')} />}</Field>
        <Field label="Kata sandi baru" hint="Minimal 8 karakter.">
          {(id) => <input id={id} type="password" autoComplete="new-password" required value={form.next} onChange={set('next')} />}
        </Field>
        <Field label="Ulangi kata sandi baru">{(id) => <input id={id} type="password" autoComplete="new-password" required value={form.again} onChange={set('again')} />}</Field>
        {error && (
          <p className="slh" role="alert">
            {error}
          </p>
        )}
      </form>
    </SheetFrame>
  );
};
const DeleteSheet: FC = () => {
  const { user } = useAuth();
  const router = useRouter();
  const needsPassword = hasPasswordProvider(user);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await deleteOwnAccount(needsPassword ? password : undefined);
      router.replace('/');
    } catch (failure) {
      setError(problem(failure, 'Akunnya belum bisa dihapus. Coba lagi.'));
      setBusy(false);
    }
  };
  return (
    <SheetFrame
      title="Hapus akun ini?"
      footer={
        <button className="btn mrh" form="delete-form" disabled={busy || typed !== 'HAPUS'}>
          {busy ? 'Menghapus' : 'Hapus akunku selamanya'}
        </button>
      }>
      <p>Akunmu, kelas yang kamu ikuti, jawaban, dan nilaimu dihapus. Ini tidak bisa dibatalkan.</p>
      <form className="frm" id="delete-form" onSubmit={remove}>
        <Field label="Ketik HAPUS untuk melanjutkan">{(id) => <input id={id} type="text" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} />}</Field>
        {needsPassword && <Field label="Kata sandimu">{(id) => <input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>}
        {error && (
          <p className="slh" role="alert">
            {error}
          </p>
        )}
      </form>
    </SheetFrame>
  );
};

const Setting: FC<{ title: string; note: string; action: string; onClick: () => void }> = ({ title, note, action, onClick }) => (
  <li>
    <span>
      <b>{title}</b>
      <small>{note}</small>
    </span>
    <button type="button" className="lk" aria-label={`${action}, ${title}`} onClick={onClick}>
      {action}
    </button>
  </li>
);

export const ProfilePage: FC = () => {
  const { me } = useRoom();
  const { user } = useAuth();
  const { open } = useSheet();
  const router = useRouter();
  return (
    <Page title="Profil" scene="account">
      <Photo />
      <div className="pfk">
        <section>
          <h2>Data diri</h2>
          <Identity />
        </section>
        <section>
          <h2>Pengaturan</h2>
          <Preferences />
          <ul className="pfa">
            {hasPasswordProvider(user) && <Setting title="Kata sandi" note="Perlu kata sandi yang sekarang" action="Ganti" onClick={() => open(<PasswordSheet />, 'sdg')} />}
            <Setting
              title="Perangkat ini"
              note="Kamu bisa masuk lagi kapan saja"
              action="Keluar"
              onClick={async () => {
                await signOut();
                router.replace('/login');
              }}
            />
            {me.role === 'student' && <Setting title="Hapus akun" note="Jawaban dan nilaimu ikut terhapus" action="Hapus" onClick={() => open(<DeleteSheet />, 'sdg')} />}
          </ul>
        </section>
      </div>
    </Page>
  );
};
