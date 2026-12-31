'use client';

import { CSSProperties, FC } from 'react';
import QuestionRenderer from '@/components/shared/QuestionRenderer';
import type { Block } from '@/features/classroom/types';
import { Media, Prose } from '@/features/classroom/ui/rich';

/** A question of the exam bank: one text and up to five choices, A to E. */
export interface Served {
  id: string;
  /** A story or data to read before the question. */
  intro?: string;
  stem: string;
  media?: Block[];
  options: Record<string, string>;
}
export const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
const PICTURE = /!\[[^\]]*\]\([^)]+\)/;
const length = (text: string) => text.replace(/\\\w+|[{}$*_]/g, '').length;

/**
 * Shows a question exactly as it is written in the bank: the same text, in the same order, by the same renderer the bank uses.
 * Only its place on the page follows its length. Long texts, tables, pictures and videos stand beside the choices.
 */
export const ExamQuestion: FC<{ question: Served; answer?: string; onAnswer: (key: string) => void }> = ({ question: { intro = '', stem, media = [], options }, answer, onAnswer }) => {
  const keys = LETTERS.filter((k) => options[k]);
  const wide = PICTURE.test(stem) || /^\s*\|.*\|/m.test(stem) || length(stem) > 320;
  const widest = Math.max(1, ...keys.map((k) => length(options[k])));
  const pictures = keys.some((k) => PICTURE.test(options[k]));
  const short = widest <= 13 && !pictures;
  const beside = media.length > 0 || intro.length > 60;
  const ask = (
    <>
      {intro && !beside && (
        <div className="crt">
          <Prose text={intro} />
        </div>
      )}
      <div className="tny" role="heading" aria-level={1}>
        <QuestionRenderer content={stem} />
      </div>
      <div className={`opsi ${short ? 'pd' : ''} ${pictures ? 'gb' : ''}`} style={{ '--m': widest } as CSSProperties} role="group" aria-label="Pilihan jawaban">
        {keys.map((key) => (
          <button key={key} type="button" aria-pressed={answer === key} onClick={() => onAnswer(key)}>
            <i>{key}</i>
            <span>
              <QuestionRenderer content={options[key]} />
            </span>
          </button>
        ))}
      </div>
    </>
  );
  if (beside)
    return (
      <div className="e-q duak">
        <div className="mds">
          {intro && (
            <div className="crt">
              <Prose text={intro} />
            </div>
          )}
          <Media blocks={media} eager />
          {media.some((b) => b.type === 'link') && <p className="p">Membuka tautan tercatat sebagai keluar dari halaman ujian.</p>}
        </div>
        <div>{ask}</div>
      </div>
    );
  return (
    <div className={`e-q ${wide ? 'duak' : length(stem) <= 62 ? 'sb' : 'ss'}`}>{ask}</div>
  );
};
