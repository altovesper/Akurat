'use client';

import { FC, FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthScene } from '@/components/auth/AuthScene';
import { useSettled } from '@/components/auth/useGreeting';
import { atomOfName, firstName, keepName, letters } from '@/lib/name-atom';
import { Alert, Field, GoogleButton } from '@/components/auth/fields';
import {
  getGoogleRedirectResult,
  getUserProfile,
  signInWithGoogle,
  signUp,
} from '@/services/auth';
import { getAuthErrorMessage } from '@/lib/auth-errors';
import { auth } from '@/lib/firebase';

const RegisterPage: FC = () => {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const name = firstName(useSettled(fullName)).slice(0, 24);
  const atom = atomOfName(name);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Kata sandinya minimal 8 karakter.');
      return;
    }
    setLoading(true);
    try {
      await signUp(email, password, fullName, 'student');
      keepName(fullName);
      router.push('/onboarding');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('sudah terdaftar di AKURAT')) {
        setError(msg);
      } else {
        const message = getAuthErrorMessage(err);
        if (message) setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const checkRedirect = async () => {
      try {
        const profile = await getGoogleRedirectResult();
        if (profile) {
          router.push(profile.role === 'teacher' ? '/teacher' : '/dashboard');
        } else if (auth.currentUser) {
          router.push('/dashboard');
        }
      } catch (err) {
        const message = getAuthErrorMessage(err);
        if (message) setError(message);
      }
    };
    checkRedirect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      const mode = await signInWithGoogle();
      if (mode === 'popup') {
        const uid = auth.currentUser?.uid;
        if (uid) {
          const profile = await getUserProfile(uid).catch(() => null);
          router.push(profile?.role === 'teacher' ? '/teacher' : '/dashboard');
        }
      }
    } catch (err) {
      const message = getAuthErrorMessage(err);
      if (message) setError(message);
      setLoading(false);
    }
  };

  return (
    <AuthScene kind="kelas" art="atom" atom={atom}
      lines={atom ? [`Halo, *${name}.*`, `Kamu ~${atom.name}.~`] : ['Kalau jadi atom,', 'kamu ~yang mana?~']}
      text={atom ? 'Atom ini punyamu. Nanti dia yang menyambutmu tiap kali kamu masuk.' : 'Ketik namamu di formulir. Jumlah huruf nama depanmu menentukan unsurmu.'}
      note={atom ? `Namamu ${letters(name)} huruf, jadi nomor atommu ${atom.p}.` : undefined}>
      <h2>{atom ? `Akun untuk ${name}` : 'Buat akun siswa'}</h2>
      <p>Sudah punya akun? <Link href="/login">Masuk</Link></p>
      <Alert text={error} />
      <GoogleButton onClick={handleGoogle} disabled={loading} />
      <form onSubmit={handleSubmit} className="ak-fields">
        <Field id="register-name" label="Nama lengkap" required autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} />
        <Field id="register-email" label="Email" type="email" required autoComplete="email" placeholder="nama@email.com" value={email} onChange={(event) => setEmail(event.target.value)} />
        <Field id="register-password" label="Kata sandi" type="password" required minLength={8} autoComplete="new-password" placeholder="Minimal 8 karakter" value={password} onChange={(event) => setPassword(event.target.value)} />
        <button type="submit" className="ak-btn" disabled={loading}>{loading ? 'Membuat akun' : 'Buat akun'}</button>
      </form>
      <p className="ak-small">Akun guru dibuatkan oleh admin.</p>
    </AuthScene>
  );
};

export default RegisterPage;
