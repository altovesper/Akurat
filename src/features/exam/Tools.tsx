'use client';

import { FC, ReactNode, useState } from 'react';
import { ELEMENTS } from '@/features/classroom/ui/elements';
import { Icon } from '@/features/classroom/ui/icons';
import { calculateScientificExpression } from '@/lib/scientific-calculator';

export type Tool = 'calculator' | 'periodic';
export const TOOL_NAME: Record<Tool, string> = { calculator: 'Kalkulator', periodic: 'Tabel periodik' };

/** What is written, what it says on the key, and what a screen reader says. */
const SCIENCE: Array<[string, ReactNode, string?]> = [
  ['sin(', 'sin'],
  ['cos(', 'cos'],
  ['tan(', 'tan'],
  ['sqrt(', '√', 'Akar'],
  ['log(', 'log'],
  ['ln(', 'ln'],
  [
    '^',
    <>
      x<sup>y</sup>
    </>,
    'Pangkat',
  ],
  ['π', 'π', 'Pi'],
];
const KEYPAD = ['AC', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '=', '+'];

const Calculator: FC = () => {
  const [entry, setEntry] = useState('');
  const [answer, setAnswer] = useState('0');
  const press = (key: string) => {
    if (key === 'AC') {
      setEntry('');
      setAnswer('0');
    } else if (key === '⌫') setEntry(entry.slice(0, -1));
    else if (key === '=') {
      try {
        setAnswer(String(calculateScientificExpression(entry)));
      } catch {
        setAnswer('Belum lengkap');
      }
    } else setEntry(entry + key);
  };
  return (
    <>
      <div className="hsl1">
        <output>{entry || '0'}</output>
        <b aria-live="polite">{answer}</b>
      </div>
      <div className="hit e-keys">
        {SCIENCE.map(([key, face, said]) => (
          <button key={key} type="button" className="op" aria-label={said} onClick={() => press(key)}>
            {face}
          </button>
        ))}
        {KEYPAD.map((key) => (
          <button key={key} type="button" className={key === '=' ? 'sm' : /^[\d.]$/.test(key) ? '' : 'op'} aria-label={key === '⌫' ? 'Hapus satu' : key === 'AC' ? 'Hapus semua' : undefined} onClick={() => press(key)}>
            {key}
          </button>
        ))}
      </div>
      <p>Sin, cos, dan tan memakai derajat.</p>
    </>
  );
};

const gap = (n: number) => Array<null>(n).fill(null);
const run = (from: number, to: number) => ELEMENTS.slice(from - 1, to).map((_, i) => from + i);
/** Atomic numbers, or the range that is written out below the table. */
const PERIODS: Array<Array<number | string | null>> = [[1, ...gap(16), 2], [3, 4, ...gap(10), ...run(5, 10)], [11, 12, ...gap(10), ...run(13, 18)], run(19, 36), run(37, 54), [55, 56, '57–71', ...run(72, 86)], [87, 88, '89–103', ...run(104, 118)]];
const Element: FC<{ n: number }> = ({ n }) => {
  const e = ELEMENTS[n - 1];
  return (
    <li aria-label={`${n}, ${e.name}, massa atom ${e.mass}`}>
      <small>{n}</small>
      <b>{e.symbol}</b>
      <em>{e.mass}</em>
    </li>
  );
};
const PeriodicTable: FC = () => (
  <div className="e-pt">
    <ol className="g" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <li key={i}>{i + 1}</li>
      ))}
    </ol>
    {PERIODS.map((row, i) => (
      <ol key={i} aria-label={`Periode ${i + 1}`}>
        {row.map((n, j) =>
          typeof n === 'number' ? (
            <Element key={n} n={n} />
          ) : (
            <li key={`k${j}`} className="k" aria-hidden={!n}>
              {n}
            </li>
          )
        )}
      </ol>
    ))}
    {[run(57, 71), run(89, 103)].map((row, i) => (
      <ol key={i} className="f" aria-label={i ? 'Aktinida' : 'Lantanida'}>
        <li className="k n">{i ? 'Ac–Lr' : 'La–Lu'}</li>
        {row.map((n) => (
          <Element key={n} n={n} />
        ))}
      </ol>
    ))}
  </div>
);

/** The calculator and the periodic table. They stand beside the question and never cover it. */
export const Tools: FC<{ tool: Tool; onClose: () => void }> = ({ tool, onClose }) => (
  <div className={`alat ${tool === 'periodic' ? 'lbr' : ''}`} role="group" aria-label={TOOL_NAME[tool]}>
    <div className="alk">
      <b>{TOOL_NAME[tool]}</b>
      <button type="button" className="bul" onClick={onClose} aria-label={`Tutup ${TOOL_NAME[tool].toLowerCase()}`}>
        <Icon name="close" />
      </button>
    </div>
    {tool === 'calculator' ? <Calculator /> : <PeriodicTable />}
  </div>
);
