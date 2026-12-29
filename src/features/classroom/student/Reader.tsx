'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { Board, text } from '../board/Board';
import { readExpression } from '../board/chemistry';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { sectionTitle, withoutHeading } from '../headings';
import { usePagesOf, useSwipe } from '../reader/pages';
import type { Block, BoardSpec, Material, MaterialDetail, Question } from '../types';
import { SheetFrame, useSheet } from '../ui/Sheet';
import { Icon } from '../ui/icons';
import { Mark, MaterialTile, coverOf, materialColor } from '../ui/kit';
import { Options } from '../ui/question';
import { Line, Markdown, Media, Prose } from '../ui/rich';
import { readable } from './Home';

type Quiz = Extract<Block, { type: 'question' }>;
const asQuestion = (q: Quiz, id: string): Question => ({ id, kind: 'single', intro: '', stem: q.stem, media: [], options: q.options.map((o, n) => ({ key: String(n), text: o })) });
const firstWords = (blocks: Block[]) => {
  const first = blocks.find((b) => b.type === 'text' || b.type === 'markdown');
  return first && 'text' in first ? first.text.replace(/[*#>`]/g, '').trim().split(/(?<=[.!?])\s/)[0].slice(0, 80) : 'Bagian';
};

/** A question inside the text, with its explanation right below. */
const QuizBlock: FC<{ quiz: Quiz; id: string }> = ({ quiz, id }) => {
  const [answer, setAnswer] = useState<string | null>(null);
  const right = String(quiz.answer);
  const short = quiz.options.length === 4 && quiz.options.every((o) => o.length < 10);
  return (
    <section className="bk-tanya">
      <h3>
        <Line>{quiz.stem}</Line>
      </h3>
      <div className={short ? 'pdk' : ''}>
      <Options question={asQuestion(quiz, id)} answer={answer === null ? null : [answer]} check={answer === null ? null : { ok: answer === right, answer: [right] }} onAnswer={(a) => a && setAnswer(a[0])} />
      </div>
      <p className="bk-bahas" aria-live="polite">
        {answer !== null && (
          <>
            <b>{answer === right ? 'Benar.' : 'Belum tepat.'}</b> <Line>{quiz.explanation}</Line>
          </>
        )}
      </p>
    </section>
  );
};

/** Graphs and counts can be moved by the reader. */
const LiveBoard: FC<{ spec: BoardSpec; color: string }> = ({ spec, color }) => {
  const [value, setValue] = useState<number | null>(null);
  const slider =
    spec.kind === 'count'
      ? { max: spec.total, step: 1, value: value ?? spec.lit, name: 'Yang diwarnai' }
      : spec.kind === 'graph' && readExpression(spec.formula)?.slides
        ? { max: 2, step: 0.05, value: value ?? spec.a ?? 1, name: spec.name || 'Nilai a' }
        : null;
  const shown = value === null ? spec : spec.kind === 'graph' ? { ...spec, a: value } : spec.kind === 'count' ? { ...spec, lit: value } : spec;
  return (
    <div className="bk-papan" style={tint(color)}>
      <Board spec={shown} color={color} cell={[8, 6]} quick={value !== null} />
      {slider && (
        <label className="geser">
          {slider.name}
          <input type="range" min={0} max={slider.max} step={slider.step} value={slider.value} onChange={(e) => setValue(Number(e.target.value))} />
          <output>{String(slider.value).replace('.', ',')}</output>
        </label>
      )}
    </div>
  );
};

const SectionBody: FC<{ section: MaterialDetail['sections'][number]; material: Material; first: boolean; color: string }> = ({ section: s, material: m, first, color }) => {
  const title = sectionTitle(s.title);
  return (
    <>
      {title && title.toLowerCase() !== m.title.toLowerCase() && (
        <h2>
          <Line>{title}</Line>
        </h2>
      )}
      {s.blocks.map((b, i) => {
        if (b.type === 'question') return <QuizBlock key={i} quiz={b} id={`${s.id}${i}`} />;
        if (b.type === 'board') return b.board.kind === 'text' || b.board.kind === 'pattern' ? null : <LiveBoard key={i} spec={b.board} color={color} />;
        if (b.type === 'text') return <Prose key={i} text={b.text} />;
        if (b.type === 'markdown') {
          const left = withoutHeading(b.text, s.title, m.title).trim();
          return left ? <Markdown key={i} text={left} /> : null;
        }
        return <Media key={i} blocks={[b]} color={color} eager />;
      })}
      {!first && !s.blocks.length && <p />}
    </>
  );
};

interface BookProps {
  material: Material;
  data: MaterialDetail;
  start: number;
  student: boolean;
  onRead: (ids: string[]) => void;
  onDone: () => void;
  onClose: () => void;
}
/** The whole reading as pages that fill the screen: two columns on a laptop, one on a phone. */
const Book: FC<BookProps> = ({ material: m, data, start, student, onRead, onDone, onClose }) => {
  const { open } = useSheet();
  const frame = useRef<HTMLElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const color = materialColor(m);
  const { page, pages, from, to, ready, go, goSection } = usePagesOf(frame, flow, start, m.id);
  const now = Math.max(0, from.findLastIndex((x) => x <= page));
  const names = useMemo(() => data.sections.map((s) => sectionTitle(s.title) || firstWords(s.blocks)), [data]);

  const turn = useCallback(
    (by: number) => {
      if (by > 0) {
        if (student) onRead(data.sections.filter((s, i) => !s.read && (to[i] ?? 0) <= page).map((s) => s.id));
        if (page >= pages - 1) return onDone();
      }
      go(page + by);
    },
    [student, onRead, data, to, page, pages, onDone, go],
  );
  useSwipe(frame, turn);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as Element).closest?.('input, textarea, select, [role=radiogroup], iframe')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [turn]);

  const contents = () => open(<Contents title={m.title} items={data.sections.map((s, i) => ({ id: s.id, read: s.read, name: names[i], page: (from[i] ?? 0) + 1 }))} at={now} onPick={goSection} />, 'sdg');
  return (
    <div className="buku" style={tint(color)}>
      <header className="bk-atas">
        <button type="button" className="tt" onClick={onClose}>
          <Icon name="close" />
          <span>Tutup</span>
        </button>
        <p>
          <b>
            <Line>{m.title}</Line>
          </b>
          {page > 0 && names[now] !== m.title && (
            <span>
              <Line>{names[now]}</Line>
            </span>
          )}
        </p>
        <button type="button" className="lk" onClick={contents}>
          Daftar isi
        </button>
      </header>
      <main className="bk-isi" id="main-content" ref={frame}>
        <div className={`bk-alir ${ready ? 'siap' : ''}`} ref={flow}>
          {data.sections.map((s, i) => (
            <article key={s.id} className="bk-bab">
              {!i && (
                <div className="bk-buka">
                  <div className="buku-sampul">
                    <Board spec={coverOf(m)} color={color} cell={[8, 5.5]} />
                  </div>
                  <h1 className={m.title.length > 34 ? 'pj' : ''}>
                    <Line>{m.title}</Line>
                  </h1>
                  {m.summary && (
                    <p>
                      <Line>{m.summary}</Line>
                    </p>
                  )}
                </div>
              )}
              {!i && data.objectives.length > 0 && (
                <div className="bk-tuju">
                  <h3>Setelah membaca, kamu bisa</h3>
                  <ul>
                    {data.objectives.map((o) => (
                      <li key={o}>
                        <Line>{o}</Line>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <SectionBody section={s} material={m} first={!i} color={color} />
            </article>
          ))}
        </div>
      </main>
      <footer className="bk-bawah">
        <button type="button" className="btn l" onClick={() => turn(-1)} disabled={!page}>
          Kembali
        </button>
        <ol className={pages > 24 ? 'rpt' : ''} aria-hidden="true">
          {Array.from({ length: pages }, (_, i) => (
            <li key={i} className={`${i < page ? 'ok' : i === page ? 'ini' : ''} ${from.includes(i) ? 'bab' : ''}`} />
          ))}
        </ol>
        <p aria-live="polite">
          <span className="sr">Halaman </span>
          {page + 1} dari {pages}
        </p>
        <button type="button" className="btn" onClick={() => turn(1)}>
          {page >= pages - 1 ? 'Selesai' : 'Lanjut'}
        </button>
      </footer>
    </div>
  );
};

export const Reader: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const router = useRouter();
  const { act } = useAct();
  const { data, error, mutate } = useView('material', { id }, 0);
  const material = room.materials.find((m) => m.id === id);
  const [start, setStart] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const student = room.me.role === 'student';
  const home = student ? '/materi' : '/teacher/materials';

  useEffect(() => {
    if (!data || start !== null) return;
    const next = data.sections.findIndex((s) => !s.read);
    setStart(student && next > 0 ? next : 0);
  }, [data, start, student]);
  useEffect(() => {
    if (material) document.title = `${material.title} | AKURAT`;
  }, [material]);

  const read = useCallback(
    (ids: string[]) => {
      if (!ids.length || !data) return;
      const left = data.sections.filter((s) => !s.read && !ids.includes(s.id)).length;
      ids.forEach((sectionId, i) => void act('material.read', { sectionId }, { refresh: !left && i === ids.length - 1 }));
      void mutate({ ...data, sections: data.sections.map((s) => (ids.includes(s.id) ? { ...s, read: true } : s)) }, { revalidate: false });
    },
    [data, act, mutate],
  );
  const finish = useCallback(() => setDone(true), []);

  if (error && !data)
    return error.message === '404' || !material ? (
      <Missing home={home} />
    ) : (
      <DataTrouble retry={async () => { await mutate(); }} />
    );
  if (!data || start === null) return <PageLoader />;
  if (!material || !data.sections.length) return <Missing home={home} />;
  const close = () => (window.history.length > 1 && document.referrer !== '' ? router.back() : router.push(home));
  if (!done) return <Book key={material.id} material={material} data={data} start={start} student={student} onRead={read} onDone={finish} onClose={close} />;

  const topic = room.topics.find((t) => t.id === material.topicId);
  const level = topic ? topic.practice.findIndex((n) => n > 0) : -1;
  const others = readable(room).filter((m) => m.id !== material.id && m.subject === material.subject);
  const next = [...others.filter((m) => m.read < m.sections), ...others.filter((m) => m.read >= m.sections)].slice(0, 3);
  return (
    <div className="buku tamat" style={tint(materialColor(material))}>
      <header className="bk-atas">
        <button type="button" className="tt" onClick={close}>
          <Icon name="close" />
          <span>Tutup</span>
        </button>
      </header>
      <main className="bk-tamat" id="main-content">
        <div>
          <h1>
            <Line>{material.title}</Line> <Mark>selesai.</Mark>
          </h1>
          <p className="p">{student ? `Di halaman Materi, ubinnya sekarang berwarna penuh.${level < 0 ? '' : ' Coba soalnya selagi masih ingat.'}` : 'Begini materi ini terlihat oleh siswamu.'}</p>
          <div className="br2">
            {student && topic && level >= 0 && (
              <Link className="btn" href={`/latihan/${topic.id}/${level + 1}`}>
                Latihan {topic.name}
              </Link>
            )}
            <Link className="btn l" href={home}>
              Semua materi
            </Link>
            <button
              type="button"
              className="lk"
              onClick={() => {
                setStart(0);
                setDone(false);
              }}>
              Baca lagi dari awal
            </button>
          </div>
        </div>
        {next.length > 0 && (
          <section>
            <h2>Lanjut baca</h2>
            <div className="dinding">
              {next.map((m) => (
                <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} fill={student ? undefined : 1} />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};

const Contents: FC<{ title: string; items: Array<{ id: string; read: boolean; name: string; page: number }>; at: number; onPick: (i: number) => void }> = ({ title, items, at, onPick }) => {
  const { close } = useSheet();
  return (
    <SheetFrame title={<Line>{title}</Line>}>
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
              <small>{s.page}</small>
            </button>
          </li>
        ))}
      </ol>
    </SheetFrame>
  );
};

const Missing: FC<{ home: string }> = ({ home }) => (
  <div className="buku tamat" style={tint('ungu')}>
    <main className="bk-tamat" id="main-content">
      <div>
        <h1>Materi ini belum bisa dibaca.</h1>
        <p className="p">Mungkin gurumu sedang memperbaikinya, atau materinya sudah dihapus.</p>
        <div className="br2">
          <Link className="btn" href={home}>
            Semua materi
          </Link>
        </div>
      </div>
      <div className="bk-kosong">
        <Board spec={text('?')} color="ungu" cell={[11, 7]} />
      </div>
    </main>
  </div>
);
