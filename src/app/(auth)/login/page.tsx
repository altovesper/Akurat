'use client';

import { FC, FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthScene } from '@/components/auth/AuthScene';
import { useGreeting } from '@/components/auth/useGreeting';
import { atomOfName, keepName, letters } from '@/lib/name-atom';
import { Alert, Field, GoogleButton } from '@/components/auth/fields';
import {
  getGoogleRedirectResult,
  getUserProfile,
  signIn,
  signInWithGoogle,
} from '@/services/auth';
import { getAuthErrorMessage } from '@/lib/auth-errors';
import { auth } from '@/lib/firebase';

const LoginPage: FC = () => {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { name, hello, forget } = useGreeting();
  const atom = atomOfName(name);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const DATA_UNAVAILABLE =
    'Kamu berhasil masuk, tetapi data akunmu belum bisa dimuat karena server data bermasalah. Coba lagi sebentar lagi.';

  /** Loads the school profile; null means the request itself failed (not that the profile is missing). */
  async function fetchProfile(uid: string) {
    try {
      return { ok: true as const, profile: await getUserProfile(uid) };
    } catch {
      return { ok: false as const, profile: null };
    }
  }

  function redirectByRole(role?: string) {
    keepName(auth.currentUser?.displayName);
    if (role === 'admin') router.push('/admin');
    else if (role === 'teacher') router.push('/teacher');
    else router.push('/dashboard');
  }

  useEffect(() => {
    const checkRedirect = async () => {
      try {
        const profile = await getGoogleRedirectResult();
        if (profile) {
          redirectByRole(profile.role);
        } else if (auth.currentUser && !(await getUserProfile(auth.currentUser.uid))) {
          router.push('/register');
        } else if (auth.currentUser) {
          redirectByRole();
        }
      } catch (err) {
        const message = getAuthErrorMessage(err);
        if (message) setError(message);
      }
    };
    checkRedirect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signIn(email, password);
      const result = await fetchProfile(auth.currentUser!.uid);
      if (!result.ok) {
        setError(DATA_UNAVAILABLE);
        return;
      }
      redirectByRole(result.profile?.role);
    } catch (err) {
      const message = getAuthErrorMessage(err);
      if (message) setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      const mode = await signInWithGoogle();
      if (mode === 'popup') {
        const uid = auth.currentUser?.uid;
        if (!uid) {
          setError('Gagal masuk dengan Google. Silakan coba lagi.');
          setLoading(false);
          return;
        }
        const result = await fetchProfile(uid);
        if (result.ok && !result.profile) router.push('/register');
        else redirectByRole(result.profile?.role);
      }
    } catch (err) {
      const message = getAuthErrorMessage(err);
      if (message) setError(message);
      setLoading(false);
    }
  };

  return (
    <AuthScene kind="kelas" art="atom" atom={atom} onForget={name ? forget : undefined}
      lines={name ? ['Halo lagi,', `*${name}.*`] : [hello, 'sudah ~siap~ *paham?*']}
      text={name ? 'Materi, tugas, dan pesan dari gurumu sudah menunggu.' : 'Materi, tugas, dan pesan dari gurumu ada di dalam.'}
      note={atom ? `Atommu. Namamu ${letters(name)} huruf, jadi nomor atomnya ${atom.p}.` : undefined}>
      <h2>Masuk kelas</h2>
      <p>Untuk siswa dan guru. Belum punya akun? <Link href="/register">Daftar</Link></p>
      <Alert text={error} />
      <GoogleButton onClick={handleGoogle} disabled={loading} />
      <form onSubmit={handleSubmit} className="ak-fields">
        <Field id="login-email" label="Email" type="email" required autoComplete="email" placeholder="nama@email.com" value={email} onChange={(event) => setEmail(event.target.value)} />
        <Field id="login-password" label="Kata sandi" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)}
          aside={<Link href="/forgot-password">Lupa kata sandi?</Link>} />
        <button type="submit" className="ak-btn" disabled={loading}>{loading ? 'Sedang masuk' : 'Masuk'}</button>
      </form>
      <p className="ak-small">Kode kelas dari gurumu diketik setelah masuk, di menu Kelas.</p>
    </AuthScene>
  );
};

export default LoginPage;
