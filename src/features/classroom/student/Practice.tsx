'use client';

import Link from 'next/link';
import { FC, useCallback, useEffect, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { Board, text, type BoardHandle } from '../board/Board';
import { colorOf, tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { activeClasses } from '../lookup';
import { isFilled } from '../scoring';
import { Page } from '../shell/Page';
import { dayInside, dayKey } from '../time';
import type { Answer, BoardSpec, PracticeCheck, Question, Topic, Workspace } from '../types';
import { Icon } from '../ui/icons';
import { Filter, Head, Mark, SearchBox, classColor, coverOf, usePages, usePhone } from '../ui/kit';
import { QuestionView, letterOf } from '../ui/question';
import { Line } from '../ui/rich';
import { Tools } from '../ui/Tools';
import { shelves } from './Materials';

export const LEVELS = ['Dasar', 'Menengah', 'Sulit'] as const;
export const topicBoard = (room: Workspace, t: Topic): BoardSpec => {
  const m = room.materials.find((x) => x.topicId === t.id && x.cover?.kind && x.cover.kind !== 'photo');
  return m ? coverOf(m) : coverOf({ title: t.name, cover: null as unknown as BoardSpec });
};

const TopicCard: FC<{ topic: Topic }> = ({ topic: t }) => {
  const room = useRoom();
  const color = colorOf('', t.id);
  return (
    <article className="ltk" style={tint(color)}>
      <Board spec={topicBoard(room, t)} color={color} cell={[7, 5]} />
      <div>
        <h3>{t.name}</h3>
        <p className="p">{t.module}</p>
        <ol className="tkt">
          {LEVELS.map((name, i) => {
            const [count, best] = [t.practice[i] ?? 0, t.best[i] ?? null];
            // The next level opens once every easier one that has questions was tried.
            const open = count > 0 && t.practice.slice(0, i).every((n, j) => !n || (t.best[j] ?? null) !== null);
            const inside = (
              <>
                <i>{best !== null ? best : <Icon name={open ? 'play' : 'lock'} />}</i>
                <b>{name}</b>
              </>
            );
            const label = `${t.name}, ${name}${best !== null ? `, nilai terbaik ${best}` : open ? ', mulai' : count ? ', selesaikan tingkat sebelumnya dulu' : ', belum ada soal'}`;
            return (
              <li key={name} className={best !== null ? 'ok' : open ? 'kini' : 'kc'}>
                {open ? (
                  <Link href={`/latihan/${t.id}/${i + 1}`} aria-label={label}>
                    {inside}
                  </Link>
                ) : (
                  <button type="button" disabled aria-label={label}>
                    {inside}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </article>
  );
};

export const StudentPractice: FC = () => {
  const room = useRoom();
  const phone = usePhone();
  const [shelf, setShelf] = useState('');
  const [query, setQuery] = useState('');
  const classes = activeClasses(room);
  const tasks = room.activities.filter((g) => g.kind === 'practice' && g.topicId && g.level && classes.some((k) => k.id === g.classId)).sort((a, b) => Number(a.result !== null) - Number(b.result !== null) || a.at.localeCompare(b.at));
  const all = room.topics.filter((t) => t.practice.some((n) => n > 0));
  const { names, of } = shelves(all);
  const q = query.toLowerCase().trim();
  const [rows, pager] = usePages(all.filter((t) => (!shelf || of(t) === shelf) && (!q || `${t.name} ${t.module}`.toLowerCase().includes(q))), phone ? 6 : 12);
  return (
    <Page title="Latihan" scene="practice">
      <Head title={<>Mau latihan <Mark color="#1e82ff">apa?</Mark></>} end={all.length > 8 && <SearchBox value={query} onChange={setQuery} label="Cari topik" />}>
        Tiap topik punya tiga tingkat. Tingkat berikutnya terbuka setelah yang sebelumnya selesai.
      </Head>
      {tasks.filter((g) => g.result === null).slice(0, 2).map((g) => {
        const k = classes.find((x) => x.id === g.classId)!;
        const topic = room.topics.find((t) => t.id === g.topicId);
        return (
          <article key={g.id} className="ltg" style={tint(classColor(k))}>
            <Board spec={topic ? topicBoard(room, topic) : text('?')} color={classColor(k)} cell={[7.5, 5.5]} />
            <div>
              <p>
                {k.teacher.name} menunggu, {dayInside(dayKey(g.at))}
              </p>
              <h2>{g.title}</h2>
              <p>{topic ? `${topic.name}, tingkat ${LEVELS[g.level! - 1].toLowerCase()}` : g.note}</p>
            </div>
            <Link className="btn ptk" href={`/latihan/${g.topicId}/${g.level}`}>
              Mulai
            </Link>
          </article>
        );
      })}
      {names.length > 1 && <Filter value={shelf} onChange={setShelf} options={[['', 'Semua'], ...names.map((n) => [n, n] as const)]} />}
      <div className="ltw">
        {rows.map((t) => (
          <TopicCard key={t.id} topic={t} />
        ))}
      </div>
      {!rows.length && <p className="p">{q ? `Tidak ada topik dengan kata “${query}”.` : 'Belum ada soal latihan.'}</p>}
      {pager}
    </Page>
  );
};

type Mark3 = 'x' | 'r' | 'b';
const spent = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} detik` : `${Math.floor(s / 60)} menit${s % 60 ? ` ${s % 60} detik` : ''}`;
};
/** Up to ten questions of one level, checked one by one. */
export const PracticeRun: FC<{ topicId: string; level: number }> = ({ topicId, level }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { data, error, mutate } = useView('practice', { topicId, level }, 0);
  const topic = room.topics.find((t) => t.id === topicId);
  // Questions come in random order, so the first answer stays until the student starts again.
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [at, setAt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [check, setCheck] = useState<(PracticeCheck & { sure: boolean }) | null>(null);
  const [marks, setMarks] = useState<Mark3[]>([]);
  const [given, setGiven] = useState<Array<{ questionId: string; answer: Answer }>>([]);
  const [tools, setTools] = useState(false);
  const [time, setTime] = useState({ from: Date.now(), took: 0 });
  const board = useRef<BoardHandle>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (data && !questions) {
      setQuestions(data.questions);
      setTime({ from: Date.now(), took: 0 });
    }
  }, [data, questions]);
  useEffect(() => {
    if (topic) document.title = `Latihan ${topic.name} | AKURAT`;
  }, [topic]);
  const q = questions?.[at];
  const verify = useCallback(
    async (sure: boolean) => {
      if (!q || busy || check || !isFilled(answer)) return;
      const result = await act('practice.check', { questionId: q.id, answer }, { refresh: false });
      if (!result) return;
      setCheck({ ...result, sure });
      setMarks((m) => [...m, !result.ok ? 'x' : sure ? 'b' : 'r']);
      setGiven((g) => [...g, { questionId: q.id, answer: answer! }]);
      setTools(false);
      board.current?.ripple();
      setTimeout(() => next.current?.focus({ preventScroll: true }));
    },
    [q, busy, check, answer, act],
  );
  useEffect(() => {
    const type = (e: KeyboardEvent) => {
      if (tools || check || !q || q.kind === 'short' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return;
      const option = q.options['abcdef'.indexOf(e.key.toLowerCase())];
      if (!option || e.key.length !== 1) return;
      setAnswer((old) => (q.kind !== 'multiple' ? [option.key] : old?.includes(option.key) ? old.filter((k) => k !== option.key) : [...(old ?? []), option.key].sort()));
    };
    window.addEventListener('keydown', type);
    return () => window.removeEventListener('keydown', type);
  }, [q, tools, check]);

  if (error && !questions) return <DataTrouble retry={async () => { await mutate(); }} />;
  if (!questions) return <PageLoader />;
  const total = questions.length;
  const restart = async () => {
    setAt(0);
    setAnswer(null);
    setCheck(null);
    setMarks([]);
    setGiven([]);
    setQuestions(null);
    await mutate(undefined, { revalidate: true });
  };
  const forward = () => {
    if (at + 1 >= total) {
      setTime((t) => ({ ...t, took: Date.now() - t.from }));
      void act('practice.finish', { topicId, level, answers: given });
    }
    setAt(at + 1);
    setAnswer(null);
    setCheck(null);
    window.scrollTo(0, 0);
  };
  const correct = marks.filter((m) => m !== 'x').length;
  const over = at >= total;
  const material = room.materials.find((m) => m.topicId === topicId && m.status === 'published');
  const spec = over ? text(total ? `${correct}/${total}` : '0') : text(check ? (q!.kind === 'short' ? check.answer[0] : check.answer.map((k) => letterOf(q!.options, k)).join(' ')) : at + 1);
  const color = over ? (correct * 2 > total ? 'biru' : 'ungu') : check ? (check.ok ? 'biru' : 'merah') : 'malam';
  const side = (
    <section className={`papan ${tools ? 'pal' : ''}`} style={tint(tools ? 'malam' : color)}>
      {tools && !over ? <Tools onClose={() => setTools(false)} /> : <Board ref={board} spec={spec} color={color} cell={[12, 6]} carry />}
    </section>
  );
  if (over) {
    const [all, unsure] = [correct === total, marks.includes('r')];
    const nextLevel = topic?.practice[level] ? level + 1 : null;
    return (
      <div className="fokus br">
        {side}
        <main className="isi" id="main-content">
          <div />
          <div className="akhir">
            {total ? (
              <>
                <h1>
                  {all ? <>Semuanya <Mark color="#1e82ff">benar.</Mark></> : correct * 2 > total ? <>Sebagian besar <Mark color="#1e82ff">paham.</Mark></> : <>Ini perlu <Mark>diulang.</Mark></>}
                </h1>
                <ol className="bl" aria-label={`${correct} dari ${total} benar`}>
                  {marks.map((m, i) => (
                    <li key={i} className={m} title={`Soal ${i + 1}: ${m === 'x' ? 'keliru' : m === 'r' ? 'benar, masih ragu' : 'benar'}`}>
                      {i + 1}
                    </li>
                  ))}
                </ol>
                <p className="p">
                  Selesai dalam {spent(time.took)}. {all && !unsure ? 'Kamu juga yakin dengan semua jawabanmu.' : `${unsure ? 'Yang kuning benar, tapi kamu masih ragu. ' : ''}${marks.includes('x') ? 'Yang merah layak dibaca lagi.' : ''}`}
                </p>
              </>
            ) : (
              <>
                <h1>Belum ada soalnya.</h1>
                <p className="p">Tingkat ini belum punya soal. Coba tingkat atau topik lain.</p>
              </>
            )}
            <div className="br2">
              {total > 0 && !all && material ? (
                <Link className="btn" href={`/materi/${material.id}`}>
                  Baca materinya
                </Link>
              ) : nextLevel && total > 0 ? (
                <Link className="btn" href={`/latihan/${topicId}/${nextLevel}`}>
                  Lanjut ke {LEVELS[nextLevel - 1]}
                </Link>
              ) : null}
              <Link className="btn l" href="/latihan">
                Kembali ke latihan
              </Link>
              {total > 0 && (
                <button type="button" className="btn l" onClick={() => void restart()}>
                  Ulangi
                </button>
              )}
            </div>
          </div>
          <div />
        </main>
      </div>
    );
  }
  const filled = isFilled(answer);
  return (
    <div className={`fokus sl ${tools ? 'al' : ''}`}>
      {side}
      <main className="isi" id="main-content">
        <div className="jejak">
          <Link href="/latihan" className="tt">
            <Icon name="close" />
            <span>Tutup</span>
          </Link>
          <button type="button" className="lk" aria-expanded={tools} onClick={() => setTools(!tools)}>
            <Icon name="tool" />
            {tools ? 'Tutup kalkulator' : 'Kalkulator'}
          </button>
          <ol aria-label={`Soal ${at + 1} dari ${total}`}>
            {questions.map((x, i) => (
              <li key={x.id} className={`o ${i < at || (i === at && check) ? 'ok' : ''} ${i === at ? 'ini' : ''}`} />
            ))}
          </ol>
        </div>
        <div className="tgh">
          <QuestionView question={q!} answer={answer} onAnswer={setAnswer} check={check} onEnter={() => void verify(true)} />
        </div>
        <div className="bwh" aria-live="polite">
          {check ? (
            <>
              <p>
                <b>{check.ok ? (check.sure ? 'Benar.' : 'Benar. Lain kali boleh lebih yakin.') : check.sure ? 'Kamu yakin, tapi belum tepat.' : 'Belum tepat.'}</b>{' '}
                {!check.ok && q!.kind !== 'short' && q!.kind !== 'multiple' && `Jawabannya ${letterOf(q!.options, check.answer[0])}. `}
                <Line>{check.explanation}</Line>
              </p>
              <button ref={next} type="button" className="btn" onClick={forward}>
                {at + 1 >= total ? 'Lihat hasil' : 'Lanjut'}
              </button>
            </>
          ) : (
            <>
              <p className="p">{filled ? 'Seberapa yakin kamu?' : ''}</p>
              <button type="button" className="btn l" disabled={!filled || busy} onClick={() => void verify(false)}>
                Masih ragu
              </button>
              <button type="button" className="btn" disabled={!filled || busy} onClick={() => void verify(true)}>
                Aku yakin
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
