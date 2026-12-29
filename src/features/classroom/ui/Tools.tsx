'use client';

import { FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { readExpression } from '../board/chemistry';
import { ELEMENTS } from './elements';
import { Icon } from './icons';
import { Filter } from './kit';
import { useSheet } from './Sheet';

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const raise = (n: number) => Array.from(String(n)).map((c) => (c === '-' ? '⁻' : SUPER[Number(c)])).join('');
function show(value: number): string {
  if (!Number.isFinite(value)) return '';
  const size = Math.abs(value);
  if (size && (size >= 1e9 || size < 1e-4)) {
    const [m, e] = value.toExponential(5).split('e');
    return `${String(Number(m)).replace('.', ',')} × 10${raise(Number(e))}`;
  }
  return String(Number(value.toPrecision(10))).replace('.', ',');
}
function compute(input: string): number {
  const text = input.replace(/×10\^/g, '*10^').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt').replace(/%/g, '*0.01');
  return text.trim() ? (readExpression(text)?.at(0, 0) ?? NaN) : NaN;
}
const KEYS = ['(', ')', '^', '√', '⌫', '7', '8', '9', '÷', 'log', '4', '5', '6', '×', 'ln', '1', '2', '3', '−', '×10^', 'C', '0', ',', '+', '='];
const SPOKEN: Record<string, string> = { '⌫': 'Hapus satu', C: 'Hapus semua', '^': 'Pangkat', '√': 'Akar', '×10^': 'Kali sepuluh pangkat' };
const FACE: Record<string, ReactNode> = { '×10^': <>×10<sup>x</sup></>, '^': <>x<sup>y</sup></> };
const TYPED: Record<string, string> = { '*': '×', '/': '÷', '-': '−', '.': ',', Enter: '=', Backspace: '⌫' };
const COMMON = 'H C N O Na Mg Al S Cl K Ca Fe'.split(' ');

/** Calculator and atomic masses. They sit beside the question and never cover it. */
export const Tools: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { toast } = useSheet();
  const [view, setView] = useState<'sum' | 'mass'>('sum');
  const [entry, setEntry] = useState('');
  const [answer, setAnswer] = useState('');
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);

  const write = useCallback((next: string) => {
    setEntry(next);
    const value = /[+\-−×÷^√(]/.test(next) ? compute(next) : NaN;
    setAnswer(Number.isFinite(value) ? `= ${show(value)}` : '');
  }, []);
  const press = useCallback(
    (key: string) => {
      if (key === 'C') return write('');
      if (key === '⌫') return write(entry.slice(0, -(/(×10\^|log\(|ln\()$/.exec(entry)?.[1].length ?? 1)));
      if (key !== '=') return write(entry + (key === 'log' || key === 'ln' ? `${key}(` : key === '√' ? '√(' : key));
      const value = compute(entry);
      setAnswer(Number.isFinite(value) ? `= ${show(value)}` : '');
      if (!Number.isFinite(value)) toast('Hitungannya belum lengkap.');
    },
    [entry, toast, write],
  );
  useEffect(() => {
    if (view === 'mass') {
      search.current?.focus({ preventScroll: true });
      return;
    }
    const type = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (e.ctrlKey || e.metaKey || e.altKey || active?.matches('input, textarea, select') || (e.key === 'Enter' && active?.matches('button'))) return;
      const key = TYPED[e.key] ?? e.key;
      if (key === 'C' || !KEYS.includes(key)) return;
      e.preventDefault();
      press(key);
    };
    window.addEventListener('keydown', type);
    return () => window.removeEventListener('keydown', type);
  }, [view, press]);

  const q = query.toLowerCase().trim();
  const found = q
    ? ELEMENTS.filter((e) => e.symbol.toLowerCase().startsWith(q) || e.name.toLowerCase().startsWith(q)).sort((a, b) => Number(b.symbol.toLowerCase() === q) - Number(a.symbol.toLowerCase() === q))
    : ELEMENTS.filter((e) => COMMON.includes(e.symbol));
  return (
    <div className="alat" role="group" aria-label="Alat">
      <div className="alk">
        <Filter<'mass' | 'sum'> label="Pilih alat" value={view} onChange={setView} options={[['sum', 'Kalkulator'], ['mass', 'Massa atom']]} />
        <button type="button" className="bul" onClick={onClose} aria-label="Tutup alat">
          <Icon name="close" />
        </button>
      </div>
      {view === 'sum' ? (
        <>
          <div className="hsl1">
            <output>{entry || '0'}</output>
            <b aria-live="polite">{answer}</b>
          </div>
          <div className="hit">
            {KEYS.map((k) => (
              <button key={k} type="button" className={k === '=' ? 'sm' : /^[\d,]$/.test(k) ? '' : 'op'} aria-label={SPOKEN[k]} onClick={() => press(k)}>
                {FACE[k] ?? k}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <label className="cr">
            <Icon name="search" />
            <input ref={search} type="text" aria-label="Cari unsur" placeholder="Mg atau magnesium" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <ul className="uns">
            {found.slice(0, 12).map((e) => (
              <li key={e.symbol}>
                <button
                  type="button"
                  onClick={() => {
                    write(entry + e.mass);
                    setView('sum');
                    toast(`Massa ${e.name.toLowerCase()}, ${e.mass}, masuk ke kalkulator.`);
                  }}>
                  <b>{e.symbol}</b>
                  <span>{e.name}</span>
                  <em>{e.mass}</em>
                </button>
              </li>
            ))}
            {!found.length && <li>Tidak ada unsur dengan nama itu.</li>}
          </ul>
          <p>Tekan unsurnya untuk memasukkan massanya ke kalkulator.</p>
        </>
      )}
    </div>
  );
};
