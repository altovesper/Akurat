'use client';

import Link from 'next/link';
import { FC } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { clock, day, millis, shortDay } from '@/features/admin/format';
import { text } from '@/features/classroom/board/Board';
import { Page } from '@/features/classroom/shell/Page';
import { Icon } from '@/features/classroom/ui/icons';
import { Empty, Head, NumberTile, Row, Section, usePages } from '@/features/classroom/ui/kit';
import { usePastExams, type PastExam } from '../data';
import { RISING, type Grade } from '../grades';

/** The grade of every exam, from the first to the last, on a five-step ladder. */
const Climb: FC<{ exams: PastExam[] }> = ({ exams }) => {
  const shown = exams.slice(0, 8).reverse();
  return (
    <div className="e-climb" style={{ '--n': shown.length } as React.CSSProperties} role="img" aria-label={shown.map((e) => `${e.examTitle}: ${e.predikat}`).join('. ')}>
      <ul aria-hidden="true">
        {[...RISING].reverse().map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ul>
      {shown.map((e) => {
        const at = RISING.indexOf(e.predikat as Grade);
        return (
          <Link key={e.sessionId} href={`/exam/results/${e.sessionId}`} aria-label={`${e.examTitle}, skor ${e.finalScore}, predikat ${e.predikat}`}>
            {[4, 3, 2, 1, 0].map((i) => (
              <i key={i} className={i === at ? 'n' : i < at ? 'x' : ''}>
                {i === at ? e.finalScore : ''}
              </i>
            ))}
            <small>{shortDay(e.completedAt)}</small>
          </Link>
        );
      })}
    </div>
  );
};

export const ExamHistory: FC = () => {
  const { data, error, mutate } = usePastExams();
  const all = data?.history ?? [];
  const [rows, pager] = usePages(all);
  if (!data) return error ? <DataTrouble retry={() => mutate()} /> : <PageLoader />;
  const open = all.filter((e) => e.resultsReleased && e.predikat);
  const best = [...open].sort((a, b) => (b.finalScore ?? 0) - (a.finalScore ?? 0))[0];
  return (
    <Page title="Hasil ujian" scene="examResult">
      <Head title="Hasil ujian">{open.length ? `Skor terbaikmu ${best.finalScore}, dari ${best.examTitle}.` : 'Semua ujian yang selesai kamu kerjakan.'}</Head>
      {!all.length ? (
        <Empty
          board={text('0')}
          color="biru"
          title="Belum ada ujian yang selesai"
          action={
            <Link className="btn" href="/exam">
              Masukkan kode ujian
            </Link>
          }
        >
          Setelah kamu mengerjakan ujian pertamamu, skor, predikat, dan jalurnya tersimpan di sini.
        </Empty>
      ) : (
        <div className="e-cols">
          <section>
            {rows.map((e) => (
              <Row
                key={e.sessionId}
                tile={
                  <NumberTile color="biru" look={e.resultsReleased ? '' : 'md1'}>
                    {e.resultsReleased && e.finalScore !== null ? e.finalScore : <Icon name="clock" />}
                  </NumberTile>
                }
                title={e.examTitle}
                sub={millis(e.completedAt) ? `${day(e.completedAt)}, ${clock(e.completedAt)}` : ''}
                end={e.resultsReleased ? (e.predikat ?? 'Lihat') : 'Belum dibuka'}
                strong={e.resultsReleased}
                href={`/exam/results/${e.sessionId}`}
              />
            ))}
            {pager}
          </section>
          {open.length > 1 && (
            <Section title="Predikatmu dari waktu ke waktu">
              <Climb exams={open} />
            </Section>
          )}
        </div>
      )}
    </Page>
  );
};
