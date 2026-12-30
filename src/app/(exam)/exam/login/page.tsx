'use client';

import { FC, FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthScene } from '@/components/auth/AuthScene';
import { useGreeting } from '@/components/auth/useGreeting';
import { auth } from '@/lib/firebase';
import { keepName } from '@/lib/name-atom';
import { Alert, Field, GoogleButton } from '@/components/auth/fields';
import { examSignIn, examSignInWithGoogle } from '@/services/exam-auth';
import { getAuthErrorMessage } from '@/lib/auth-errors';

const ExamLoginPage: FC = () => {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const { name, forget } = useGreeting();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<'password' | 'google' | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading('password');
    try {
      await examSignIn(email, password, remember);
      if (remember) keepName(auth.currentUser?.displayName);
      router.push('/exam');
    } catch (err) {
      const message = getAuthErrorMessage(err);
      setError(message || 'Email atau kata sandi salah.');
    } finally {
      setLoading(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading('google');
    try {
      const { needsProfileCompletion } = await examSignInWithGoogle(remember);
      if (remember) keepName(auth.currentUser?.displayName);
      router.push(needsProfileCompletion ? '/exam/profile?setup=1' : '/exam');
    } catch (err) {
      const message = getAuthErrorMessage(err);
      if (message) setError(message);
    } finally {
      setLoading(null);
    }
  };

  return (
    <AuthScene
      kind="ujian"
      art="kartu"
      ticket={{ name }}
      onForget={name ? forget : undefined}
      lines={name ? [`Siap, *${name}?*`, 'Tarik napas dulu.'] : ['Tarik napas,', 'lalu *mulai.*']}
      text="Siapkan kode ujian dari penyelenggara, internet yang stabil, dan token kalau ujiannya berbayar."
    >
      <h2>Masuk ujian</h2>
      <p>
        Untuk peserta AKURAT Exam. Belum punya akun? <Link href="/exam/register">Daftar</Link>
      </p>
      <Alert text={error} />
      <GoogleButton onClick={handleGoogleSignIn} disabled={loading !== null} busy={loading === 'google'} />
      <form onSubmit={handleSubmit} className="ak-fields">
        <Field
          id="exam-email"
          label="Email"
          type="email"
          required
          autoComplete="email"
          placeholder="nama@email.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError('');
          }}
        />
        <Field
          id="exam-password"
          label="Kata sandi"
          type="password"
          required
          minLength={8}
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError('');
          }}
          aside={<Link href="/forgot-password">Lupa kata sandi?</Link>}
        />
        <label className="ak-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Tetap masuk di perangkat ini
        </label>
        <button type="submit" className="ak-btn" disabled={loading !== null}>
          {loading === 'password' ? 'Sedang masuk' : 'Masuk'}
        </button>
      </form>
      <p className="ak-small">
        Dengan masuk, kamu menyetujui <Link href="/terms">Syarat Layanan</Link> dan <Link href="/privacy">Kebijakan Privasi</Link>.
      </p>
    </AuthScene>
  );
};

export default ExamLoginPage;
