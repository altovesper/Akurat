'use client';

import { FC, Fragment, lazy, ReactNode, Suspense, useState } from 'react';
import { Board } from '../board/Board';
import { HIGH, isFormula, splitScript } from '../board/chemistry';
import { videoId, webAddress } from '../links';
import type { Block } from '../types';
import { Icon } from './icons';

// Formulas and Markdown weigh more than the rest of a page together, so a phone only fetches them when a text needs them.
// Offline, the reader still gets the text as it was typed.
const Tex = lazy(() => import('./formula').catch(() => ({ default: ({ tex }: { tex: string; block?: boolean }) => <>{tex}</> })));
const MarkdownText = lazy(() => import('./markdown').catch(() => ({ default: ({ text }: { text: string }) => <p style={{ whiteSpace: 'pre-line' }}>{text}</p> })));
const LabBox = lazy(() => import('./labs').catch(() => ({ default: () => <p className="p">Percobaannya belum bisa dibuka. Muat ulang halamannya.</p> })));
/** Fetch the formula renderer ahead of time, for an exam that has to survive a dropped connection. */
export const prepareFormulas = () => void import('./formula').catch(() => undefined);

export const Formula: FC<{ tex: string; block?: boolean }> = (props) => (
  <Suspense fallback={<span className="tnt">{props.tex}</span>}>
    <Tex {...props} />
  </Suspense>
);

/** H2O and 10²³ written the way a chemistry teacher would. */
function plain(text: string): ReactNode[] {
  // A number stays on one line with its unit, and with what it is multiplied by.
  const joined = text.replace(/(\d) ([×:]) (?=\d)/g, '$1\u00a0$2\u00a0').replace(/(\d) (?=(?:mol|mmol|g|gram|kg|L|mL|liter|M|m|atm|°C|%)(?![A-Za-z]))/g, '$1\u00a0');
  return joined.split(/([A-Za-z0-9()]+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+|[₀₁₂₃₄₅₆₇₈₉]+)/).map((part, i) => {
    if (/^[₀-₉]/.test(part)) return <sub key={i}>{part.replace(/./g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))}</sub>;
    if (part && HIGH.includes(part[0])) return <sup key={i}>{Array.from(part).map((c) => '0123456789−+'[HIGH.indexOf(c)]).join('')}</sup>;
    if ((/^\d/.test(part) && !/[A-Z]/.test(part)) || !isFormula(part)) return part;
    return <Fragment key={i}>{splitScript(part).map(([c, shift], j) => (shift < 0 ? <sub key={j}>{c}</sub> : c))}</Fragment>;
  });
}
/** One line of text with chemistry and $formulas$ in it. */
export const Line: FC<{ children: string | null | undefined }> = ({ children }) => (
  <>{(children ?? '').split(/(\$[^$]+\$)/).map((part, i) => (/^\$[^$]+\$$/.test(part) ? <Formula key={i} tex={part.slice(1, -1)} /> : <Fragment key={i}>{plain(part)}</Fragment>))}</>
);

interface ProseProps {
  text: string;
  /** Words between *stars* become buttons that light up on the board. */
  onKeyword?: (word: string) => void;
  active?: string | null;
}
export const Prose: FC<ProseProps> = ({ text, onKeyword, active }) => (
  <>
    {text.split(/\n+/).map((line, i) => (
      <p key={i}>
        {line.split(/(\$[^$]+\$|\*[^*]+\*)/).map((part, j) => {
          if (!/^\*[^*]+\*$/.test(part)) return <Line key={j}>{part}</Line>;
          const word = part.slice(1, -1);
          return onKeyword ? (
            <button key={j} type="button" className="kunci" aria-pressed={active === word} onClick={() => onKeyword(word)}>
              <Line>{word}</Line>
            </button>
          ) : (
            <b key={j}>
              <Line>{word}</Line>
            </b>
          );
        })}
      </p>
    ))}
  </>
);
/** One line in which *stars* mark the important words. */
export const Marked: FC<{ children: string }> = ({ children }) => (
  <>{children.split(/(\$[^$]+\$|\*[^*]+\*)/).map((part, i) => (/^\*[^*]+\*$/.test(part) ? <b key={i}><Line>{part.slice(1, -1)}</Line></b> : <Line key={i}>{part}</Line>))}</>
);
export const keyword = (text: string) => /\*([^*]+)\*/.exec(text.replace(/\*\*/g, ''))?.[1];

const Video: FC<{ url: string; caption: string }> = ({ url, caption }) => {
  const [playing, setPlaying] = useState(false);
  const id = videoId(url);
  if (!id) return <WebLink url={url} caption={caption || 'Tonton videonya'} />;
  return (
    <figure className="md vdo">
      <div className="yt" style={playing ? undefined : { backgroundImage: `url(https://i.ytimg.com/vi/${id}/hqdefault.jpg)` }}>
      {playing ? (
        <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`} title={caption || 'Video YouTube'} allow="autoplay; fullscreen" allowFullScreen />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Putar ${caption || 'video'}`}>
          <span className="ply">
            <Icon name="play" />
          </span>
        </button>
      )}
      </div>
      <figcaption>
        {caption || 'Video'}. Diputar dari YouTube.
      </figcaption>
    </figure>
  );
};
export const WebLink: FC<{ url: string; caption?: string }> = ({ url, caption }) => {
  const site = webAddress(url);
  if (!site) return null;
  return (
    <a className="md web" href={site.href} target="_blank" rel="noopener noreferrer">
      <Icon name="link" />
      <span>
        <b>{caption || site.hostname}</b>
        <small>{site.hostname}</small>
      </span>
    </a>
  );
};

/** Text written before the new editor uses Markdown. */
export const Markdown: FC<{ text: string }> = ({ text }) => (
  <div className="mdn">
    <Suspense fallback={<p className="tnt" style={{ whiteSpace: 'pre-line' }}>{text}</p>}>
      <MarkdownText text={text} />
    </Suspense>
  </div>
);

/** A worked example. The reader opens one step at a time and can try it first. */
const Example: FC<{ block: Extract<Block, { type: 'example' }> }> = ({ block: b }) => {
  const [open, setOpen] = useState(0);
  const all = open >= b.steps.length;
  return (
    <section className="cth">
      <h3>Contoh soal</h3>
      <p>
        <Marked>{b.stem}</Marked>
      </p>
      {open > 0 && (
        <ol>
          {b.steps.slice(0, open).map((s, i) => (
            <li key={i}>
              <span>
                <Marked>{s}</Marked>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div aria-live="polite">
        {all ? (
          <p className="jwb">
            <Marked>{b.answer}</Marked>
          </p>
        ) : (
          <div className="br2">
            <button type="button" className="btn l" onClick={() => setOpen(open + 1)}>
              {open ? 'Langkah berikutnya' : 'Tunjukkan langkah pertama'}
            </button>
            {open === 0 && (
              <button type="button" className="lk" onClick={() => setOpen(b.steps.length)}>
                Buka semuanya
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

/** `eager` fetches pictures right away, where their height decides the layout. */
export const Media: FC<{ blocks: Block[]; color?: string; eager?: boolean }> = ({ blocks, color = 'ungu', eager }) => (
  <>
    {blocks.map((b, i) => {
      switch (b.type) {
        case 'text':
          return <Prose key={i} text={b.text} />;
        case 'markdown':
          return <Markdown key={i} text={b.text} />;
        case 'formula':
          return (
            <div key={i} className="md rms">
              <Formula tex={b.text} block />
            </div>
          );
        case 'image':
          return (
            <figure key={i} className={`md gbr${b.size ? ` uk-${b.size}` : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.url} alt={b.caption || 'Gambar'} loading={eager ? 'eager' : 'lazy'} />
              {b.caption && <figcaption>{b.caption}</figcaption>}
            </figure>
          );
        case 'video':
          return <Video key={i} url={b.url} caption={b.caption} />;
        case 'note':
          return (
            <p key={i} className="md cttn">
              <Marked>{b.text}</Marked>
            </p>
          );
        case 'example':
          return <Example key={i} block={b} />;
        case 'lab':
          return (
            <Suspense key={i} fallback={<section className="lab tnt" />}>
              <LabBox lab={b.lab} />
            </Suspense>
          );
        case 'link':
          return <WebLink key={i} url={b.url} caption={b.caption} />;
        case 'table':
          return (
            <div key={i} className="md">
              <div className="tblw">
                <table>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r}>{row.map((cell, c) => (r ? <td key={c}><Line>{cell}</Line></td> : <th key={c}><Line>{cell}</Line></th>))}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        case 'board':
          return <Board key={i} spec={b.board} color={color} cell={[8, 6]} className="md-board" />;
        default:
          return null;
      }
    })}
  </>
);
