'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, FormEvent, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Board, text } from '../board/Board';
import { readExpression } from '../board/chemistry';
import { tint } from '../board/palette';
import { useAct, useRoom, useUpload, useView } from '../data';
import { sectionTitle, withoutHeading } from '../headings';
import { activeClasses } from '../lookup';
import { Page } from '../shell/Page';
import type { Block, BoardSpec, Material, MaterialDetail } from '../types';
import { SheetFrame, useSheet } from '../ui/Sheet';
import { Back, Empty, materialColor } from '../ui/kit';
import { coverUrl, suggestCovers } from '../ui/covers';
import { CoverStock } from '../ui/CoverStock';
import { Icon } from '../ui/icons';
import { LETTERS, Options } from '../ui/question';
import { keyword, Line, Markdown, Media, Prose } from '../ui/rich';
import { Writer } from '../ui/Writer';
import { ClassPicker, ColorPicker } from './forms';
import { TOPICS, topicInput, topicShelf, type TopicChoice } from './topics';

type Quiz = Extract<Block, { type: 'question' }>;
type CoverKind = 'text' | 'photo' | 'graph' | 'count' | 'pattern';
/** Text with the pictures and videos that come right after it. */
interface Piece {
  text: string;
  markdown: boolean;
  media: Block[];
}
interface Part {
  key: number;
  id?: string;
  title: string;
  pieces: Piece[];
  boardText: string;
  board: BoardSpec | null;
  quizzes: Quiz[];
}
let counter = 0;
const newPart = (): Part => ({ key: ++counter, title: '', pieces: [{ text: '', markdown: false, media: [] }], boardText: '', board: null, quizzes: [] });
function loadPart(s: MaterialDetail['sections'][number]): Part {
  const part: Part = { ...newPart(), id: s.id, title: sectionTitle(s.title), pieces: [] };
  for (const b of s.blocks) {
    if (b.type === 'text' || b.type === 'markdown') part.pieces.push({ text: b.text, markdown: b.type === 'markdown', media: [] });
    else if (b.type === 'question') part.quizzes.push({ ...b, options: [...b.options] });
    else if (b.type === 'board' && !part.board) {
      part.board = b.board;
      part.boardText = b.board.kind === 'text' ? b.board.text : b.board.kind === 'graph' ? `y = ${b.board.formula}` : '';
    } else {
      if (!part.pieces.length) part.pieces.push({ text: '', markdown: false, media: [] });
      part.pieces.at(-1)!.media.push(b);
    }
  }
  if (!part.pieces.length) part.pieces.push({ text: '', markdown: false, media: [] });
  return part;
}
/** One box: something that starts with y = becomes a graph, anything else is written in dots. */
function readBoard(value: string): BoardSpec | null {
  const v = value.trim();
  if (!v) return null;
  const graph = /^y\s*=\s*(.+)/i.exec(v);
  if (!graph) return text(v);
  return readExpression(graph[1]) ? { kind: 'graph', formula: graph[1], a: 1 } : null;
}
const filled = (p: Part) => p.pieces.some((x) => x.text.trim() || x.media.length) || p.quizzes.some((q) => q.stem.trim());
const packPart = (p: Part) => ({
  id: p.id,
  title: p.title.trim(),
  blocks: [
    ...p.pieces.flatMap((x): Block[] => [...(x.text.trim() ? [{ type: x.markdown ? ('markdown' as const) : ('text' as const), text: x.text.trim() }] : []), ...x.media]),
    ...(p.board ? [{ type: 'board' as const, board: p.board }] : []),
    ...p.quizzes.flatMap((q): Block[] => {
      const kept = q.options.map((o, i) => ({ o: o.trim(), i })).filter(({ o }) => o);
      const answer = kept.findIndex(({ i }) => i === q.answer);
      return q.stem.trim() && kept.length > 1 && answer >= 0 ? [{ type: 'question', stem: q.stem.trim(), options: kept.map(({ o }) => o), answer, explanation: q.explanation.trim() }] : [];
    }),
  ],
});

interface Draft {
  title: string;
  topic: TopicChoice | null;
  color: string;
  kind: CoverKind;
  word: string;
  formula: string;
  lit: string;
  total: string;
  photo: string;
  invert: boolean;
  seed: string;
  classes: string[];
  summary: string;
  minutes: string;
  objectives: string;
  prerequisites: string;
  parts: Part[];
}
const coverSpec = (d: Draft, kind = d.kind): BoardSpec => {
  if (kind === 'photo' && d.photo) return { kind, url: d.photo, invert: d.invert };
  if (kind === 'graph') return { kind, formula: d.formula, a: 1 };
  if (kind === 'count') return { kind, total: Math.max(1, Math.min(200, Number(d.total) || 1)), lit: Math.max(0, Number(d.lit) || 0) };
  if (kind === 'pattern') return { kind, seed: d.seed || d.title || 'pola' };
  return text(d.word);
};
function start(m: Material | undefined, detail: MaterialDetail | undefined, copy: boolean, classes: string[]): Draft {
  const c = m?.cover;
  return {
    title: m ? (copy ? `${m.title} versiku` : m.title) : '',
    topic: m ? { id: m.topicId, subject: m.subject, module: m.module, name: m.topic } : null,
    color: m ? materialColor(m) : 'biru',
    kind: c && c.kind !== 'code' ? c.kind : 'text',
    word: c?.kind === 'text' ? c.text : '',
    formula: c?.kind === 'graph' ? c.formula : 'x^2-2',
    lit: String(c?.kind === 'count' ? c.lit : 7),
    total: String(c?.kind === 'count' ? c.total : 10),
    photo: c?.kind === 'photo' ? c.url : '',
    invert: c?.kind === 'photo' && !!c.invert,
    seed: c?.kind === 'pattern' ? c.seed : '',
    classes,
    summary: m?.summary ?? '',
    minutes: m ? String(m.minutes) : '',
    objectives: detail?.objectives.join('\n') ?? '',
    prerequisites: detail?.prerequisites.join('\n') ?? '',
    parts: detail?.sections.length ? detail.sections.map((s) => (copy ? { ...loadPart(s), id: undefined } : loadPart(s))) : [newPart()],
  };
}
const lines = (value: string) =>
  value
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
const estimate = (parts: Part[]) => Math.max(5, Math.round(parts.reduce((n, p) => n + p.pieces.reduce((k, x) => k + x.text.length / 220 + (x.media.length ? 2 : 0), 0) + p.quizzes.length, 0) + 3));

/** The admin writes from the admin pages, a teacher from their own. */
export const materialsHome = (role: string) => (role === 'admin' ? '/admin/content' : '/teacher/materials');

export const MaterialEditor: FC<{ id?: string; copy?: string }> = ({ id, copy }) => {
  const room = useRoom();
  const home = materialsHome(room.me.role);
  const wanted = id ?? copy;
  const { data, error } = useView(wanted ? 'material' : null, { id: wanted }, 0);
  const m = room.materials.find((x) => x.id === wanted);
  if (wanted && (!m || (id && !m.mine && room.me.role !== 'admin')))
    return (
      <Page title="Materi" scene="teacherWrite">
        <Back href={home}>Materi</Back>
        <Empty
          board={text('?')}
          color="ungu"
          title={m ? 'Materi ini milik guru lain.' : 'Materi ini tidak ada.'}
          action={
            <Link className="btn" href={m ? `${home}/tulis?salin=${m.id}` : home}>
              {m ? 'Buat salinannya' : 'Lihat semua materi'}
            </Link>
          }
        >
          {m ? 'Kamu bisa membuat salinannya, lalu mengubah salinan itu.' : 'Mungkin sudah dihapus.'}
        </Empty>
      </Page>
    );
  if (wanted && !data)
    return (
      <Page title="Materi" scene="teacherWrite">
        <Back href={home}>Materi</Back>
        <p className="p" role="status">
          {error ? 'Isinya belum bisa dibuka. Cek internetmu, lalu coba lagi.' : 'Mengambil isi materinya.'}
        </p>
      </Page>
    );
  const classes = id ? room.classes.filter((k) => k.materialIds.includes(id)).map((k) => k.id) : [];
  return <Form key={wanted ?? 'new'} id={id} copy={!!copy} material={m} detail={data} classes={classes} />;
};

const Form: FC<{ id?: string; copy: boolean; material?: Material; detail?: MaterialDetail; classes: string[] }> = ({ id, copy, material, detail, classes }) => {
  const room = useRoom();
  const home = materialsHome(room.me.role);
  const router = useRouter();
  const { act, busy } = useAct();
  const { open, toast } = useSheet();
  const upload = useUpload();
  const [d, setD] = useState(() => start(material, detail, copy, classes));
  const [shown, setShown] = useState(-1);
  const dirty = useRef(false);
  const saved = useRef(false);
  const set = (part: Partial<Draft>) => {
    dirty.current = true;
    setD((old) => ({ ...old, ...part }));
  };
  const change = (i: number, edit: (p: Part) => Part) => {
    dirty.current = true;
    setD((old) => ({ ...old, parts: old.parts.map((p, j) => (j === i ? edit(p) : p)) }));
    setShown(i);
  };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty.current && !saved.current && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const minutes = Number(d.minutes) || estimate(d.parts);
  const save = async (draft: boolean) => {
    const parts = d.parts.filter(filled);
    const problem: [string, string] | false = !d.title.trim()
      ? ['Judulnya masih kosong.', 'm-title']
      : !d.topic
        ? ['Pilih topiknya dulu.', 'm-topic']
        : !draft && !parts.length
          ? ['Isi dulu bagian pertamanya.', `p-${d.parts[0].key}-0`]
          : d.kind === 'photo' && !d.photo && ['Unggah dulu gambar sampulnya, atau pilih jenis sampul lain.', 'm-cover'];
    if (problem) {
      toast(problem[0]);
      if (problem[1].startsWith('p-')) flushSync(() => setShown(0));
      return document.getElementById(problem[1])?.focus();
    }
    const done = await act('material.save', {
      id,
      ...topicInput(d.topic!),
      title: d.title,
      summary: d.summary,
      cover: coverSpec(d),
      color: d.color,
      minutes,
      status: draft ? 'draft' : 'published',
      objectives: lines(d.objectives),
      prerequisites: lines(d.prerequisites),
      sections: parts.map(packPart),
    });
    if (!done) return;
    const changed = d.classes.length !== classes.length || d.classes.some((x) => !classes.includes(x));
    if (!draft && changed && !(await act('class.share', { materialId: done.materialId, classIds: d.classes }))) return;
    saved.current = true;
    router.push(home);
    const names = room.classes
      .filter((k) => d.classes.includes(k.id))
      .map((k) => k.name)
      .join(', ');
    toast(draft ? 'Tersimpan sebagai draf.' : names ? `Terbit di ${names}.` : 'Terbit. Bagikan ke kelas kapan saja.');
  };
  const cover = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const url = await upload(file);
    if (url) {
      set({ photo: url, kind: 'photo' });
      setShown(-1);
    }
  };
  const swap = (i: number, by: number) => {
    const parts = [...d.parts];
    [parts[i], parts[i + by]] = [parts[i + by], parts[i]];
    set({ parts });
    setShown(i + by);
  };
  const removePart = (i: number) => {
    const gone = d.parts[i];
    set({ parts: d.parts.filter((_, j) => j !== i) });
    setShown(Math.max(0, i - 1));
    toast(`Bagian ${i + 1} dihapus.`, { label: 'Batalkan', run: () => setD((old) => ({ ...old, parts: [...old.parts.slice(0, i), gone, ...old.parts.slice(i)] })) });
  };
  const at = Math.min(shown, d.parts.length - 1);
  // The form holds one part at a time; the numbers above it open the others.
  const now = Math.max(0, at);
  const part = d.parts[now];
  return (
    <Page title={id ? 'Ubah materi' : 'Buat materi'} scene="teacherWrite">
      <div className="gr">
        <form
          className="frm"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <div>
            <Back href={home}>Materi</Back>
            <h1>{id ? 'Ubah materi' : copy ? 'Salin materi' : 'Buat materi'}</h1>
          </div>
          <div>
            <label htmlFor="m-title">Judul</label>
            <input id="m-title" type="text" maxLength={160} value={d.title} onChange={(e) => set({ title: e.target.value })} onFocus={() => setShown(-1)} placeholder="Misalnya Sel tumbuhan" />
          </div>
          <div>
            <label id="m-topic-label" htmlFor="m-topic">
              Topik
            </label>
            <button type="button" className="plt2" id="m-topic" aria-labelledby="m-topic-label m-topic" aria-haspopup="dialog" onClick={() => open(<TopicPicker value={d.topic} onPick={(topic) => set({ topic })} />, 'lbr2')}>
              <span>{d.topic ? `${d.topic.subject}, ${d.topic.name}` : 'Pilih topik'}</span>
              <Icon name="right" />
            </button>
          </div>
          {activeClasses(room).length > 0 && <ClassPicker value={d.classes} onChange={(x) => set({ classes: x })} label="Bagikan ke kelas, boleh nanti" />}
          <section className="ktk">
            <fieldset>
              <legend>Sampul</legend>
              <div className="spl2">
                <input className="sr" type="file" id="m-cover" accept="image/*" onChange={(e) => void cover(e.target.files)} />
                <label htmlFor="m-cover">
                  <Icon name="upload" />
                  <span>
                    <b>Unggah sampul sendiri</b>
                    <small>JPG, PNG, atau WebP. Tampil sebagai titik, lalu jadi gambar aslinya saat ditunjuk.</small>
                  </span>
                </label>
              </div>
              <p className="p spp">Atau pilih dari sini</p>
              <div className="pilih">
                {(
                  [
                    ['text', 'Tulisan'],
                    ['photo', 'Gambar'],
                    ['graph', 'Grafik'],
                    ['count', 'Jumlah'],
                    ['pattern', 'Pola'],
                  ] as Array<[CoverKind, string]>
                ).map(([kind, name]) => (
                  <label key={kind}>
                    <input
                      type="radio"
                      name="cover"
                      checked={d.kind === kind}
                      onChange={() => {
                        set({ kind });
                        setShown(-1);
                        if (kind === 'photo' && !d.photo) {
                          const [first] = suggestCovers(`${d.title} ${d.topic?.name ?? ''} ${d.topic?.subject ?? ''}`);
                          set({ photo: coverUrl(first.id), color: first.color });
                        }
                      }}
                    />
                    <Board spec={kind === 'text' ? text(d.word.slice(0, 4) || 'Aa') : kind === 'photo' && !d.photo ? { kind: 'pattern', seed: 'Tata surya' } : coverSpec(d, kind)} color={d.color} cell={[4.5, 4]} still />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt">
              {d.kind === 'text' && (
                <>
                  <label htmlFor="c-word">Kata, angka, atau rumus</label>
                  <input id="c-word" type="text" maxLength={24} value={d.word} onChange={(e) => set({ word: e.target.value })} onFocus={() => setShown(-1)} placeholder="Misalnya sel, H2SO4, atau x^2" />
                </>
              )}
              {d.kind === 'graph' && (
                <>
                  <label htmlFor="c-formula">Persamaan</label>
                  <input id="c-formula" type="text" maxLength={80} value={d.formula} onChange={(e) => set({ formula: e.target.value })} onFocus={() => setShown(-1)} />
                  <small>{readExpression(d.formula) ? 'Pakai huruf a, misalnya a*sin(x), supaya siswa bisa menggesernya.' : 'Persamaannya belum terbaca. Contohnya x^2-2 atau 2sin(x).'}</small>
                </>
              )}
              {d.kind === 'count' && (
                <div className="dr">
                  <div>
                    <label htmlFor="c-lit">Yang diberi warna</label>
                    <input id="c-lit" type="number" inputMode="numeric" min={0} max={200} value={d.lit} onChange={(e) => set({ lit: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="c-total">Dari semuanya</label>
                    <input id="c-total" type="number" inputMode="numeric" min={1} max={200} value={d.total} onChange={(e) => set({ total: e.target.value })} />
                  </div>
                </div>
              )}
              {d.kind === 'photo' && (
                <CoverStock
                  about={`${d.title} ${d.topic?.name ?? ''} ${d.topic?.subject ?? ''}`}
                  value={d.photo}
                  onPick={(c) => {
                    set({ kind: 'photo', photo: coverUrl(c.id), invert: false, color: c.color });
                    setShown(-1);
                  }}
                />
              )}
              {d.kind === 'pattern' && (
                <button type="button" className="btn l" onClick={() => set({ seed: `${d.title || 'pola'}${Math.random().toString(36).slice(2, 6)}` })}>
                  <Icon name="redo" />
                  Coba pola lain
                </button>
              )}
            </div>
            <div className="mt">
              <ColorPicker value={d.color} onChange={(color) => set({ color })} />
            </div>
          </section>
          <div className="bgn">
            <div className="bgn-no" role="group" aria-label="Bagian materi">
              {d.parts.map((x, i) => (
                <button key={x.key} type="button" aria-pressed={i === now} aria-label={`Bagian ${i + 1}${x.title ? `, ${x.title}` : ''}`} title={x.title || undefined} onClick={() => setShown(i)}>
                  {i + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn l"
              onClick={() => {
                const fresh = newPart();
                set({ parts: [...d.parts, fresh] });
                setShown(d.parts.length);
                requestAnimationFrame(() => document.getElementById(`p-${fresh.key}-0`)?.focus());
              }}
            >
              <Icon name="add" />
              Tambah bagian
            </button>
          </div>
          <PartEditor key={part.key} part={part} index={now} total={d.parts.length} active={at === now} onChange={(edit) => change(now, edit)} onShow={() => setShown(now)} onMove={(by) => swap(now, by)} onRemove={() => removePart(now)} />
          <details className="lnn">
            <summary>Ringkasan, tujuan, dan lama membaca</summary>
            <div className="frm">
              <div>
                <label htmlFor="m-summary">Ringkasan</label>
                <input id="m-summary" type="text" maxLength={600} value={d.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="Satu kalimat tentang isinya" />
              </div>
              <div>
                <label htmlFor="m-goals">Setelah membaca, siswa bisa</label>
                <textarea id="m-goals" rows={3} value={d.objectives} onChange={(e) => set({ objectives: e.target.value })} placeholder="Satu tujuan di setiap baris" />
              </div>
              <div>
                <label htmlFor="m-before">Yang perlu dipahami dulu</label>
                <textarea id="m-before" rows={2} value={d.prerequisites} onChange={(e) => set({ prerequisites: e.target.value })} placeholder="Satu hal di setiap baris" />
              </div>
              <div>
                <label htmlFor="m-minutes">Lama membaca (menit)</label>
                <input id="m-minutes" type="number" inputMode="numeric" min={1} max={600} value={d.minutes} onChange={(e) => set({ minutes: e.target.value })} placeholder={`Dihitung sendiri, sekitar ${estimate(d.parts)}`} />
              </div>
            </div>
          </details>
          <div className="br2 akh">
            <button className="btn" disabled={busy}>
              {id && material?.status === 'published' ? 'Simpan perubahan' : 'Terbitkan'}
            </button>
            <button type="button" className="btn l" disabled={busy} onClick={() => void save(true)}>
              {id && material?.status === 'published' ? 'Jadikan draf' : 'Simpan draf'}
            </button>
          </div>
        </form>
        <aside className="tlk">
          <p className="p">Yang dilihat siswa</p>
          <Preview draft={d} at={at} minutes={minutes} onMove={(by) => setShown(Math.max(-1, Math.min(d.parts.length - 1, at + by)))} />
        </aside>
      </div>
    </Page>
  );
};

interface PartEditorProps {
  part: Part;
  index: number;
  total: number;
  active: boolean;
  onChange: (edit: (p: Part) => Part) => void;
  onShow: () => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}
const PartEditor: FC<PartEditorProps> = ({ part: p, index: i, total, active, onChange, onShow, onMove, onRemove }) => {
  const { toast } = useSheet();
  const fields = useRef<Array<HTMLTextAreaElement | null>>([]);
  const piece = (j: number, edit: Partial<Piece>) => onChange((old) => ({ ...old, pieces: old.pieces.map((x, k) => (k === j ? { ...x, ...edit } : x)) }));
  const quiz = (j: number, edit: Partial<Quiz>) => onChange((old) => ({ ...old, quizzes: old.quizzes.map((x, k) => (k === j ? { ...x, ...edit } : x)) }));
  /** Wraps what is selected, or puts a mark in front of the line. */
  const mark = (j: number, kind: 'key' | 'bold' | 'heading' | 'list') => {
    const node = fields.current[j];
    if (!node) return;
    let [from, to] = [node.selectionStart, node.selectionEnd];
    const v = node.value;
    while (v[from] === ' ') from++;
    while (to > from && v[to - 1] === ' ') to--;
    if (kind === 'heading' || kind === 'list') {
      const line = v.lastIndexOf('\n', from - 1) + 1;
      const sign = kind === 'heading' ? '### ' : '- ';
      const chosen = v.slice(line, Math.max(to, line));
      piece(j, {
        text:
          v.slice(0, line) +
          (chosen || '')
            .split('\n')
            .map((x) => sign + x)
            .join('\n') +
          v.slice(Math.max(to, line)),
        markdown: true,
      });
      return node.focus();
    }
    if (from >= to) {
      toast('Blok dulu katanya di kotak, lalu tekan lagi.');
      return node.focus();
    }
    const sign = kind === 'bold' ? '**' : '*';
    const inside = v.slice(from, to).replace(/\*/g, '');
    piece(j, { text: `${v.slice(0, from)}${sign}${inside}${sign}${v.slice(to)}`, ...(kind === 'bold' ? { markdown: true } : {}) });
    node.focus();
  };
  const special = p.board && p.board.kind !== 'text' && p.board.kind !== 'graph' && !p.boardText;
  return (
    <section className={`ktk lyr ${active ? 'on' : ''}`} onFocus={() => !active && onShow()}>
      <div className="lyt">
        <label htmlFor={`p-${p.key}-title`}>Bagian {i + 1}</label>
        <div className="pnh">
          {total > 1 && (
            <>
              <button type="button" disabled={!i} onClick={() => onMove(-1)} aria-label={`Naikkan bagian ${i + 1}`}>
                <Icon name="up" />
              </button>
              <button type="button" disabled={i === total - 1} onClick={() => onMove(1)} aria-label={`Turunkan bagian ${i + 1}`}>
                <Icon name="down" />
              </button>
              <button type="button" onClick={onRemove} aria-label={`Hapus bagian ${i + 1}`}>
                <Icon name="trash" />
              </button>
            </>
          )}
        </div>
      </div>
      <input id={`p-${p.key}-title`} type="text" maxLength={160} value={p.title} onChange={(e) => onChange((old) => ({ ...old, title: e.target.value }))} placeholder="Judul bagian, boleh kosong" />
      {p.pieces.map((x, j) => (
        <div key={j} className="mt">
          <textarea
            ref={(node) => {
              fields.current[j] = node;
            }}
            id={`p-${p.key}-${j}`}
            rows={x.text.length > 400 ? 10 : 4}
            value={x.text}
            onChange={(e) => piece(j, { text: e.target.value })}
            placeholder={j ? 'Lanjutan tulisannya' : 'Tulis satu gagasan di sini'}
            aria-label={j ? `Lanjutan bagian ${i + 1}` : `Isi bagian ${i + 1}`}
          />
          <div className="ttb">
            {(
              [
                ['key', 'Tandai kata penting'],
                ['bold', 'Tebal'],
                ['heading', 'Judul kecil'],
                ['list', 'Daftar'],
              ] as const
            ).map(([kind, name]) =>
              kind === 'key' && x.markdown ? null : (
                <button key={kind} type="button" className="lk" onClick={() => mark(j, kind)}>
                  {kind === 'key' && <Icon name="highlight" />}
                  {name}
                </button>
              )
            )}
            {j > 0 && (
              <button type="button" className="lk" onClick={() => onChange((old) => ({ ...old, pieces: old.pieces.filter((_, k) => k !== j) }))}>
                Hapus lanjutan ini
              </button>
            )}
          </div>
          <Writer media={x.media} onMedia={(media) => piece(j, { media })} field={() => fields.current[j]} />
        </div>
      ))}
      {p.pieces.at(-1)!.media.length > 0 && (
        <button type="button" className="lk" onClick={() => onChange((old) => ({ ...old, pieces: [...old.pieces, { text: '', markdown: false, media: [] }] }))}>
          <Icon name="add" />
          Lanjutkan tulisan di bawahnya
        </button>
      )}
      <div className="ptb">
        <label htmlFor={`p-${p.key}-board`}>Papan titik di sampingnya</label>
        <input
          id={`p-${p.key}-board`}
          type="text"
          maxLength={60}
          value={p.boardText}
          onChange={(e) => onChange((old) => ({ ...old, boardText: e.target.value, board: readBoard(e.target.value) }))}
          placeholder={special ? 'Papan yang sudah ada tetap dipakai' : 'Ikut kata penting. Atau tulis H2O, atau y = 2sin(x)'}
        />
        {/^y\s*=/i.test(p.boardText.trim()) && !p.board && <small>Persamaannya belum terbaca. Contohnya y = x^2-2.</small>}
      </div>
      {p.quizzes.map((q, j) => (
        <div key={j} className="tyb">
          <div className="lyt">
            <label htmlFor={`q-${p.key}-${j}`}>Pertanyaan setelah membaca</label>
            <button type="button" className="lk" onClick={() => onChange((old) => ({ ...old, quizzes: old.quizzes.filter((_, k) => k !== j) }))}>
              Hapus
            </button>
          </div>
          <input id={`q-${p.key}-${j}`} type="text" maxLength={2000} value={q.stem} onChange={(e) => quiz(j, { stem: e.target.value })} placeholder="Cek satu hal yang baru dibaca" />
          <div className="ops kcl4">
            {q.options.map((o, k) => (
              <div key={k} className={q.answer === k ? 'bnr' : ''}>
                <button type="button" className="knc" aria-pressed={q.answer === k} aria-label={`Tandai ${LETTERS[k]} benar`} onClick={() => quiz(j, { answer: k })}>
                  {q.answer === k ? <Icon name="check" /> : LETTERS[k]}
                </button>
                <div>
                  <input type="text" maxLength={500} value={o} onChange={(e) => quiz(j, { options: q.options.map((x, n) => (n === k ? e.target.value : x)) })} aria-label={`Pilihan ${LETTERS[k]}`} placeholder={`Pilihan ${LETTERS[k]}`} />
                </div>
              </div>
            ))}
          </div>
          <input type="text" maxLength={2000} value={q.explanation} onChange={(e) => quiz(j, { explanation: e.target.value })} aria-label="Penjelasan jawabannya" placeholder="Penjelasan jawabannya, boleh kosong" />
        </div>
      ))}
      <button type="button" className="lk" onClick={() => onChange((old) => ({ ...old, quizzes: [...old.quizzes, { type: 'question', stem: '', options: ['', '', ''], answer: 0, explanation: '' }] }))}>
        <Icon name="add" />
        Pertanyaan setelah membaca
      </button>
    </section>
  );
};

const Preview: FC<{ draft: Draft; at: number; minutes: number; onMove: (by: number) => void }> = ({ draft: d, at, minutes, onMove }) => {
  const p = d.parts[at];
  const word =
    p &&
    p.pieces
      .filter((x) => !x.markdown)
      .map((x) => keyword(x.text))
      .find(Boolean);
  const spec = p?.board ?? (word ? text(word) : coverSpec(d));
  const quiz = p?.quizzes[0];
  return (
    <div className="tlkk">
      <section className="papan" style={tint(d.color)}>
        <Board spec={spec.kind === 'text' && !spec.text ? text(d.title.split(' ')[0].slice(0, 10) || 'Aa') : spec} color={d.color} cell={[9, 7]} />
      </section>
      <div className="tlki">
        <div className="tli">
          {p ? (
            <>
              {p.title && <h2>{p.title}</h2>}
              <div className="kata">
                {p.pieces.map((x, i) => (
                  <div key={i}>
                    {x.markdown ? <Markdown text={withoutHeading(x.text, p.title, d.title)} /> : <Prose text={x.text || (i ? '' : 'Bagian ini masih kosong.')} />}
                    <Media blocks={x.media} color={d.color} />
                  </div>
                ))}
              </div>
              {quiz && (
                <>
                  <h3>
                    <Line>{quiz.stem || 'Pertanyaannya'}</Line>
                  </h3>
                  <Options question={{ id: 'q', kind: 'single', intro: '', stem: quiz.stem, media: [], options: quiz.options.map((o, i) => ({ key: String(i), text: o })) }} answer={null} check={{ ok: true, answer: [String(quiz.answer)] }} />
                </>
              )}
            </>
          ) : (
            <>
              <h2>
                <Line>{d.title || 'Judul materi'}</Line>
              </h2>
              <p className="p">
                {d.topic ? `${d.topic.name}, ` : ''}sekitar {minutes} menit
              </p>
            </>
          )}
        </div>
        <div className="tln">
          <span>{p ? `Bagian ${at + 1} dari ${d.parts.length}` : 'Sampul'}</span>
          <div className="pnh">
            <button type="button" disabled={at < 0} onClick={() => onMove(-1)} aria-label="Sebelumnya">
              <Icon name="left" />
            </button>
            <button type="button" disabled={at >= d.parts.length - 1} onClick={() => onMove(1)} aria-label="Berikutnya">
              <Icon name="right" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const TopicPicker: FC<{ value: TopicChoice | null; onPick: (topic: TopicChoice) => void }> = ({ value, onPick }) => {
  const room = useRoom();
  const { close } = useSheet();
  const subjects = Array.from(new Set([...Object.keys(TOPICS), ...room.topics.map((t) => t.subject)]));
  const [subject, setSubject] = useState(value?.subject ?? subjects[0]);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shelf = topicShelf(room.topics, subject);
  const pick = (t: TopicChoice) => {
    onPick(t);
    close();
  };
  const known = shelf.some(([, list]) => list.some((t) => t.name.toLowerCase() === q));
  const found = shelf.map(([module, list]) => [module, list.filter((t) => !q || `${t.name} ${module}`.toLowerCase().includes(q))] as const).filter(([, list]) => list.length);
  return (
    <SheetFrame title="Pilih topik">
      <label className="cr tpc">
        <Icon name="search" />
        <input type="text" maxLength={160} autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Cari atau tulis topik baru" placeholder="Cari atau tulis topik baru" />
      </label>
      <div className="srg tpm" role="group" aria-label="Pelajaran">
        {subjects.map((s) => (
          <button key={s} type="button" aria-pressed={s === subject} onClick={() => setSubject(s)}>
            {s}
          </button>
        ))}
      </div>
      <div id="tpi">
        {q && !known && (
          <button type="button" className="tpb" onClick={() => pick({ subject, module: '', name: query.trim() })}>
            <Icon name="add" />
            <span>
              Pakai topik baru: <b>{query.trim()}</b>
            </span>
          </button>
        )}
        {found.map(([module, list]) => (
          <section key={module}>
            <h3>{module}</h3>
            <div className="tpk">
              {list.map((t) => {
                const n = room.materials.filter((m) => m.topicId === t.id).length;
                return (
                  <button key={t.name} type="button" aria-pressed={value?.name === t.name && value.subject === subject} onClick={() => pick(t)}>
                    <span>{t.name}</span>
                    {n > 0 && <small>{n} materi</small>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {!found.length && !q && <p className="p">Belum ada contoh topik untuk pelajaran ini. Tulis topikmu di atas.</p>}
      </div>
    </SheetFrame>
  );
};
