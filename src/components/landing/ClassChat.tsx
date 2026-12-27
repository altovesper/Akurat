'use client';

import { FC, useEffect, useState } from 'react';

type Line = { by: 'Nadia' | 'Pak Rudi'; text: string };
const OPENING: Line[] = [
  { by: 'Nadia', text: 'Pak, kenapa oksigennya habis duluan?' },
  { by: 'Pak Rudi', text: '4 mol H₂ butuh 2 mol O₂. Yang ada berapa?' },
  { by: 'Nadia', text: 'Cuma 1 mol, Pak.' },
];
const ASK: { q: string; a: string }[] = [
  { q: 'Hidrogennya sisa?', a: 'Betul, sisa 2 mol H₂.' },
  { q: 'Airnya berapa mol?', a: '2 mol, mengikuti yang habis duluan.' },
];

/** The dots close into the first bubble. Everything after that is an ordinary chat. */
export const ClassChat: FC<{ onTouch: () => void; play: boolean }> = ({ onTouch, play }) => {
  const [lines, setLines] = useState<Line[]>(OPENING);
  const [shown, setShown] = useState(1);
  const [asked, setAsked] = useState<number[]>([]);
  const next = lines[shown];
  const typing = next?.by === 'Pak Rudi';

  useEffect(() => {
    if (!next || !play) return;
    const id = setTimeout(() => setShown((n) => n + 1), shown === 1 ? 2700 : typing ? 1500 : 1300);
    return () => clearTimeout(id);
  }, [next, play, shown, typing]);

  // The answer grows out of the bubble that was showing the typing dots.
  const view = typing ? [...lines.slice(0, shown), { by: next.by, text: '' }] : lines.slice(0, shown);
  return (
    <div className="ak-chat">
      <ol aria-live="polite" aria-label="Contoh obrolan kelas">
        {view.map((m, i) => (
          <li key={i} data-me={m.by === 'Nadia'} data-first={i === 0}>
            <div>
              {view[i - 1]?.by !== m.by && <small>{m.by}</small>}
              <span className="ak-bubble" data-bubble={i === 0 ? '' : undefined}>
                {m.text ? <b key="text">{m.text}</b> : <i key="wait"><s /><s /><s /><span className="sr-only">Pak Rudi sedang mengetik</span></i>}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <div className="ak-ask" data-on={!next && asked.length < ASK.length}>
        {ASK.map((x, i) => !asked.includes(i) && (
          <button key={x.q} type="button" disabled={!!next} onClick={() => {
            onTouch();
            setAsked((a) => [...a, i]);
            setLines((l) => [...l, { by: 'Nadia', text: x.q }, { by: 'Pak Rudi', text: x.a }]);
            setShown((n) => n + 1);
          }}>{x.q}</button>
        ))}
      </div>
    </div>
  );
};
