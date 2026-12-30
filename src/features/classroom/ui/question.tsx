'use client';

import { FC, useId } from 'react';
import type { Answer, Kind, Option, PracticeCheck, Question } from '../types';
import { Icon } from './icons';
import { Line, Media, Prose } from './rich';

export const LETTERS = 'ABCDEFGH';
const visible = (text: string) => text.replace(/\\\w+|[{}$]/g, '').length;
const widest = (options: Option[]) => Math.max(1, ...options.map((o) => visible(o.text)));

/** "B", "A dan C", or the written answer. */
export function sayAnswer(kind: Kind, options: Option[], answer: Answer | null | undefined): string {
  if (!answer?.length) return '';
  if (kind === 'short') return answer[0];
  return answer
    .map((key) => {
      const i = options.findIndex((o) => o.key === key);
      return i < 0 ? key : options[i].text ? options[i].text : `gambar ${LETTERS[i]}`;
    })
    .join(', ');
}
export const letterOf = (options: Option[], key: string) => LETTERS[options.findIndex((o) => o.key === key)] ?? key;

interface OptionsProps {
  question: Question;
  answer: Answer | null;
  onAnswer?: (answer: Answer | null) => void;
  /** After checking: colours the right and the chosen answer. */
  check?: Pick<PracticeCheck, 'ok' | 'answer'> | null;
  /** Exams let students cross out options. */
  crossed?: string[];
  onCross?: (key: string) => void;
  onEnter?: () => void;
}
export const Options: FC<OptionsProps> = ({ question: q, answer, onAnswer, check, crossed, onCross, onEnter }) => {
  const id = useId();
  if (q.kind === 'short') {
    return (
      <div className={`isn ${check ? (check.ok ? 'ya' : 'no') : ''}`}>
        <label htmlFor={id}>Jawabanmu</label>
        <input
          id={id}
          type="text"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Tulis angka atau kata"
          disabled={!onAnswer || !!check}
          value={answer?.[0] ?? ''}
          onChange={(e) => onAnswer?.(e.target.value.trim() ? [e.target.value] : null)}
          onKeyDown={(e) => e.key === 'Enter' && onEnter?.()}
        />
        {check && !check.ok && (
          <p>
            Yang benar <b><Line>{check.answer[0]}</Line></b>
          </p>
        )}
      </div>
    );
  }
  const many = q.kind === 'multiple';
  const pictures = q.options.some((o) => o.image);
  const short = q.options.length > 0 && !pictures && widest(q.options) <= 13;
  const choose = (key: string) => {
    if (!many) return onAnswer?.([key]);
    const next = answer?.includes(key) ? answer.filter((k) => k !== key) : [...(answer ?? []), key].sort();
    onAnswer?.(next.length ? next : null);
  };
  return (
    <>
      {many && <p className="bnh">Boleh lebih dari satu.</p>}
      {onCross && (
        <p className="ptj">
          Tekan <Icon name="close" /> pada pilihan yang pasti salah.
        </p>
      )}
      <div className={`opsi ${short ? 'pd' : ''} ${pictures ? 'gb' : ''} ${onCross ? 'uj2' : ''}`} style={{ '--m': widest(q.options) } as React.CSSProperties}>
        {q.options.map((o, i) => {
          const [on, gone] = [!!answer?.includes(o.key), !!crossed?.includes(o.key)];
          const right = check?.answer.includes(o.key);
          const button = (
            <button key={o.key} type="button" aria-pressed={on} disabled={!onAnswer || !!check || gone} className={check ? (right ? 'ya' : on ? 'no' : '') : ''} onClick={() => choose(o.key)}>
              <i>{on && many && !check ? <Icon name="check" /> : LETTERS[i]}</i>
              <span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {o.image && <img src={o.image} alt={o.text ? '' : `Gambar pilihan ${LETTERS[i]}`} />}
                {o.text ? <Line>{o.text}</Line> : o.image ? null : '...'}
              </span>
            </button>
          );
          if (!onCross) return button;
          return (
            <div key={o.key} className={`opb ${gone ? 'sgk' : ''}`}>
              {button}
              <button type="button" className="sgb" aria-label={`${gone ? 'Kembalikan' : 'Singkirkan'} pilihan ${LETTERS[i]}`} onClick={() => onCross(o.key)}>
                <Icon name={gone ? 'undo' : 'close'} />
                <span>{gone ? 'Kembalikan' : 'Singkirkan'}</span>
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
};

/** The layout follows the question: short ones large, stories and pictures beside the options. */
export const QuestionView: FC<OptionsProps & { heading?: 'h1' | 'h2' }> = ({ heading: Heading = 'h1', ...props }) => {
  const q = props.question;
  const title = (
    <Heading className="tny">
      <Line>{q.stem || 'Tulis pertanyaannya'}</Line>
    </Heading>
  );
  const story = q.intro ? (
    <div className="crt">
      <Prose text={q.intro} />
    </div>
  ) : null;
  const options = <Options {...props} />;
  if (q.media.length)
    return (
      <div className="duak">
        <div className="mds">
          <Media blocks={q.media} />
        </div>
        <div>
          {story}
          {title}
          {options}
        </div>
      </div>
    );
  if (q.intro.length > 60)
    return (
      <div className="duak">
        {story}
        <div>
          {title}
          {options}
        </div>
      </div>
    );
  return (
    <div className={q.stem.length <= 62 && q.kind !== 'multiple' ? 'sb' : 'ss'}>
      {story}
      {title}
      {options}
    </div>
  );
};
