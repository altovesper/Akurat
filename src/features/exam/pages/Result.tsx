'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CSSProperties, FC, useCallback, useEffect, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { count, day, millis } from '@/features/admin/format';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { Page } from '@/features/classroom/shell/Page';
import { Icon } from '@/features/classroom/ui/icons';
import { Back, Section } from '@/features/classroom/ui/kit';
import { useLivePoll } from '@/hooks/useLivePoll';
import { DOMAINS, DOMAIN_ABOUT, DOMAIN_NAME, GRADES, PASS, PATH } from '@/lib/exam-path';
import type { MSATConclusions, MSATStageResponse } from '@/types/msat';
import { Refusal, useCall, useParticipant, usePastExams } from '../data';
import { GRADE_WORDS, RISING, levelOf, rankOf, type Grade } from '../grades';
import { COLOR, Road, RoadKey, legsOf, passed, roadWords, total, type Leg } from '../Road';

interface Standing {
  status: string;
  terminatedReason: string | null;
  resultsReleased: boolean;
  exam: { title: string } | null;
}
interface Released {
  pendingRelease?: boolean;
  finalScore: number;
  predikat: Grade;
  stagePath: string[];
  conclusions: MSATConclusions | null;
  stageResponses: MSATStageResponse[];
  certificateGenerated: boolean;
}
const ENDED: Record<string, { title: string; text: string }> = {
  timeout: { title: 'Waktu ujiannya habis.', text: 'Yang dinilai adalah jawaban yang terakhir tersimpan. Hasilnya tampil setelah penyelenggara membukanya.' },
  tab_violations: { title: 'Ujianmu dihentikan.', text: 'Kamu terlalu sering keluar dari halaman ujian. Jawaban yang ada tetap tersimpan dan ditinjau pengawas.' },
  admin: { title: 'Ujianmu dihentikan pengawas.', text: 'Jawaban yang ada tetap tersimpan. Hasilnya tampil setelah pengawas meninjaunya.' },
};

/** One sentence on why this grade, and what the next one would have taken. */
function reason(legs: Leg[], grade: Grade): string {
  const last = legs.at(-1);
  if (!last || PATH[last.node].stage !== 3) return GRADE_WORDS[grade].how;
  const where = `Kamu sampai di soal tahap 3 tingkat ${PATH[last.node].name.toLowerCase()} dan benar ${total(last)} dari 12`;
  const up = GRADES[GRADES.indexOf(grade) - 1];
  if (passed(last)) return up ? `${where}, jadi lulus. Untuk ${up}, jalurmu di tahap sebelumnya perlu lebih tinggi.` : `${where}. Ini predikat tertinggi.`;
  return `${where}. Kurang ${PASS - total(last)} jawaban benar lagi untuk ${up}.`;
}
/** The five grades as steps, with the reached one lit. */
export const Scale: FC<{ grade: string }> = ({ grade }) => {
  const at = RISING.indexOf(grade as Grade);
  return (
    <ol className="e-scale" aria-label={`Predikat ${grade}, tingkat ${at + 1} dari 5`}>
      {RISING.map((g, i) => (
        <li key={g} className={i === at ? 'n' : i < at ? 'x' : ''} aria-current={i === at ? 'true' : undefined}>
          <span>{g}</span>
        </li>
      ))}
    </ol>
  );
};

export const ExamResult: FC<{ id: string }> = ({ id }) => {
  const router = useRouter();
  const { user } = useParticipant();
  const { call } = useCall();
  const past = usePastExams();
  const [standing, setStanding] = useState<Standing | null>(null);
  const [result, setResult] = useState<Released | null>(null);
  const [lost, setLost] = useState(false);
  const finished = useRef(false);
  const look = useCallback(async () => {
    try {
      const s = await call<Standing>(`/api/msat/sessions/${id}`);
      if (s.status !== 'completed') return void router.replace(s.status === 'on_break' ? `/exam/break/${id}` : s.status === 'in_progress' ? `/exam/session/${id}` : '/exam');
      setLost(false);
      // The first visit also finishes the paper, in case that call was lost right after the exam.
      if (!finished.current || s.resultsReleased) {
        const r = await call<Released>(`/api/msat/sessions/${id}/complete`, { method: 'POST' }).catch((error) => {
          // An exam that was stopped before anything was sent has nothing to grade.
          if (error instanceof Refusal && error.status === 422) return null;
          throw error;
        });
        finished.current = true;
        if (r && !r.pendingRelease) setResult(r);
      }
      setStanding(s);
    } catch (error) {
      if (error instanceof Refusal && (error.status === 404 || error.status === 403)) router.replace('/exam');
      else setLost(true);
    }
  }, [call, id, router]);
  const uid = user?.uid;
  useEffect(() => {
    if (uid) void look();
  }, [uid, look]);
  useLivePoll(look, 5000, !result);

  if (lost && !standing) return <DataTrouble retry={look} />;
  if (!standing) return <PageLoader />;
  const title = standing.exam?.title ?? 'AKURAT Exam';
  const row = past.data?.history.find((h) => h.sessionId === id);
  if (!result) {
    const ended = ENDED[standing.terminatedReason ?? ''];
    return (
      <Page title={title} scene="examResult">
        <div className="e-held">
          <section style={tint('biru')}>
            <Board spec={text('Terkirim')} color="biru" cell={[9, 6]} carry />
          </section>
          <div>
            <h1>{ended?.title ?? 'Selesai. Jawabanmu sudah terkirim.'}</h1>
            <p className="p">{ended?.text ?? 'Hasilnya sedang ditinjau penyelenggara. Begitu dibuka, kamu mendapat pemberitahuan dan halaman ini berubah sendiri.'}</p>
            <ul className="e-next">
              <li>
                <b>Yang akan kamu lihat</b>
                Skor, predikat, jalur yang kamu lewati, serta kemampuanmu di Knowing, Applying, dan Reasoning.
              </li>
              <li>
                <b>Boleh ditutup</b>
                Halaman ini bisa dibuka lagi dari menu Hasil.
              </li>
            </ul>
            <div className="br2">
              <Link className="btn" href="/exam">
                Kembali ke beranda
              </Link>
              <Link className="btn l" href="/exam/history">
                Lihat semua hasil
              </Link>
            </div>
          </div>
        </div>
      </Page>
    );
  }

  const legs = legsOf(result.stageResponses, result.stagePath);
  const sum = legs.reduce((n, l) => n + total(l), 0);
  return (
    <Page title={title} scene="examResult">
      <Back href="/exam/history">Semua hasil</Back>
      <div className="e-top">
        <section style={tint('biru')}>
          <Board spec={text(result.finalScore)} color="biru" cell={[11, 7]} carry />
          <p>dari 100</p>
        </section>
        <div>
          <p className="e-of">
            {title}
            {millis(row?.completedAt ?? null) ? `, ${day(row!.completedAt)}` : ''}
          </p>
          <h1>Predikatmu {result.predikat}.</h1>
          <p className="e-of">Peringkat {rankOf(result.predikat)} dari 5</p>
          <Scale grade={result.predikat} />
          <p className="p">{reason(legs, result.predikat)}</p>
          <p className="p">{result.conclusions?.overall.description ?? GRADE_WORDS[result.predikat]?.able}</p>
          {result.certificateGenerated && (
            <p className="e-note">
              <Icon name="award" />
              Sertifikatmu sedang disiapkan admin. Kamu dikabari begitu terbit.
            </p>
          )}
        </div>
      </div>
      <Section title="Jalur yang kamu lewati">
        <p className="p e-lead">
          Benar {sum} dari {legs.length * 12} soal. Benar {PASS} atau lebih di satu tahap membawamu ke soal yang lebih sulit.
        </p>
        <Road legs={legs} label={roadWords(legs)} />
        <RoadKey />
      </Section>
      <Section title="Kemampuanmu">
        <div className="e-doms">
          {DOMAINS.map((d) => {
            const right = legs.reduce((n, l) => n + l.right[d], 0);
            const all = legs.length * 4;
            const said = result.conclusions?.[d];
            const percent = said?.score ?? Math.round((right / Math.max(1, all)) * 100);
            return (
              <article key={d} style={{ '--c': COLOR[d] } as CSSProperties}>
                <h3>
                  {DOMAIN_NAME[d]} <small>{DOMAIN_ABOUT[d]}</small>
                </h3>
                <p className="n">
                  <b>{percent}%</b> {right} dari {all} benar, {(said?.level ?? levelOf(percent)).toLowerCase()}
                </p>
                <div className="d" aria-hidden="true">
                  {legs.map((l) => (
                    <span key={l.node}>
                      {[0, 1, 2, 3].map((i) => (
                        <i key={i} className={i < l.right[d] ? 'x' : ''} />
                      ))}
                    </span>
                  ))}
                </div>
                <p>{said?.description.replace(/\bstage\b/g, 'tahap')}</p>
              </article>
            );
          })}
        </div>
      </Section>
      <Section title="Rincian tiap tahap">
        <div className="e-scroll">
          <table className="e-tbl">
            <thead>
              <tr>
                <th>Tahap</th>
                <th>Tingkat soal</th>
                {DOMAINS.map((d) => (
                  <th key={d} className="r hp0">
                    {DOMAIN_NAME[d]}
                  </th>
                ))}
                <th className="r">Benar</th>
                <th className="r">Waktu</th>
                <th>Hasil</th>
              </tr>
            </thead>
            <tbody>
              {legs.map((l, i) => {
                const spent = result.stageResponses[i]?.questions?.reduce((n, q) => n + (q.timeSpentMs || 0), 0) ?? 0;
                return (
                  <tr key={l.node}>
                    <td>{PATH[l.node].stage}</td>
                    <td>{PATH[l.node].name}</td>
                    {DOMAINS.map((d) => (
                      <td key={d} className="r hp0">
                        {l.right[d]}/4
                      </td>
                    ))}
                    <td className="r">
                      <b>{total(l)}/12</b>
                    </td>
                    <td className="r">{spent < 60_000 ? `${Math.round(spent / 1000)} detik` : `${count(Math.round(spent / 60_000))} menit`}</td>
                    <td>{passed(l) ? 'Lulus' : 'Belum lulus'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Arti lima predikat">
        <Grades now={result.predikat} />
      </Section>
    </Page>
  );
};

export const Grades: FC<{ now?: string }> = ({ now }) => (
  <dl className="e-grades">
    {GRADES.map((g) => (
      <div key={g} className={g === now ? 'n' : ''}>
        <dt>
          {g}
          {g === now && <small>Predikatmu</small>}
        </dt>
        <dd>
          <b>{GRADE_WORDS[g].how}</b>
          {GRADE_WORDS[g].able}
        </dd>
      </div>
    ))}
  </dl>
);
