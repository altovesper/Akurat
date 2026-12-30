'use client';

import { CSSProperties, FC } from 'react';
import QuestionRenderer from '@/components/shared/QuestionRenderer';

/** A question of the exam bank: one text and up to five choices, A to E. */
export interface Served {
  id: string;
  stem: string;
  options: Record<string, string>;
}
export const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
const PICTURE = /!\[[^\]]*\]\([^)]+\)/;
const length = (text: string) => text.replace(/\\\w+|[{}$*_]/g, '').length;

/**
 * Shows a question exactly as it is written in the bank: the same text, in the same order, by the same renderer the bank uses.
 * Only its place on the page follows its length. Long texts, tables and pictures stand beside the choices.
 */
export const ExamQuestion: FC<{ question: Served; answer?: string; onAnswer: (key: string) => void }> = ({ question: { stem, options }, answer, onAnswer }) => {
  const keys = LETTERS.filter((k) => options[k]);
  const wide = PICTURE.test(stem) || /^\s*\|.*\|/m.test(stem) || length(stem) > 320;
  const widest = Math.max(1, ...keys.map((k) => length(options[k])));
  const short = widest <= 13 && !keys.some((k) => PICTURE.test(options[k]));
  return (
    <div className={`e-q ${wide ? 'duak' : length(stem) <= 62 ? 'sb' : 'ss'}`}>
      <div className="tny" role="heading" aria-level={1}>
        <QuestionRenderer content={stem} />
      </div>
      <div className={`opsi ${short ? 'pd' : ''}`} style={{ '--m': widest } as CSSProperties} role="group" aria-label="Pilihan jawaban">
        {keys.map((key) => (
          <button key={key} type="button" aria-pressed={answer === key} onClick={() => onAnswer(key)}>
            <i>{key}</i>
            <span>
              <QuestionRenderer content={options[key]} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
