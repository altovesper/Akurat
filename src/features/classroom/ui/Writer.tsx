'use client';

import { FC, useEffect, useId, useRef, useState } from 'react';
import { useUpload } from '../data';
import type { Block, Lab } from '../types';
import { Icon, type IconName } from './icons';
import { videoId, webAddress } from '../links';
import { Formula } from './rich';
import { useSheet } from './Sheet';

const LAB_NAMES: Record<Lab['kind'], string> = { balance: 'menyetarakan reaksi', mole: 'gram, mol, dan partikel', limit: 'pereaksi yang habis duluan', dilute: 'mengencerkan larutan', mass: 'merakit molekul', shell: 'mengisi kulit elektron', ph: 'skala pH' };
export type Tool = 'formula' | 'image' | 'video' | 'link' | 'table';
const TOOLS: Record<Tool, [string, IconName]> = { formula: ['Rumus', 'formula'], image: ['Gambar', 'picture'], video: ['Video', 'video'], link: ['Tautan', 'link'], table: ['Tabel', 'table'] };
export const ALL_TOOLS: Tool[] = ['formula', 'image', 'video', 'link', 'table'];

const greek = 'alpha beta gamma delta epsilon theta lambda mu pi rho sigma tau phi omega Delta Sigma Phi Omega'.split(' ').map((x) => `\\${x}`);
const FORMULAS: Record<string, string[]> = {
  Kimia: [
    '\\ce{H2SO4}',
    '\\ce{2H2 + O2 -> 2H2O}',
    '\\ce{N2 + 3H2 <=> 2NH3}',
    '\\ce{->[\\Delta]}',
    '\\ce{SO4^2-}',
    '\\ce{Fe^3+}',
    '\\ce{^{14}_{6}C}',
    '\\ce{CuSO4.5H2O}',
    '\\text{pH} = -\\log[\\ce{H+}]',
    'n = \\frac{m}{M}',
    'M = \\frac{n}{V}',
    'K_c = \\frac{[C]^c[D]^d}{[A]^a[B]^b}',
    '\\Delta H',
  ],
  Matematika: [
    '\\frac{a}{b}',
    'x^{2}',
    'x_{1}',
    '\\sqrt{x}',
    '\\sqrt[3]{x}',
    '\\pm',
    '\\times',
    '\\div',
    '\\leq',
    '\\geq',
    '\\neq',
    '\\approx',
    '\\infty',
    '\\sum_{i=1}^{n}',
    '\\int_{a}^{b}',
    '\\lim_{x \\to 0}',
    '\\log',
    '\\sin\\theta',
    '\\cos\\theta',
    '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
  ],
  Fisika: ['F = ma', 'v = \\frac{s}{t}', 's = v_0t + \\frac{1}{2}at^2', 'E_k = \\frac{1}{2}mv^2', 'E_p = mgh', 'P = \\frac{F}{A}', 'V = IR', 'v = \\lambda f', '\\vec{F}', '\\Delta t', '\\omega', '\\Omega', '\\text{ m/s}^2', '^{\\circ}\\text{C}'],
  'Huruf Yunani': greek,
};
export type Field = HTMLInputElement | HTMLTextAreaElement;
/** Puts text where the cursor is, the way a person typing would, so React hears about it. */
export function insertAtCursor(field: Field, text: string, tight = false) {
  const [from, to] = [field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length];
  const [before, after] = [field.value.slice(0, from), field.value.slice(to)];
  const lead = `${before}${!tight && before && !/\s$/.test(before) ? ' ' : ''}${text}`;
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!;
  setter.call(field, `${lead}${!tight && after && !/^\s/.test(after) ? ' ' : ''}${after}`);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
  field.setSelectionRange(lead.length, lead.length);
}

interface WriterProps {
  tools?: Tool[];
  media: Block[];
  onMedia: (media: Block[]) => void;
  /** Where inline formulas go: the field that was touched last. */
  field: () => Field | null;
  max?: number;
  captions?: boolean;
}
/** Buttons below a text field for formulas, pictures, videos, links and tables. */
export const Writer: FC<WriterProps> = ({ tools = ALL_TOOLS, media, onMedia, field, max = 12, captions = true }) => {
  const [open, setOpen] = useState<Tool | null>(null);
  const [topic, setTopic] = useState('Kimia');
  const [tex, setTex] = useState('');
  const [own, setOwn] = useState(false);
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState('');
  const [rows, setRows] = useState([
    ['', ''],
    ['', ''],
  ]);
  const [sending, setSending] = useState(0);
  const formula = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef(media);
  latest.current = media;
  const upload = useUpload();
  const { toast } = useSheet();
  const id = useId();

  const add = (block: Block) => {
    if (latest.current.length >= max) return toast(`Paling banyak ${max} lampiran.`);
    latest.current = [...latest.current, block];
    onMedia(latest.current);
  };
  const show = (tool: Tool) => {
    setOpen(open === tool ? null : tool);
    setAddress('');
    setProblem('');
  };
  const send = async (files: Iterable<File>) => {
    const list = Array.from(files);
    if (!list.length) return;
    setSending((n) => n + list.length);
    setOpen(null);
    for (const file of list) {
      const url = await upload(file);
      setSending((n) => n - 1);
      if (url) add({ type: 'image', url, caption: '' });
    }
  };
  // A picture copied from elsewhere can be pasted straight into the text field.
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!tools.includes('image')) return;
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length || e.target !== field()) return;
      e.preventDefault();
      void sendRef.current(files);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [field, tools]);

  const place = () => {
    const text = tex.trim();
    if (!text) return toast('Pilih atau tulis dulu rumusnya.');
    if (own) add({ type: 'formula', text });
    else {
      const target = field();
      if (target) insertAtCursor(target, `$${text.replace(/\$/g, '')}$`);
    }
    setTex('');
    setOpen(null);
  };
  const addVideo = () => {
    if (!videoId(address)) return setProblem('Itu bukan tautan video YouTube. Salin dari tombol Bagikan di YouTube.');
    add({ type: 'video', url: `https://www.youtube.com/watch?v=${videoId(address)}`, caption: '' });
    setOpen(null);
  };
  const addLink = () => {
    const site = webAddress(address.trim());
    if (!site) return setProblem('Alamatnya belum lengkap. Contohnya kemdikbud.go.id.');
    add({ type: 'link', url: site.href, caption: '' });
    setOpen(null);
  };
  const addTable = () => {
    if (!rows.flat().some((c) => c.trim())) return toast('Isi dulu tabelnya.');
    add({ type: 'table', rows });
    setRows([
      ['', ''],
      ['', ''],
    ]);
    setOpen(null);
  };
  const enter = (run: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    run();
  };
  const move = (from: number, by: number) => {
    const next = [...media];
    [next[from], next[from + by]] = [next[from + by], next[from]];
    onMedia(next);
  };

  return (
    <div ref={root}>
      <div className="bil" role="group" aria-label="Sisipkan">
        {tools.map((t) => (
          <button key={t} type="button" aria-expanded={open === t} onClick={() => show(t)}>
            <Icon name={TOOLS[t][1]} />
            {TOOLS[t][0]}
          </button>
        ))}
      </div>
      <div className="pnl">
        {open && (
          <div className="pnk">
            <b>{open === 'video' ? 'Video YouTube' : TOOLS[open][0]}</b>
            <button type="button" className="bul" onClick={() => setOpen(null)} aria-label="Tutup alat">
              <Icon name="close" />
            </button>
          </div>
        )}
        {open === 'formula' && (
          <>
            <div className="plk" role="group" aria-label="Kelompok rumus">
              {Object.keys(FORMULAS).map((k) => (
                <button key={k} type="button" aria-pressed={k === topic} onClick={() => setTopic(k)}>
                  {k}
                </button>
              ))}
            </div>
            <div className="plt">
              {FORMULAS[topic].map((f) => (
                <button key={f} type="button" title={f} onClick={() => formula.current && insertAtCursor(formula.current, f, true)}>
                  <Formula tex={f} />
                </button>
              ))}
            </div>
            <div className="rmi">
              <label className="sr" htmlFor={`${id}f`}>
                Tulis rumusnya
              </label>
              <input ref={formula} id={`${id}f`} type="text" value={tex} onChange={(e) => setTex(e.target.value)} onKeyDown={enter(place)} placeholder="Tekan contoh di atas, lalu ganti isinya" spellCheck={false} autoComplete="off" />
              <output>{tex ? <Formula tex={tex} /> : 'Hasilnya muncul di sini'}</output>
            </div>
            <div className="br2">
              <button type="button" className="btn" onClick={place}>
                Masukkan
              </button>
              <label className="sak">
                <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> Di baris sendiri
              </label>
            </div>
          </>
        )}
        {open === 'image' && (
          <div className="gal">
            <input className="sr" type="file" id={`${id}i`} accept="image/*" multiple onChange={(e) => void send(e.target.files ?? [])} />
            <label
              htmlFor={`${id}i`}
              className="ugh"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void send(e.dataTransfer.files);
              }}
            >
              <Icon name="picture" />
              <span>Unggah gambar</span>
              <small>atau seret ke sini, paling besar 5 MB</small>
            </label>
          </div>
        )}
        {(open === 'video' || open === 'link') && (
          <>
            <div className="sb1">
              <label className="sr" htmlFor={`${id}u`}>
                {open === 'video' ? 'Tautan YouTube' : 'Alamat website'}
              </label>
              <input
                id={`${id}u`}
                type="url"
                inputMode="url"
                autoFocus
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                onKeyDown={enter(open === 'video' ? addVideo : addLink)}
                placeholder={open === 'video' ? 'Tempel tautan YouTube' : 'Tempel alamat website atau Google Drive'}
              />
              <button type="button" className="btn" onClick={open === 'video' ? addVideo : addLink}>
                Tambah
              </button>
            </div>
            <small className={problem ? 'm' : ''}>{problem || (open === 'video' ? 'Video diputar langsung di halaman ini.' : 'Terbuka di tab baru.')}</small>
          </>
        )}
        {open === 'table' && (
          <>
            <div className="tbe" style={{ '--k': rows[0].length } as React.CSSProperties}>
              {rows.map((row, i) =>
                row.map((cell, j) => (
                  <input
                    key={`${i}-${j}`}
                    type="text"
                    className={i ? '' : 'kp'}
                    aria-label={`Baris ${i + 1}, kolom ${j + 1}`}
                    value={cell}
                    onChange={(e) => setRows(rows.map((r, a) => (a === i ? r.map((c, b) => (b === j ? e.target.value : c)) : r)))}
                  />
                ))
              )}
            </div>
            <div className="br2">
              <button type="button" className="btn" onClick={addTable}>
                Masukkan
              </button>
              <button type="button" className="btn l" onClick={() => setRows([...rows, rows[0].map(() => '')])}>
                Tambah baris
              </button>
              <button type="button" className="btn l" onClick={() => setRows(rows.map((r) => [...r, '']))}>
                Tambah kolom
              </button>
            </div>
          </>
        )}
      </div>
      {sending > 0 && (
        <p className="p" role="status">
          Mengunggah {sending} gambar.
        </p>
      )}
      <div className="mdl">
        {media.map((b, i) => {
          const captioned = b.type === 'image' || b.type === 'video' || b.type === 'link';
          const name =
            b.type === 'image'
              ? 'Gambar'
              : b.type === 'video'
                ? 'Video'
                : b.type === 'link'
                  ? 'Tautan'
                  : b.type === 'table'
                    ? 'Tabel'
                    : b.type === 'formula'
                      ? 'Rumus'
                      : b.type === 'note'
                        ? 'Catatan'
                        : b.type === 'example'
                          ? 'Contoh soal'
                          : b.type === 'lab'
                            ? 'Percobaan'
                            : b.type === 'board'
                              ? 'Papan titik'
                              : 'Tulisan';
          const inside = b.type === 'note' || b.type === 'text' || b.type === 'markdown' ? b.text : b.type === 'example' ? b.stem : b.type === 'lab' ? LAB_NAMES[b.lab.kind] : '';
          return (
            <div key={i} className="mdi">
              <div className="mdp">
                {b.type === 'image' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.url} alt="" />
                ) : b.type === 'formula' ? (
                  <Formula tex={b.text} />
                ) : (
                  <Icon name={b.type === 'table' ? 'table' : b.type === 'video' ? 'video' : b.type === 'link' ? 'link' : b.type === 'example' ? 'exam' : b.type === 'lab' ? 'tool' : b.type === 'note' ? 'highlight' : 'text'} />
                )}
              </div>
              {captions && captioned ? (
                <label className="mdk">
                  <span className="sr">{b.type === 'image' ? 'Keterangan gambar' : 'Judul'}</span>
                  <input
                    type="text"
                    maxLength={300}
                    value={b.caption}
                    placeholder={b.type === 'image' ? 'Keterangan gambar, boleh kosong' : 'Judul yang dibaca siswa'}
                    onChange={(e) => onMedia(media.map((x, j) => (j === i ? ({ ...b, caption: e.target.value } as Block) : x)))}
                  />
                </label>
              ) : (
                <span className="mdk mdt">{b.type === 'link' ? new URL(b.url).hostname : inside ? `${name}: ${inside.replace(/[*#`]/g, '')}` : name}</span>
              )}
              {i > 0 && (
                <button type="button" className="bul" onClick={() => move(i, -1)} aria-label={`Naikkan ${name.toLowerCase()}`}>
                  <Icon name="up" />
                </button>
              )}
              <button type="button" className="bul" onClick={() => onMedia(media.filter((_, j) => j !== i))} aria-label={`Hapus ${name.toLowerCase()}`}>
                <Icon name="trash" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
