'use client';

import { FC, FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthScene } from '@/components/auth/AuthScene';
import { Alert, Field, GoogleButton } from '@/components/auth/fields';
import { useSettled } from '@/components/auth/useGreeting';
import { SCHOOL_CODE, useSchoolCode, type SchoolCode } from '@/components/auth/useSchoolCode';
import { PageLoader } from '@/components/ui/PageLoader';
import { useAuth } from '@/context/AuthContext';
import { getAuthErrorMessage } from '@/lib/auth-errors';
import { auth } from '@/lib/firebase';
import { atomOfName, firstName, keepName, letters } from '@/lib/name-atom';
import type { UserProfile } from '@/types/firestore';
import { completeProfile, getGoogleRedirectResult, getUserProfile, PlainError, signInWithGoogle, signOut, signUp, type SignUpAs } from '@/services/auth';

type Role = SignUpAs['role'];
const HOME: Record<string, string> = { teacher: '/teacher', admin: '/admin', student: '/dashboard' };

const RolePicker: FC<{ role: Role; onChange: (role: Role) => void; disabled: boolean }> = ({ role, onChange, disabled }) => (
  <div className="ak-role" role="radiogroup" aria-label="Daftar sebagai">
    {([['student', 'Siswa'], ['teacher', 'Guru']] as const).map(([value, label]) => (
      <label key={value}>
        <input type="radio" name="role" value={value} checked={role === value} disabled={disabled} onChange={() => onChange(value)} />
        <span>{label}</span>
      </label>
    ))}
  </div>
);

const SchoolField: FC<{ school: SchoolCode; missing: boolean }> = ({ school, missing }) => (
  <div className="ak-code">
    <Field id="register-school" label="Kode sekolah" required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={SCHOOL_CODE + 4} placeholder="8 huruf dan angka"
      value={school.code} onChange={(event) => school.setCode(event.target.value)} wrong={school.wrong || (missing ? 'Isi kode sekolahmu dulu.' : '')} />
    {!school.wrong && !missing && (
      <p role="status">
        {school.school ? <>Kamu mengajar di <b>{school.school.name}</b>{school.school.city ? `, ${school.school.city}` : ''}.</> : school.checking ? 'Memeriksa kodenya.' : 'Dari admin AKURAT, satu kode untuk semua guru di sekolahmu.'}
      </p>
    )}
  </div>
);

const RegisterPage: FC = () => {
  const router = useRouter();
  const { user, loading: waiting, profileStatus, refreshProfile } = useAuth();
  const [role, setRole] = useState<Role>('student');
  const [fullName, setFullName] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const school = useSchoolCode();
  const teacher = role === 'teacher';
  // Signed in with Google, or an account from the exam side: only the profile is still to be made.
  const half = !waiting && !!user && profileStatus === 'missing' && !busy;
  const kept = useRef(false);
  if (half) kept.current = true;
  const known = kept.current && user ? user : null;

  const typed = fullName ?? known?.displayName ?? '';
  const name = firstName(useSettled(typed)).slice(0, 24);
  const atom = atomOfName(name);

  useEffect(() => {
    getGoogleRedirectResult()
      .then((profile) => { if (profile) go(profile); })
      .catch(fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function fail(problem: unknown) {
    const message = problem instanceof PlainError || (problem instanceof Error && problem.message.includes('sudah terdaftar di AKURAT')) ? (problem as Error).message : getAuthErrorMessage(problem);
    if (message) setError(message);
  }
  /** Who this account is for, or null when the school code is still to be filled in. */
  function choice(): SignUpAs | null {
    if (!teacher) return { role };
    if (school.school) return { role, code: school.code };
    setMissing(!school.code || school.code.length < SCHOOL_CODE);
    document.getElementById('register-school')?.focus();
    return null;
  }
  function go(profile: UserProfile | null) {
    keepName(profile?.displayName ?? typed);
    const made = (profile?.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    const fresh = profile?.role === 'student' && Date.now() / 1000 - made < 300;
    router.push(fresh ? '/onboarding' : HOME[profile?.role ?? 'student'] ?? '/dashboard');
  }
  async function enter() {
    await refreshProfile();
    go(auth.currentUser ? await getUserProfile(auth.currentUser.uid).catch(() => null) : null);
  }
  async function run(work: (as: SignUpAs) => Promise<boolean>) {
    setError('');
    const as = choice();
    if (!as) return;
    setBusy(true);
    try {
      if (await work(as)) await enter();
    } catch (problem) {
      fail(problem);
      await refreshProfile();
      setBusy(false);
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!known && password.length < 8) return setError('Kata sandinya minimal 8 karakter.');
    void run(async (as) => {
      if (known) await completeProfile(as, typed.trim());
      else await signUp(email, password, typed.trim(), as);
      return true;
    });
  };
  const google = () => run(async (as) => (await signInWithGoogle(as)) === 'popup');

  if (user && profileStatus === 'loading' && !busy && !kept.current) return <PageLoader />;

  const words = atom
    ? { lines: [`Halo, *${name}.*`, `Kamu ~${atom.name}.~`], text: 'Atom ini punyamu. Nanti dia yang menyambutmu tiap kali kamu masuk.' }
    : teacher
      ? { lines: ['Kelasmu,', '~soalmu,~ *muridmu.*'], text: 'Buat kelas, bagikan materi dan soal, lalu lihat siapa yang sudah paham.' }
      : { lines: ['Kalau jadi atom,', 'kamu ~yang mana?~'], text: 'Ketik namamu di formulir. Jumlah huruf nama depanmu menentukan unsurmu.' };
  return (
    <AuthScene kind="kelas" art="atom" atom={atom} lines={words.lines} text={words.text} note={atom ? `Namamu ${letters(name)} huruf, jadi nomor atommu ${atom.p}.` : undefined}>
      <h2>{known ? 'Satu langkah lagi' : teacher ? 'Buat akun guru' : 'Buat akun siswa'}</h2>
      {known ? (
        <p>Kamu masuk sebagai {known.email}. <button type="button" className="ak-link" onClick={async () => { kept.current = false; await signOut(); setFullName(null); }}>Pakai akun lain</button></p>
      ) : (
        <p>Sudah punya akun? <Link href="/login">Masuk</Link></p>
      )}
      <RolePicker role={role} disabled={busy} onChange={(next) => { setRole(next); setError(''); setMissing(false); }} />
      <Alert text={error} />
      <form onSubmit={submit} className="ak-fields">
        {teacher && <SchoolField school={school} missing={missing && school.code.length < SCHOOL_CODE} />}
        {!known && <GoogleButton onClick={google} disabled={busy} />}
        <div className={teacher && !known ? 'ak-pair' : 'ak-fields'}>
          <Field id="register-name" label="Nama lengkap" required maxLength={80} autoComplete="name" value={typed} onChange={(event) => setFullName(event.target.value)} />
          {!known && <Field id="register-email" label="Email" type="email" required autoComplete="email" placeholder="nama@email.com" value={email} onChange={(event) => setEmail(event.target.value)} />}
        </div>
        {!known && <Field id="register-password" label="Kata sandi" type="password" required minLength={8} autoComplete="new-password" placeholder="Minimal 8 karakter" value={password} onChange={(event) => setPassword(event.target.value)} />}
        <button type="submit" className="ak-btn" disabled={busy}>{busy ? 'Membuat akun' : teacher ? 'Buat akun guru' : 'Buat akun'}</button>
      </form>
    </AuthScene>
  );
};

export default RegisterPage;
