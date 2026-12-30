'use client';

import { FC, FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthScene } from '@/components/auth/AuthScene';
import { useSettled } from '@/components/auth/useGreeting';
import { firstName, keepName } from '@/lib/name-atom';
import { Alert, Field, Wrong } from '@/components/auth/fields';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { validateRegistration, sanitizeInput } from '@/lib/exam-validation';
import { getAuthErrorMessage } from '@/lib/auth-errors';
import { getExamUserProfile } from '@/services/exam-auth';
import type { ExamRegistrationData, ExamUserGender, ExamUserIdentityType } from '@/types/exam-user';

const STEPS = [
  { label: 'Akun', title: 'Buat akun ujian', desc: '' },
  { label: 'Identitas', title: 'Tentang kamu', desc: 'Dipakai penyelenggara untuk memastikan pesertanya benar.' },
  { label: 'Institusi', title: 'Asal sekolahmu', desc: 'Sekolah, kampus, atau tempatmu belajar.' },
  { label: 'Periksa', title: 'Sudah benar semua?', desc: 'Periksa sekali lagi, terutama ejaan namamu.' },
];

const ExamRegisterPage: FC = () => {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Form data
  const [form, setForm] = useState<ExamRegistrationData>({
    displayName: '',
    email: '',
    password: '',
    phoneNumber: '',
    gender: '' as ExamUserGender,
    birthPlace: '',
    birthDate: '',
    identityType: '' as ExamUserIdentityType,
    identityNumber: '',
    institution: '',
    address: '',
  });
  const [confirmPassword, setConfirmPassword] = useState('');

  const set = (key: keyof ExamRegistrationData, val: string) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setFieldErrors((prev) => {
      const n = { ...prev };
      delete n[key];
      return n;
    });
    setError('');
  };

  const validateStep = (s: number): boolean => {
    const errs: Record<string, string> = {};
    if (s === 0) {
      if (!form.displayName || form.displayName.trim().length < 2) errs.displayName = 'Nama minimal 2 karakter.';
      if (!form.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errs.email = 'Email tidak valid.';
      if (!form.password || form.password.length < 8) errs.password = 'Minimal 8 karakter.';
      if (form.password !== confirmPassword) errs.confirmPassword = 'Kata sandi tidak cocok.';
    }
    if (s === 1) {
      if (!form.phoneNumber || !/^[+]?[\d\s-]{8,20}$/.test(form.phoneNumber)) errs.phoneNumber = 'Nomor HP tidak valid.';
      if (!form.gender) errs.gender = 'Pilih jenis kelamin.';
      if (!form.birthPlace || form.birthPlace.trim().length < 2) errs.birthPlace = 'Isi tempat lahir.';
      if (!form.birthDate) errs.birthDate = 'Isi tanggal lahir.';
    }
    if (s === 2) {
      if (!form.identityType) errs.identityType = 'Pilih tipe identitas.';
      if (!form.identityNumber || form.identityNumber.trim().length < 4) errs.identityNumber = 'Minimal 4 karakter.';
      if (!form.institution || form.institution.trim().length < 2) errs.institution = 'Isi institusi.';
      if (!form.address || form.address.trim().length < 5) errs.address = 'Minimal 5 karakter.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = () => {
    if (validateStep(step)) setStep((s) => Math.min(s + 1, 3));
  };

  const handleBack = () => {
    setError('');
    setStep((s) => Math.max(s - 1, 0));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    // Final validation with server-side quality checks
    const validationErrors = validateRegistration(form);
    if (validationErrors.length > 0) {
      setError(validationErrors.map((v) => v.message).join(' '));
      return;
    }

    setLoading(true);
    try {
      let user;

      // 1. Create or sign in Firebase Auth user
      try {
        const result = await createUserWithEmailAndPassword(auth, form.email, form.password);
        user = result.user;
        await updateProfile(user, { displayName: sanitizeInput(form.displayName) });
      } catch (createErr: unknown) {
        const code = (createErr as { code?: string }).code ?? '';
        if (code === 'auth/email-already-in-use') {
          // Email already exists in Firebase Auth (e.g. school account).
          // Try signing in — password must match the existing Auth account.
          try {
            const { user: existingUser } = await signInWithEmailAndPassword(auth, form.email, form.password);
            user = existingUser;
          } catch {
            // Wrong password — can't sign in
            setError('Email ini sudah terdaftar di AKURAT. Gunakan kata sandi yang sama, atau masuk terlebih dahulu.');
            setLoading(false);
            return;
          }

          // Check if exam profile already exists
          const existingProfile = await getExamUserProfile(user!.uid);
          if (existingProfile) {
            setError('Akun AKURAT Exam sudah terdaftar untuk email ini. Silakan masuk.');
            setLoading(false);
            return;
          }
          // Update display name if different
          if (user!.displayName !== sanitizeInput(form.displayName)) {
            await updateProfile(user!, { displayName: sanitizeInput(form.displayName) });
          }
        } else {
          throw createErr;
        }
      }

      // 2. Register exam profile via API
      const idToken = await user!.getIdToken();
      const res = await fetch('/api/exam/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify(form),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Gagal mendaftar');
      }

      keepName(form.displayName);
      router.push('/exam');
    } catch (err) {
      const message = getAuthErrorMessage(err);
      setError(message || 'Terjadi kesalahan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const name = firstName(useSettled(form.displayName)).slice(0, 24);
  const field = (key: keyof ExamRegistrationData) => ({ id: `daftar-${key}`, value: form[key], wrong: fieldErrors[key], onChange: (e: { target: { value: string } }) => set(key, e.target.value) });

  return (
    <AuthScene
      kind="ujian"
      art="kartu"
      step={step}
      ticket={{ name: form.displayName.trim(), school: form.institution.trim() }}
      lines={step === 3 ? ['Kartumu jadi.', `Cocok, *${name}?*`] : name ? ['Kartu ini punya', `*${name}.*`] : ['Kartumu masih', '~kosong.~']}
      text={step === 3 ? 'Nama di kartu ini yang nanti tertulis di sertifikatmu.' : 'Isi formulirnya, dan kartu ini ikut terisi. Tiap langkah yang selesai membuka jalurnya.'}
    >
      <ol className="ak-steps" aria-label="Langkah pendaftaran">
        {STEPS.map((s, i) => (
          <li key={s.label} data-done={i <= step} aria-current={i === step ? 'step' : undefined}>
            {s.label}
          </li>
        ))}
      </ol>
      <h2>{STEPS[step].title}</h2>
      <p>
        {step === 0 ? (
          <>
            Sudah punya akun? <Link href="/exam/login">Masuk ujian</Link>
          </>
        ) : (
          STEPS[step].desc
        )}
      </p>
      <Alert text={error} />

      <form onSubmit={handleSubmit} style={{ marginTop: 22 }}>
        {step === 0 && (
          <div className="ak-fields">
            <Field label="Nama lengkap" autoComplete="name" placeholder="Tanpa gelar" {...field('displayName')} />
            <Field label="Email aktif" type="email" autoComplete="email" placeholder="nama@email.com" {...field('email')} />
            <Field label="Kata sandi" type="password" autoComplete="new-password" placeholder="Minimal 8 karakter" {...field('password')} />
            <Field
              id="daftar-ulang"
              label="Ulangi kata sandi"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              wrong={fieldErrors.confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setError('');
              }}
            />
          </div>
        )}

        {step === 1 && (
          <div className="ak-fields">
            <Field label="Nomor HP atau WhatsApp" type="tel" autoComplete="tel" placeholder="08xxxxxxxxxx" {...field('phoneNumber')} />
            <fieldset className="ak-field" aria-describedby={fieldErrors.gender ? 'daftar-gender-salah' : undefined}>
              <legend>Jenis kelamin</legend>
              <div className="ak-choose">
                {(['L', 'P'] as const).map((g) => (
                  <button key={g} type="button" aria-pressed={form.gender === g} onClick={() => set('gender', g)}>
                    {g === 'L' ? 'Laki-laki' : 'Perempuan'}
                  </button>
                ))}
              </div>
              <Wrong id="daftar-gender" text={fieldErrors.gender} />
            </fieldset>
            <div className="ak-pair">
              <Field label="Tempat lahir" placeholder="Kota" {...field('birthPlace')} />
              <Field label="Tanggal lahir" type="date" autoComplete="bday" {...field('birthDate')} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="ak-fields">
            <div className="ak-pair">
              <div className="ak-field">
                <label htmlFor="daftar-identityType">Tipe identitas</label>
                <div className="ak-in">
                  <select
                    id="daftar-identityType"
                    value={form.identityType}
                    aria-invalid={!!fieldErrors.identityType || undefined}
                    aria-describedby={fieldErrors.identityType ? 'daftar-identityType-salah' : undefined}
                    onChange={(e) => set('identityType', e.target.value)}
                  >
                    <option value="">Pilih tipe</option>
                    <option value="NIM">NIM</option>
                    <option value="NIK">NIK</option>
                    <option value="NISN">NISN</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
                <Wrong id="daftar-identityType" text={fieldErrors.identityType} />
              </div>
              <Field label="Nomor identitas" placeholder="Nomor induk" {...field('identityNumber')} />
            </div>
            <Field label="Sekolah atau institusi" autoComplete="organization" placeholder="Nama sekolah atau universitas" {...field('institution')} />
            <div className="ak-field">
              <label htmlFor="daftar-address">Alamat lengkap</label>
              <div className="ak-in">
                <textarea
                  id="daftar-address"
                  rows={3}
                  autoComplete="street-address"
                  placeholder="Jalan, kota, provinsi"
                  value={form.address}
                  aria-invalid={!!fieldErrors.address || undefined}
                  aria-describedby={fieldErrors.address ? 'daftar-address-salah' : undefined}
                  onChange={(e) => set('address', e.target.value)}
                />
              </div>
              <Wrong id="daftar-address" text={fieldErrors.address} />
            </div>
          </div>
        )}

        {step === 3 && (
          <dl className="ak-recap">
            <div>
              <dt>Akun</dt>
              <dd>{form.displayName}</dd>
              <dd>{form.email}</dd>
            </div>
            <div>
              <dt>Identitas</dt>
              <dd>
                {form.gender === 'L' ? 'Laki-laki' : 'Perempuan'}, lahir di {form.birthPlace}, {form.birthDate}
              </dd>
              <dd>{form.phoneNumber}</dd>
            </div>
            <div>
              <dt>Institusi</dt>
              <dd>{form.institution}</dd>
              <dd>
                {form.identityType} {form.identityNumber}
              </dd>
              <dd>{form.address}</dd>
            </div>
          </dl>
        )}

        <div className="ak-row">
          {step > 0 && (
            <button type="button" className="ak-btn ak-btn-soft" onClick={handleBack}>
              Kembali
            </button>
          )}
          {step < 3 ? (
            <button key="lanjut" type="button" className="ak-btn" onClick={handleNext}>
              Lanjut
            </button>
          ) : (
            <button key="daftar" type="submit" className="ak-btn" disabled={loading}>
              {loading ? 'Mendaftar' : 'Daftar sekarang'}
            </button>
          )}
        </div>
      </form>
      <p className="ak-small">
        Dengan mendaftar, kamu menyetujui <Link href="/terms">Syarat Layanan</Link> dan <Link href="/privacy">Kebijakan Privasi</Link>.
      </p>
    </AuthScene>
  );
};

export default ExamRegisterPage;
