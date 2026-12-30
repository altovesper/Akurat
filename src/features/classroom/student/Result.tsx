'use client';

import Link from 'next/link';
import { FC } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useRoom, useView } from '../data';
import { finishedAttempts, lastGrade, percent } from '../lookup';
import { isFilled } from '../scoring';
import { Page } from '../shell/Page';
import type { ExamReview } from '../types';
import { Icon } from '../ui/icons';
import { Back, Empty, NumberTile, Row, Section, classColor, usePages, usePhone } from '../ui/kit';
import { sayAnswer } from '../ui/question';
import { Line, Media, Prose } from '../ui/rich';
import { groupBy } from './Materials';
import { GradeHistory } from './sheets';

const PerQuestion: FC<{ questions: ExamReview['questions'] }> = ({ questions }) => {
  const phone = usePhone();
  const [rows, pager] = usePages(questions, phone ? 5 : 10);
  return (
    <section className="lbc">
      <h2>Per soal</h2>
      {rows.map((q) => (
        <div key={q.id} className="psm">
          <i className={q.ok ? 'ya' : 'no'}>
            <Icon name={q.ok ? 'check' : 'close'} />
          </i>
          <div>
            {q.intro && <Prose text={q.intro} />}
            <b>
              <Line>{q.stem}</Line>
            </b>
            <Media blocks={q.media} />
            <p>
              {isFilled(q.answer) ? (
                <>
                  Jawabanmu <Line>{sayAnswer(q.kind, q.options, q.answer)}</Line>.
                </>
              ) : (
                'Tidak dijawab.'
              )}
              {!q.ok && (
                <>
                  {' '}
                  Yang benar <Line>{sayAnswer(q.kind, q.options, q.correct)}</Line>.
                </>
              )}
            </p>
            {!q.ok && q.explanation && <Prose text={q.explanation} />}
            {!q.ok && <Media blocks={q.explanationMedia} />}
          </div>
        </div>
      ))}
      {pager}
    </section>
  );
};

export const StudentResult: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const exam = room.exams.find((e) => e.id === id);
  const klass = room.classes.find((k) => k.id === exam?.classId);
  const sent = !!exam && finishedAttempts(exam).length > 0;
  const { data, error, mutate } = useView(sent ? 'exam.review' : null, { id }, 30_000);
  const back = <Back href="/ujian">Semua ujian</Back>;
  if (!exam || !klass || !sent)
    return (
      <Page title="Hasil ujian" scene="result">
        {back}
        <Empty board={text('?')} color="ungu" title="Belum ada hasil untuk ujian ini." action={<Link className="btn" href="/ujian">Lihat semua ujian</Link>}>
          Hasilnya muncul setelah kamu mengerjakan dan gurumu membukanya.
        </Empty>
      </Page>
    );
  if (error && !data)
    return (
      <Page title={exam.title} scene="result">
        {back}
        <DataTrouble inside retry={async () => { await mutate(); }} />
      </Page>
    );
  if (!data)
    return (
      <Page title={exam.title} scene="result">
        {back}
        <p className="p" role="status">Membuka hasilnya</p>
      </Page>
    );
  const grade = lastGrade(data.grades);
  if (!data.released || !grade)
    return (
      <Page title={exam.title} scene="result">
        {back}
        <Empty
          board={text(exam.questions && exam.mode === 'fixed' ? exam.questions : klass.subject)}
          color={classColor(klass)}
          title="Hasilnya belum dibuka."
          action={
            <Link className="btn" href="/dashboard">
              Kembali ke beranda
            </Link>
          }>
          Jawabanmu untuk {exam.title} sudah diterima. Kamu dikabari begitu {klass.teacher.name} membuka hasilnya.
        </Empty>
      </Page>
    );
  const score = percent(grade);
  const color = score >= 70 ? 'biru' : 'ungu';
  const right = data.questions.filter((q) => q.ok).length;
  const topics = groupBy(data.questions, (q) => q.topic ?? 'Soal lain').map(([name, list]) => ({ name, right: list.filter((q) => q.ok).length, total: list.length, topicId: list[0].topicId }));
  const strong = topics.filter((t) => t.right === t.total);
  const weak = topics.filter((t) => t.right < t.total);
  return (
    <Page title={exam.title} scene="result">
      {back}
      <div className="hsl">
        <div className="hslp" style={tint(color)}>
          <Board spec={text(score)} color={color} cell={[10, 7]} />
        </div>
        <div>
          <h1>
            <Line>{exam.title}</Line>
          </h1>
          <p className="p">
            {exam.mode === 'adaptive' ? `Nilai dari ${topics.length} topik, dengan soal yang mengikuti jawabanmu.` : `${right} dari ${data.questions.length} soal benar.`}
          </p>
          {grade.note && <Prose text={grade.note} />}
          <GradeHistory grades={data.grades} color={color} />
          {strong.length > 0 && (
            <>
              <h2>Sudah kamu kuasai</h2>
              <ul className="atr ok">
                {strong.map((t) => (
                  <li key={t.name}>{t.name}</li>
                ))}
              </ul>
            </>
          )}
          {weak.length > 0 && (
            <>
              <h2>Perlu diulang</h2>
              {weak.map((t) => {
                const m = room.materials.find((x) => x.topicId === t.topicId && x.status === 'published');
                return (
                  <Row
                    key={t.name}
                    href={m ? `/materi/${m.id}` : undefined}
                    tile={<NumberTile color={classColor(klass)} look="md1">{`${t.right}/${t.total}`}</NumberTile>}
                    title={t.name}
                    sub={`${t.right} dari ${t.total} soal benar`}
                    end={m ? 'Baca materinya' : undefined}
                  />
                );
              })}
            </>
          )}
        </div>
      </div>
      <PerQuestion questions={data.questions} />
      <Section title="Lanjutkan dari sini">
        <div className="br2">
          <Link className="btn l" href="/latihan">
            Latihan soal
          </Link>
          <Link className="btn l" href={`/pesan?dengan=${klass.teacher.id}`}>
            Tanya {klass.teacher.name}
          </Link>
        </div>
      </Section>
    </Page>
  );
};
