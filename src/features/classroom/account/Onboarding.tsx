'use client';

import { useRouter } from 'next/navigation';
import { FC, FormEvent, useMemo, useState } from 'react';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom } from '../data';
import { Field, Filter } from '../ui/kit';
import { GOALS } from './Profile';

/** A few questions right after signing up. Everything here can be skipped and changed later. */
export const Onboarding: FC = () => {
  const room = useRoom();
  const router = useRouter();
  const { act, busy } = useAct();
  const { me } = room;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name: me.name, school: me.profile.school ?? '', city: me.profile.city ?? '', grade: me.profile.grade ?? '' });
  const [topics, setTopics] = useState<string[]>(me.preferences.selectedTopics ?? []);
  const [goal, setGoal] = useState(String(me.preferences.dailyGoal ?? 10));
  const home = me.role === 'teacher' ? '/teacher' : '/dashboard';
  // Only topics that have something to read or practise.
  const offered = useMemo(() => room.topics.filter((t) => t.practice.some((n) => n > 0) || room.materials.some((m) => m.topicId === t.id && m.status === 'published')).slice(0, 14), [room.topics, room.materials]);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const first = form.name.trim().split(/\s+/)[0] || 'AKURAT';
  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (step === 0) {
      if (await act('profile.save', form)) setStep(1);
      return;
    }
    if (await act('profile.preferences', { selectedTopics: topics, dailyGoal: Number(goal), onboardingComplete: true })) router.replace(home);
  };
  const skip = async () => {
    await act('profile.preferences', { onboardingComplete: true }, { quiet: true });
    router.replace(home);
  };
  const color = step ? 'biru' : 'ungu';
  return (
    <div className="fokus br">
      <section className="papan" style={tint(color)}>
        <Board spec={text(step ? goal : first)} color={color} cell={[13, 7.5]} carry />
      </section>
      <main className="isi" id="main-content">
        <div className="jejak">
          <span className="logo">
            <AkuratLogo />
          </span>
          <button type="button" className="lk" disabled={busy} onClick={() => void skip()}>
            Lewati
          </button>
        </div>
        <form className="tgh frm" id="onboarding" onSubmit={next}>
          {step === 0 ? (
            <>
              <h1>Kenalan dulu.</h1>
              <p className="p">Nama ini yang dilihat guru dan teman sekelasmu.</p>
              <Field label="Nama">{(id) => <input id={id} type="text" required maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />}</Field>
              <Field label="Sekolah">{(id) => <input id={id} type="text" maxLength={120} autoComplete="organization" value={form.school} onChange={set('school')} />}</Field>
              <div className="dr">
                <Field label="Kelas">{(id) => <input id={id} type="text" maxLength={20} placeholder="XI IPA 2" value={form.grade} onChange={set('grade')} />}</Field>
                <Field label="Kota">{(id) => <input id={id} type="text" maxLength={80} autoComplete="address-level2" value={form.city} onChange={set('city')} />}</Field>
              </div>
            </>
          ) : (
            <>
              <h1>Mau mulai dari mana?</h1>
              {offered.length > 0 && (
                <fieldset>
                  <legend>Topik yang ingin kamu kejar</legend>
                  <div className="pkl">
                    {offered.map((t) => (
                      <label key={t.id} style={tint('biru')}>
                        <input type="checkbox" checked={topics.includes(t.id)} onChange={() => setTopics(topics.includes(t.id) ? topics.filter((x) => x !== t.id) : [...topics, t.id])} />
                        <span>{t.name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <fieldset>
                <legend>Berapa lama kamu mau belajar sehari?</legend>
                <Filter label="Target belajar sehari" value={goal} onChange={setGoal} options={[...GOALS]} />
              </fieldset>
            </>
          )}
        </form>
        <div className="bwh">
          {step > 0 && (
            <button type="button" className="btn l" onClick={() => setStep(0)}>
              Kembali
            </button>
          )}
          <button className="btn" form="onboarding" disabled={busy}>
            {step ? 'Masuk ke beranda' : 'Lanjut'}
          </button>
        </div>
      </main>
    </div>
  );
};
