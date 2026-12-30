'use client';

import { useRouter } from 'next/navigation';
import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { PageLoader } from '@/components/ui/PageLoader';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { canFullscreen, enterFullscreen } from '@/features/classroom/exam/fullscreen';
import { countdown } from '@/features/classroom/time';
import { useLivePoll } from '@/hooks/useLivePoll';
import { Refusal, useCall, useParticipant } from '../data';

interface Pause {
  status: string;
  /** The stage that comes next. */
  currentStage: number;
  breakEndsAt: number | null;
  serverNow: number;
  exam: { title: string; totalStages: number; breakDuration: number; questionsPerStage: number; durationPerStage: number } | null;
}

/** A short rest between two stages. The minutes left are written in dots, the exact time below them. */
export const ExamBreak: FC<{ id: string }> = ({ id }) => {
  const router = useRouter();
  const { user } = useParticipant();
  const { call } = useCall();
  const [pause, setPause] = useState<(Pause & { endsAt: number }) | null>(null);
  const [left, setLeft] = useState(0);
  const [full, setFull] = useState(true);
  const going = useRef(false);
  const look = useCallback(async () => {
    if (going.current) return;
    try {
      const s = await call<Pause>(`/api/msat/sessions/${id}`);
      if (s.status === 'on_break') {
        const endsAt = Date.now() + ((s.breakEndsAt ?? 0) * 1000 - s.serverNow);
        setPause({ ...s, endsAt });
        setLeft(Math.max(0, (endsAt - Date.now()) / 1000));
        return;
      }
      going.current = true;
      router.replace(s.status === 'in_progress' ? `/exam/session/${id}` : s.status === 'completed' ? `/exam/results/${id}` : '/exam');
    } catch (error) {
      if (error instanceof Refusal && (error.status === 404 || error.status === 403)) router.replace('/exam');
    }
  }, [call, id, router]);
  const uid = user?.uid;
  useEffect(() => {
    if (uid) void look();
  }, [uid, look]);
  useLivePoll(look, 5000);
  useEffect(() => {
    if (!pause) return;
    let asked = 0;
    const timer = setInterval(() => {
      const seconds = (pause.endsAt - Date.now()) / 1000;
      setLeft(Math.max(0, seconds));
      if (seconds <= 0 && Date.now() - asked > 2000) {
        asked = Date.now();
        void look();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [pause, look]);
  useEffect(() => {
    const read = () => setFull(!canFullscreen() || !!document.fullscreenElement);
    read();
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, []);
  if (!pause) return <PageLoader />;
  const { exam, currentStage: next } = pause;
  const minutes = Math.ceil(left / 60);
  return (
    <div className="fokus br">
      <section className="papan e-room" style={tint('biru')}>
        <Board spec={text(left > 60 ? minutes : Math.ceil(left))} color="biru" cell={[13, 7.5]} carry quick={left <= 60} />
        <p>{left > 60 ? 'menit lagi' : 'detik lagi'}</p>
      </section>
      <main className="isi" id="main-content">
        <div />
        <div className="akhir">
          <h1>Tahap {next - 1} terkirim. Istirahat dulu.</h1>
          <p className="p">
            Tahap {next} dari {exam?.totalStages ?? 3} dibuka sendiri begitu waktunya habis: {exam?.questionsPerStage ?? 12} soal, {exam?.durationPerStage ?? 30} menit. Kamu boleh berdiri dan minum, asal kembali tepat waktu. Waktu tahap berikutnya
            tetap berjalan walau kamu belum membukanya.
          </p>
          <p className="e-clock" role="timer" aria-label={`Sisa istirahat ${countdown(left)}`}>
            {countdown(left)}
          </p>
          <ol className="e-stages" aria-label={`Tahap ${next - 1} dari ${exam?.totalStages ?? 3} selesai`}>
            {Array.from({ length: exam?.totalStages ?? 3 }, (_, i) => (
              <li key={i} className={i < next - 1 ? 'x' : i === next - 1 ? 'n' : ''}>
                Tahap {i + 1}
                <small>{i < next - 1 ? 'Terkirim' : i === next - 1 ? 'Berikutnya' : 'Nanti'}</small>
              </li>
            ))}
          </ol>
          {!full && (
            <button type="button" className="btn l" onClick={() => void enterFullscreen(true)}>
              Nyalakan layar penuh
            </button>
          )}
        </div>
        <div />
      </main>
    </div>
  );
};
