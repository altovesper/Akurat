'use client';

import { FC, FormEvent, useState } from 'react';
import Link from 'next/link';
import { AuthScene } from '@/components/auth/AuthScene';
import { Alert, Field } from '@/components/auth/fields';
import { resetPassword } from '@/services/auth';

const ForgotPasswordPage: FC = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await resetPassword(email);
      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim email reset. Coba lagi.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthScene kind="kelas" art="tanya" step={success ? 1 : 0} lines={success ? ['Cek', '*emailmu.*'] : ['~Lupa?~', 'Bisa diganti.']}
      text={success ? 'Buka tautan di dalamnya, buat kata sandi baru, lalu masuk seperti biasa.' : 'Tulis email yang kamu pakai untuk mendaftar. Kami kirim tautan untuk membuat kata sandi baru.'}>
      {success ? (
        <div role="status">
          <h2>Tautannya terkirim</h2>
          <p>Kami mengirimnya ke <strong>{email}</strong>. Kalau belum masuk dalam beberapa menit, lihat folder spam.</p>
          <div className="ak-row">
            <button type="button" className="ak-btn ak-btn-soft" onClick={() => setSuccess(false)}>Ganti email</button>
            <Link href="/login" className="ak-btn">Masuk kelas</Link>
          </div>
        </div>
      ) : (
        <>
          <h2>Ganti kata sandi</h2>
          <p>Berlaku untuk akun kelas dan akun ujian.</p>
          <Alert text={error} />
          <form onSubmit={handleSubmit} className="ak-fields" style={{ marginTop: 22 }}>
            <Field id="email" label="Email" type="email" required autoComplete="email" placeholder="nama@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button type="submit" className="ak-btn" disabled={loading}>{loading ? 'Mengirim' : 'Kirim tautannya'}</button>
          </form>
          <p className="ak-auth-foot">Sudah ingat? <Link href="/login">Masuk kelas</Link> atau <Link href="/exam/login">masuk ujian</Link>.</p>
        </>
      )}
    </AuthScene>
  );
};

export default ForgotPasswordPage;
