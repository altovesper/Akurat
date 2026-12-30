'use client';

import { useRouter } from 'next/navigation';
import { FC, FormEvent, useId } from 'react';
import { SCHOOL_CODE, useSchoolCode } from '@/components/auth/useSchoolCode';
import { signOut } from '@/services/auth';
import { useAct, useRoom } from '../data';
import { useSheet } from '../ui/Sheet';
import { CodeInput, codeClass, type CodeState } from '../ui/kit';

/** Teachers from before the school codes stop here once. There is no way past it except signing out. */
export const SchoolGate: FC = () => {
  const { me } = useRoom();
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const router = useRouter();
  const { code, setCode, school, wrong, checking } = useSchoolCode();
  const hintId = useId();
  const titleId = useId();
  const state: CodeState = school ? 'ok' : wrong ? 'wrong' : 'typing';
  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (school && (await act('school.join', { code }))) toast(`Kamu sekarang terdaftar di ${school.name}.`);
  };
  return (
    <div className="gerbang">
      <section role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Kamu mengajar di mana, {me.name.split(' ')[0]}?</h2>
        <p>Guru di AKURAT sekarang dikelompokkan per sekolah. Ketik kode sekolahmu, cukup sekali ini. Kelas, materi, dan soalmu tidak berubah.</p>
        <form className={`kf ${codeClass(state)}`} onSubmit={join}>
          <CodeInput size={SCHOOL_CODE} value={code} state={state} onChange={setCode} label="Kode sekolah" hintId={hintId} autoFocus />
          <div className="kfb">
            <p id={hintId} role="status">
              {school ? `${school.name}${school.city ? `, ${school.city}` : ''}.` : wrong || (checking ? 'Memeriksa kodenya.' : 'Kodenya dari admin AKURAT, sama untuk semua guru di sekolahmu.')}
            </p>
            <button className="btn" disabled={!school || busy}>
              {busy ? 'Menyimpan' : 'Gabung'}
            </button>
          </div>
        </form>
        <footer>
          <span>
            Belum punya kodenya? Tulis ke <a href="mailto:hello.akurat@gmail.com">hello.akurat@gmail.com</a>.
          </span>
          <button
            type="button"
            className="lk"
            onClick={async () => {
              await signOut();
              router.replace('/login');
            }}>
            Keluar dulu
          </button>
        </footer>
      </section>
    </div>
  );
};
