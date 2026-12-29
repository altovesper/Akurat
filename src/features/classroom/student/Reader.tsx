'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { Board, text, type BoardHandle } from '../board/Board';
import { sectionTitle, withoutHeading } from '../headings';
import { readExpression } from '../board/chemistry';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import type { Block, BoardSpec, Question } from '../types';
import { SheetFrame, useSheet } from '../ui/Sheet';
import { Icon } from '../ui/icons';
import { Mark, coverOf, materialColor } from '../ui/kit';
import { Options } from '../ui/question';
import { Line, Media, Prose, keyword } from '../ui/rich';

type Quiz = Extract<Block, { type: 'question' }>;
const isQuiz = (b: Block): b is Quiz => b.type === 'question';
const asQuestion = (q: Quiz, i: number): Question => ({ id: `q${i}`, kind: 'single', intro: '', stem: q.stem, media: [], options: q.options.map((o, n) => ({ key: String(n), text: o })) });
const firstWords = (blocks: Block[]) => {
  const first = blocks.find((b) => b.type === 'text' || b.type === 'markdown');
  return first && 'text' in first ? first.text.replace(/[*#>`]/g, '').trim().split(/(?<=[.!?])\s/)[0].slice(0, 80) : 'Bagian';
};

/** One part at a time, with a board that follows the text. */
export const Reader: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const router = useRouter();
  const { act } = useAct();
  const { open } = useSheet();
  const { data, error, mutate } = useView('material', { id }, 0);
  const material = room.materials.find((m) => m.id === id);
  const [at, setAt] = useState<number | null>(null);
  const [word, setWord] = useState<string | null>(null);
  const [slide, setSlide] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const board = useRef<BoardHandle>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const student = room.me.role === 'student';
  const home = student ? '/materi' : '/teacher/materials';

  useEffect(() => {
    if (!data || at !== null) return;
    const next = data.sections.findIndex((s) => !s.read);
    setAt(student && next > 0 ? next : 0);
  }, [data, at, student]);
  useEffect(() => {
    if (material) document.title = `${material.title} | AKURAT`;
  }, [material]);
  const section = data && at !== null ? data.sections[at] : undefined;
  const cover = useMemo(() => (material ? coverOf(material) : text('?')), [material]);
  const spec = useMemo((): BoardSpec => {
    if (word) return text(word);
    const own = section?.blocks.find((b) => b.type === 'board');
    if (own && own.type === 'board') {
      const s = own.board;
      return slide === null ? s : s.kind === 'graph' ? { ...s, a: slide } : s.kind === 'count' ? { ...s, lit: slide } : s;
    }
    const strong = section?.blocks.map((b) => (b.type === 'text' ? keyword(b.text) : undefined)).find((k) => k && k.length <= 24);
    return strong && !(cover.kind === 'photo' && cover.plain) ? text(strong) : cover;
  }, [word, slide, section, cover]);

  if (error && !data)
    return error.message === '404' || !material ? (
      <Missing home={home} />
    ) : (
      <DataTrouble retry={async () => { await mutate(); }} />
    );
  if (!data || at === null) return <PageLoader />;
  if (!material || !data.sections.length) return <Missing home={home} />;

  const color = materialColor(material);
  const go = (next: number) => {
    setAt(next);
    setWord(null);
    setSlide(null);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };
  const total = data.sections.length;

  if (at >= total) {
    const topic = room.topics.find((t) => t.id === material.topicId);
    const level = topic ? topic.practice.findIndex((n) => n > 0) : -1;
    return (
      <div className="fokus br">
        <main className="isi" id="main-content">
          <div />
          <div className="akhir">
            <h1 ref={heading} tabIndex={-1}>
              <Line>{material.title}</Line> <Mark>selesai.</Mark>
            </h1>
            <p className="p">{student ? `Di halaman Materi, bagian ini sekarang berwarna penuh.${level < 0 ? '' : ' Coba soalnya selagi masih ingat.'}` : 'Begini materi ini terlihat oleh siswamu.'}</p>
            <div className="br2">
              {student && topic && level >= 0 && (
                <Link className="btn" href={`/latihan/${topic.id}/${level + 1}`}>
                  Latihan {topic.name}
                </Link>
              )}
              <Link className="btn l" href={home}>
                Semua materi
              </Link>
              <button type="button" className="lk" onClick={() => go(0)}>
                Baca lagi dari awal
              </button>
            </div>
          </div>
          <div />
        </main>
        <section className="papan" style={tint(color)}>
          <Board spec={cover} color={color} cell={[13, 7.5]} carry />
        </section>
      </div>
    );
  }

  const quizzes = section!.blocks.filter(isQuiz);
  const key = (i: number) => `${section!.id}:${i}`;
  const ready = quizzes.every((_, i) => answers[key(i)] !== undefined);
  const last = quizzes.length ? quizzes[quizzes.length - 1] : undefined;
  const lastAnswer = last ? answers[key(quizzes.length - 1)] : undefined;
  const own = section!.blocks.find((b) => b.type === 'board');
  const slider =
    word || !own || own.type !== 'board'
      ? null
      : own.board.kind === 'count'
        ? { max: own.board.total, step: 1, value: slide ?? own.board.lit, name: 'Yang diwarnai' }
        : own.board.kind === 'graph' && readExpression(own.board.formula)?.slides
          ? { max: 2, step: 0.05, value: slide ?? own.board.a ?? 1, name: own.board.name || 'Nilai a' }
          : null;
  const next = async () => {
    if (student && !section!.read) {
      const done = at === total - 1;
      const saved = act('material.read', { sectionId: section!.id }, { refresh: done });
      void mutate({ ...data, sections: data.sections.map((s, i) => (i === at ? { ...s, read: true } : s)) }, { revalidate: false });
      void saved;
    }
    go(at + 1);
  };
  const contents = () =>
    open(
      <SheetFrame title={<Line>{material.title}</Line>}>
        {data.objectives.length > 0 && at === 0 && (
          <>
            <h3>Setelah membaca, kamu bisa</h3>
            <ul className="tjl">
              {data.objectives.map((o) => (
                <li key={o}>
                  <Line>{o}</Line>
                </li>
              ))}
            </ul>
          </>
        )}
        <ContentsList items={data.sections.map((s) => ({ id: s.id, read: s.read, name: sectionTitle(s.title) || firstWords(s.blocks) }))} at={at} onPick={go} />
      </SheetFrame>,
    );
  return (
    <div className="fokus br">
      <main className="isi" id="main-content">
        <div className="jejak">
          <button type="button" className="tt" onClick={() => (window.history.length > 1 && document.referrer !== '' ? router.back() : router.push(home))}>
            <Icon name="close" />
            <span>Tutup</span>
          </button>
          <button type="button" className="lk" onClick={contents}>
            Daftar isi
          </button>
          <ol aria-label={`Bagian ${at + 1} dari ${total}`}>
            {data.sections.map((s, i) => (
              <li key={s.id} className={`o ${i < at ? 'ok' : i === at ? 'ini' : ''}`} />
            ))}
          </ol>
        </div>
        <div className="tgh">
          <h1 ref={heading} tabIndex={-1} className={`${at ? 'sr' : ''} ${material.title.length > 44 ? 'pj' : ''}`}>
            <Line>{material.title}</Line>
          </h1>
          {sectionTitle(section!.title) && section!.title.toLowerCase() !== material.title.toLowerCase() && (
            <h2 className="bgj">
              <Line>{section!.title}</Line>
            </h2>
          )}
          <div className="kata">
            {!at && material.summary && !section!.blocks.some((b) => b.type !== 'markdown' || withoutHeading(b.text, section!.title, material.title).trim()) && <p>{material.summary}</p>}
            {section!.blocks.map((b, i) =>
              isQuiz(b) || (b.type === 'board' && b === own) ? null : b.type === 'text' ? (
                <Prose
                  key={i}
                  text={b.text}
                  active={word}
                  onKeyword={(k) => {
                    setWord(k);
                    board.current?.ripple();
                  }}
                />
              ) : (
                <Media key={i} blocks={[b.type === 'markdown' ? { ...b, text: withoutHeading(b.text, section!.title, material.title) } : b]} color={color} />
              ),
            )}
          </div>
          {quizzes.map((q, i) => (
            <section key={i}>
              <h2 className="tnq">
                <Line>{q.stem}</Line>
              </h2>
              <Options
                question={asQuestion(q, i)}
                answer={answers[key(i)] === undefined ? null : [answers[key(i)]]}
                check={answers[key(i)] === undefined ? null : { ok: answers[key(i)] === String(q.answer), answer: [String(q.answer)] }}
                onAnswer={(a) => {
                  if (!a) return;
                  setAnswers({ ...answers, [key(i)]: a[0] });
                  board.current?.ripple();
                }}
              />
            </section>
          ))}
        </div>
        <div className="bwh" aria-live="polite">
          {last && lastAnswer !== undefined && (
            <p>
              <b>{lastAnswer === String(last.answer) ? 'Benar.' : 'Belum tepat.'}</b> <Line>{last.explanation}</Line>
            </p>
          )}
          {at > 0 && (
            <button type="button" className="btn l" onClick={() => go(at - 1)}>
              Kembali
            </button>
          )}
          <button type="button" className="btn" disabled={!ready} onClick={() => void next()}>
            {at === total - 1 ? 'Selesai' : 'Lanjut'}
          </button>
        </div>
      </main>
      <section className="papan" style={tint(color)}>
        <Board ref={board} spec={spec} color={color} cell={[13, 7.5]} carry quick={slide !== null} />
        {slider && (
          <label className="geser">
            {slider.name}
            <input type="range" min={0} max={slider.max} step={slider.step} value={slider.value} onChange={(e) => setSlide(Number(e.target.value))} />
            <output>{String(slider.value).replace('.', ',')}</output>
          </label>
        )}
      </section>
    </div>
  );
};

const ContentsList: FC<{ items: Array<{ id: string; read: boolean; name: string }>; at: number; onPick: (i: number) => void }> = ({ items, at, onPick }) => {
  const { close } = useSheet();
  return (
    <ol className="dfi">
      {items.map((s, i) => (
        <li key={s.id}>
          <button
            type="button"
            aria-current={i === at ? 'true' : undefined}
            onClick={() => {
              close();
              onPick(i);
            }}>
            <span className={`o ${s.read ? 'ok' : ''} ${i === at ? 'ini' : ''}`} />
            <span>
              <Line>{s.name}</Line>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
};

const Missing: FC<{ home: string }> = ({ home }) => (
  <div className="fokus br">
    <main className="isi" id="main-content">
      <div />
      <div className="akhir">
        <h1>Materi ini belum bisa dibaca.</h1>
        <p className="p">Mungkin gurumu sedang memperbaikinya, atau materinya sudah dihapus.</p>
        <div className="br2">
          <Link className="btn" href={home}>
            Semua materi
          </Link>
        </div>
      </div>
      <div />
    </main>
    <section className="papan" style={tint('ungu')}>
      <Board spec={text('?')} color="ungu" cell={[13, 7.5]} />
    </section>
  </div>
);
