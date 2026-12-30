'use client';

import { FC, useState } from 'react';
import { Board } from '../board/Board';
import { readExpression } from '../board/chemistry';
import { tint } from '../board/palette';
import { sectionTitle, withoutHeading } from '../headings';
import type { Block, BoardSpec, Material, MaterialDetail, Question } from '../types';
import { Options } from '../ui/question';
import { Line, Markdown, Media, Prose } from '../ui/rich';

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

/** One part of a reading, the same for a student who reads it and a teacher who looks it over. */
export const SectionBody: FC<{ section: MaterialDetail['sections'][number]; material: Material; first: boolean; color: string }> = ({ section: s, material: m, first, color }) => {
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

export const sectionNames = (data: MaterialDetail) => data.sections.map((s) => sectionTitle(s.title) || firstWords(s.blocks));
