'use client';

import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { DOMAIN_NAME, DOMAINS, NEEDED, nodeName, NODES, nodesOf, PATH, type Domain, type PathNode } from '@/lib/exam-path';
import { MAX_TAB_VIOLATIONS } from '@/lib/msat-session';
import { key } from '@/lib/question-file';
import type { ContentTaxonomy } from '@/types/taxonomy';
import QuestionRenderer from '@/components/shared/QuestionRenderer';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { useUpload } from '@/features/classroom/data';
import type { Block } from '@/features/classroom/types';
import { Icon } from '@/features/classroom/ui/icons';
import { AddButton, SearchBox } from '@/features/classroom/ui/kit';
import { QuestionImport } from '@/features/classroom/ui/QuestionImport';
import { Media, Prose } from '@/features/classroom/ui/rich';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { insertAtCursor, Writer, type Field as TextArea } from '@/features/classroom/ui/Writer';
import { useAsk } from '../Confirm';
import { PathMap } from '../ExamPath';
import { EXAM_COLUMNS, EXAM_EXAMPLES, EXAM_LISTS, examReader, withPicture } from '../exam-rows';
import { count } from '../format';
import { NameField, type Name } from '../NameField';
import { plain } from '../ItemQuality';
import { QuestionRows, TopicList } from '../QuestionRows';
import { TopicField } from '../TopicField';
import { Bar, Choice, Field, FormSheet, has, Loading, Nothing, Page, Part, Pick, Tag, TextButton, Trouble } from '../ui';
import { Problem, useAdmin } from '../useAdmin';

export const EXAM_BANK = '/api/admin/msat/questions';
const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
type Letter = (typeof LETTERS)[number];
export interface ExamQuestion {
  id: string;
  intro?: string;
  stem: string;
  media?: Block[];
  options: Record<string, string>;
  explanation?: string;
  explanationMedia?: Block[];
  correctAnswer: string;
  stage: 1 | 2 | 3;
  difficulty: string;
  categoryLabel: string;
  cognitiveDomain: Domain;
  cognitiveLevel: string;
  topic: string;
  module: string;
  subElement?: string;
  competency?: string;
  status: string;
  taxonomy?: ContentTaxonomy | null;
}
/** konsep-mol is written Konsep mol. */
export const topicName = (t?: string) => (t ? t.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Tanpa topik');
export const placeWords = (q: ExamQuestion) => {
  const nodes = nodesOf(q);
  return nodes.length ? nodes.map((n) => PATH[n].name).join(' atau ') : q.categoryLabel;
};

interface PaperProps {
  intro?: string;
  stem: string;
  media?: Block[];
  options: Record<string, string>;
  right: string;
}
const Paper: FC<PaperProps> = ({ intro, stem, media = [], options, right }) => (
  <div className="x-paper">
    {intro?.trim() && (
      <div className="crt">
        <Prose text={intro} />
      </div>
    )}
    {media.length > 0 && (
      <div className="mds">
        <Media blocks={media} />
      </div>
    )}
    <div className="stem">{stem.trim() ? <QuestionRenderer content={stem} /> : 'Pertanyaannya tampil di sini.'}</div>
    <ol>
      {LETTERS.map((k) => (
        <li key={k} className={k === right ? 'on' : ''}>
          <b>{k}</b>
          <span>{options[k]?.trim() ? <QuestionRenderer content={options[k]} /> : `Pilihan ${k}`}</span>
        </li>
      ))}
    </ol>
  </div>
);
const Why: FC<{ text?: string; media?: Block[] }> = ({ text, media = [] }) =>
  text?.trim() || media.length ? (
    <div className="pbh">
      <b>Pembahasan</b>
      {text?.trim() && <QuestionRenderer content={text} />}
      <Media blocks={media} />
    </div>
  ) : null;

/** Chapters offered before the bank has any question in them. */
const CHAPTERS = ['Kimia Dasar', 'Kimia Analitik', 'Kimia Organik', 'Kimia Anorganik', 'Kimia Fisik'];
/** Every name in use once, however it was typed, with the number of questions under it. */
const tally = (values: string[], offered: string[] = []): Name[] => {
  const out = new Map<string, Name>();
  for (const value of offered) out.set(key(value), { value, label: value, used: 0 });
  for (const value of values) {
    const seen = out.get(key(value));
    if (seen) seen.used += 1;
    else if (value.trim()) out.set(key(value), { value, label: topicName(value), used: 1 });
  }
  return Array.from(out.values()).sort((a, b) => a.label.localeCompare(b.label, 'id'));
};

const BLANK = {
  module: '',
  topic: '',
  stage: 1 as 1 | 2 | 3,
  node: 'stage1_medium' as PathNode,
  cognitiveDomain: 'knowing' as Domain,
  cognitiveLevel: 'L1',
  intro: null as string | null,
  stem: '',
  media: [] as Block[],
  options: { A: '', B: '', C: '', D: '', E: '' } as Record<Letter, string>,
  /** The pictures of the choices, taken out of their texts while editing. */
  pictures: {} as Partial<Record<Letter, string>>,
  correctAnswer: 'A',
  explanation: '',
  explanationMedia: [] as Block[],
  subElement: '',
  competency: '',
  taxonomy: {} as ContentTaxonomy,
};
const CHOICE_PICTURE = /^!\[[^\]]*\]\(([^)]+)\)\s*/;
const fromBank = (q: ExamQuestion): typeof BLANK => {
  const texts = { ...BLANK.options, ...q.options };
  return {
    module: q.module,
    topic: q.topic ?? '',
    stage: q.stage,
    node: nodesOf(q)[0] ?? NODES.find((n) => PATH[n].stage === q.stage)!,
    cognitiveDomain: q.cognitiveDomain,
    cognitiveLevel: q.cognitiveLevel,
    intro: q.intro || null,
    stem: q.stem,
    media: q.media ?? [],
    options: Object.fromEntries(LETTERS.map((k) => [k, texts[k].replace(CHOICE_PICTURE, '')])) as Record<Letter, string>,
    pictures: Object.fromEntries(LETTERS.flatMap((k) => (CHOICE_PICTURE.test(texts[k]) ? [[k, CHOICE_PICTURE.exec(texts[k])![1]]] : []))),
    correctAnswer: q.correctAnswer,
    explanation: q.explanation ?? '',
    explanationMedia: q.explanationMedia ?? [],
    subElement: q.subElement ?? '',
    competency: q.competency ?? '',
    taxonomy: q.taxonomy ?? {},
  };
};
const QuestionForm: FC<{ q?: ExamQuestion; at?: PathNode; all: ExamQuestion[]; onDone: () => void }> = ({ q, at, all, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const upload = useUpload();
  const [f, setF] = useState(() => (q ? fromBank(q) : { ...BLANK, node: at ?? BLANK.node }));
  // An older label stays as it is until the level is changed by hand.
  const [moved, setMoved] = useState(!q);
  const put = (part: Partial<typeof f>) => setF((old) => ({ ...old, ...part }));
  const last = useRef<TextArea | null>(null);
  const stem = useRef<HTMLTextAreaElement>(null);
  const why = useRef<HTMLTextAreaElement>(null);
  const touch = (e: { currentTarget: TextArea }) => (last.current = e.currentTarget);
  const chapters = useMemo(() => tally(all.map((x) => x.module), CHAPTERS), [all]);
  const chapter = chapters.find((n) => key(n.value) === key(f.module));
  const topics = useMemo(() => tally((chapter?.used ? all.filter((x) => key(x.module) === key(chapter.value)) : all).map((x) => x.topic)), [all, chapter]);
  const picture = async (k: Letter, files: FileList | null) => {
    const file = files?.[0];
    const url = file && (await upload(file));
    if (url) setF((old) => ({ ...old, pictures: { ...old.pictures, [k]: url } }));
  };
  const options = Object.fromEntries(LETTERS.map((k) => [k, withPicture(k, f.options[k].trim(), f.pictures[k])])) as Record<Letter, string>;
  const missing = f.stem.trim().length < 10 && !(f.media.length && f.stem.trim()) ? 'Pertanyaan minimal 10 huruf.' : LETTERS.some((k) => !options[k]) ? 'Lengkapi kelima pilihannya.' : !f.module.trim() ? 'Pilih atau tulis babnya.' : '';
  return (
    <FormSheet
      title={q ? 'Ubah soal Exam' : 'Soal Exam baru'}
      save={q ? 'Simpan perubahan' : 'Simpan soal'}
      onSave={async () => {
        if (missing) throw new Problem(missing, 400);
        const { node, pictures: _pictures, stage: _stage, ...rest } = f;
        const topic = topics.find((n) => key(n.value) === key(f.topic))?.value ?? f.topic.trim();
        const body = { ...rest, module: chapter?.value ?? f.module.trim(), topic, intro: f.intro ?? '', options, stage: PATH[node].stage, ...(moved ? { difficulty: PATH[node].difficulty, categoryLabel: PATH[node].labels[0] } : {}) };
        await call(q ? `${EXAM_BANK}/${q.id}` : EXAM_BANK, { method: q ? 'PATCH' : 'POST', body });
        toast(q ? 'Soal diperbarui' : 'Soal ditambahkan');
        onDone();
      }}
    >
      <div className="x-write">
        <div>
          <Field label="Dipakai di jalur" hint="Tingkat sulitnya mengikuti jalur ini.">
            {(id) => (
              <select id={id} value={f.node} onChange={(e) => (setMoved(true), put({ node: e.target.value as PathNode }))}>
                {NODES.map((n) => (
                  <option key={n} value={n}>
                    {nodeName(n)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field half label="Domain kognitif">
            {(id) => (
              <select id={id} value={f.cognitiveDomain} onChange={(e) => put({ cognitiveDomain: e.target.value as Domain })}>
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {DOMAIN_NAME[d]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field half label="Level kognitif">
            {(id) => (
              <select id={id} value={f.cognitiveLevel} onChange={(e) => put({ cognitiveLevel: e.target.value })}>
                {['L1', 'L2', 'L3'].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            )}
          </Field>
          {f.intro !== null && (
            <div>
              <div className="lyt">
                <label htmlFor="x-intro">Cerita atau data</label>
                <button type="button" className="lk" onClick={() => put({ intro: null })}>
                  Hapus
                </button>
              </div>
              <textarea id="x-intro" rows={3} value={f.intro} onFocus={touch} onChange={(e) => put({ intro: e.target.value })} />
            </div>
          )}
          <div>
            <div className="lyt">
              <label htmlFor="x-stem">Pertanyaan</label>
              {f.intro === null && (
                <button type="button" className="lk" onClick={() => put({ intro: '' })}>
                  <Icon name="add" />
                  Cerita atau data
                </button>
              )}
            </div>
            <textarea ref={stem} id="x-stem" rows={3} value={f.stem} onFocus={touch} onChange={(e) => put({ stem: e.target.value })} placeholder="Tulis pertanyaannya. Rumus, gambar, video, tautan, dan tabel ditambah lewat tombol di bawah." />
            <Writer media={f.media} onMedia={(media) => put({ media })} field={() => (last.current?.isConnected && last.current !== why.current ? last.current : stem.current)} />
            {f.media.some((b) => b.type === 'link') && <small className="x-warn">Tautan terbuka di tab baru. Saat ujian, membuka tab lain tercatat sebagai keluar dari halaman, dan ujian berhenti setelah {MAX_TAB_VIOLATIONS} kali.</small>}
          </div>
          <fieldset className="x-opts2">
            <legend>Pilihan jawaban, tekan hurufnya untuk menandai yang benar</legend>
            <div className="ops">
              {LETTERS.map((k) => {
                const on = f.correctAnswer === k;
                return (
                  <div key={k} className={on ? 'bnr' : ''}>
                    <button type="button" className="knc" aria-pressed={on} aria-label={`Tandai ${k} sebagai jawaban benar`} onClick={() => put({ correctAnswer: k })}>
                      {on ? <Icon name="check" /> : k}
                    </button>
                    <div>
                      {f.pictures[k] && (
                        <span className="ogm">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={f.pictures[k]} alt="" />
                          <button type="button" className="bul" onClick={() => put({ pictures: { ...f.pictures, [k]: undefined } })} aria-label={`Hapus gambar pilihan ${k}`}>
                            <Icon name="trash" />
                          </button>
                        </span>
                      )}
                      <input type="text" id={`x-o${k}`} aria-label={`Pilihan ${k}`} placeholder={f.pictures[k] ? 'Keterangan, boleh kosong' : `Pilihan ${k}`} value={f.options[k]} onFocus={touch} onChange={(e) => put({ options: { ...f.options, [k]: e.target.value } })} />
                    </div>
                    <button
                      type="button"
                      className="bul"
                      title="Rumus"
                      aria-label={`Rumus untuk pilihan ${k}`}
                      onClick={() => {
                        const field = document.getElementById(`x-o${k}`) as HTMLInputElement;
                        insertAtCursor(field, '$$');
                        field.setSelectionRange(field.selectionStart! - 1, field.selectionStart! - 1);
                      }}
                    >
                      <Icon name="formula" />
                    </button>
                    <input className="sr" type="file" id={`x-i${k}`} accept="image/*" onChange={(e) => void picture(k, e.target.files)} />
                    <label htmlFor={`x-i${k}`} className="bul" title="Gambar">
                      <span className="sr">Gambar untuk pilihan {k}</span>
                      <Icon name="picture" />
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <div>
            <label htmlFor="x-why">Pembahasan</label>
            <textarea ref={why} id="x-why" rows={2} value={f.explanation} onChange={(e) => put({ explanation: e.target.value })} placeholder="Boleh kosong. Hanya dibaca admin, peserta tidak melihatnya." />
            <Writer media={f.explanationMedia} onMedia={(explanationMedia) => put({ explanationMedia })} field={() => why.current} />
          </div>
          <Field half label="Bab" hint="Pilih dari daftar, atau hapus lalu tulis bab baru.">
            {(id) => <NameField id={id} kind="bab" names={chapters} value={f.module} onChange={(module) => put({ module })} placeholder="Pilih atau tulis bab" />}
          </Field>
          <Field half label="Topik" hint={chapter?.used ? `Topik yang sudah ada di ${chapter.label}.` : 'Boleh kosong.'}>
            {(id) => <NameField id={id} kind="topik" names={topics} value={f.topic} onChange={(topic) => put({ topic })} placeholder="Misalnya konsep mol" />}
          </Field>
          <details className="a-more">
            <summary>Keterangan tambahan</summary>
            <Field label="Elemen">{(id) => <input id={id} type="text" value={f.subElement} onChange={(e) => put({ subElement: e.target.value })} />}</Field>
            <Field label="Kompetensi">{(id) => <input id={id} type="text" value={f.competency} onChange={(e) => put({ competency: e.target.value })} />}</Field>
            <TopicField value={f.taxonomy} onChange={(taxonomy) => put({ taxonomy })} />
          </details>
        </div>
        <div>
          <small>Yang dilihat peserta, tanpa tanda jawaban</small>
          <Paper intro={f.intro ?? ''} stem={f.stem} media={f.media} options={options} right={f.correctAnswer} />
          <Why text={f.explanation} media={f.explanationMedia} />
        </div>
      </div>
    </FormSheet>
  );
};

const Detail: FC<{ q: ExamQuestion; all: ExamQuestion[]; onDone: () => void }> = ({ q, all, onDone }) => {
  const { open, close } = useSheet();
  const { call, act } = useAdmin();
  const ask = useAsk();
  const used = q.status === 'active';
  const toggle = async () => {
    if (await act(() => call(`${EXAM_BANK}/${q.id}`, { method: 'PATCH', body: { status: used ? 'inactive' : 'active' } }), used ? 'Soal tidak dipakai lagi untuk ujian baru' : 'Soal dipakai lagi')) (close(), onDone());
  };
  const remove = async () => {
    if (!(await ask({ title: 'Hapus soal ini?', body: 'Soalnya hilang selamanya, juga dari ujian yang belum dimulai. Kalau hanya ingin menyimpannya, pilih Berhenti memakai.', yes: 'Hapus soal', danger: true }))) return;
    if (await act(() => call(`${EXAM_BANK}/${q.id}`, { method: 'DELETE' }), 'Soal dihapus')) (close(), onDone());
  };
  return (
    <SheetFrame
      title={`Soal tahap ${q.stage}`}
      footer={
        <div className="br2">
          <button type="button" className="btn" onClick={() => open(<QuestionForm q={q} all={all} onDone={onDone} />, 'lbr')}>
            Ubah soal
          </button>
          <TextButton onClick={() => void toggle()}>{used ? 'Berhenti memakai' : 'Pakai lagi'}</TextButton>
          <TextButton danger onClick={() => void remove()}>
            Hapus
          </TextButton>
        </div>
      }
    >
      <Paper intro={q.intro} stem={q.stem} media={q.media} options={q.options} right={q.correctAnswer} />
      <Why text={q.explanation} media={q.explanationMedia} />
      <dl className="a-facts a-gaptop">
        <dt>Jalur</dt>
        <dd>{placeWords(q)}</dd>
        <dt>Domain kognitif</dt>
        <dd>
          {DOMAIN_NAME[q.cognitiveDomain]}, level {q.cognitiveLevel}
        </dd>
        <dt>Topik</dt>
        <dd>{[topicName(q.topic), topicName(q.module)].join(', ')}</dd>
        {q.subElement && (
          <>
            <dt>Elemen</dt>
            <dd>{q.subElement}</dd>
          </>
        )}
        {q.competency && (
          <>
            <dt>Kompetensi</dt>
            <dd>{q.competency}</dd>
          </>
        )}
      </dl>
    </SheetFrame>
  );
};

const KIND: Partial<Record<Block['type'], string>> = { image: 'gambar', video: 'video', link: 'tautan', table: 'tabel', formula: 'rumus' };
/** "Gambar, tabel": what a question carries besides its text. */
const attachments = (media: Block[]) =>
  Array.from(new Set(media.flatMap((b) => KIND[b.type] ?? [])))
    .join(', ')
    .replace(/^./, (c) => c.toUpperCase());
const DOMAIN_TONE = { knowing: 'violet', applying: 'blue', reasoning: 'sun' } as const;
/** The seven sets of the exam in small, with the ones this question belongs to lit. */
const MiniPath: FC<{ on: PathNode[] }> = ({ on }) => (
  <span className="q-path" aria-hidden="true">
    {[1, 2, 3].map((stage) => (
      <span key={stage}>
        {NODES.filter((n) => PATH[n].stage === stage).map((n) => (
          <i key={n} className={on.includes(n) ? 'on' : ''} />
        ))}
      </span>
    ))}
  </span>
);

export const ExamBank: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ questions: ExamQuestion[] }>(`${EXAM_BANK}?limit=5000`, { refreshInterval: 0 });
  const params = useSearchParams();
  const { open } = useSheet();
  const { act, call } = useAdmin();
  const [query, setQuery] = useState('');
  const [node, setNode] = useState<PathNode | null>(null);
  const [domain, setDomain] = useState<Domain | ''>('');
  const [chapter, setChapter] = useState('');
  const [topic, setTopic] = useState('');
  const [used, setUsed] = useState<'active' | 'inactive'>('active');
  const all = useMemo(() => data?.questions ?? [], [data]);
  const refresh = () => void mutate();
  const show = (q: ExamQuestion) => open(<Detail q={q} all={all} onDone={refresh} />, 'lbr2');
  const wanted = params.get('buka');
  useEffect(() => {
    const found = wanted && all.find((q) => q.id === wanted);
    if (found) show(found);
    // Opens once for the address that asked for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, !all.length]);
  const active = all.filter((q) => q.status === 'active');
  const stock = (n: PathNode, d: Domain) => active.filter((q) => q.cognitiveDomain === d && nodesOf(q).includes(n)).length;
  const thin = (n: PathNode) => DOMAINS.reduce((sum, d) => sum + Math.max(0, NEEDED - stock(n, d)), 0);
  const here = useMemo(
    () => all.filter((q) => (q.status === 'active') === (used === 'active') && (!node || nodesOf(q).includes(node)) && (!domain || q.cognitiveDomain === domain) && (!chapter || key(q.module) === chapter) && has(query, q.stem, q.topic, q.module, q.competency)),
    [all, used, node, domain, chapter, query]
  );
  const chapters = useMemo(() => tally(all.map((q) => q.module)), [all]);
  const rows = topic ? here.filter((q) => topicName(q.topic) === topic) : here;
  const short = NODES.filter((n) => thin(n) > 0);
  return (
    <Page
      title="Bank soal Exam"
      about="Satu ujian memakai 12 soal di tiap jalur: 4 knowing, 4 applying, 4 reasoning."
      facts={
        data && [
          { label: 'Soal dipakai', value: count(active.length), note: all.length > active.length ? `${count(all.length - active.length)} tidak dipakai` : 'semuanya dipakai' },
          ...DOMAINS.map((d) => ({
            label: DOMAIN_NAME[d],
            value: count(active.filter((q) => q.cognitiveDomain === d).length),
            note: d === 'knowing' ? 'mengingat dan mengenali' : d === 'applying' ? 'memakai rumus dan konsep' : 'menalar beberapa langkah',
          })),
        ]
      }
      actions={
        <>
          <button type="button" className="btn l" disabled={!data} onClick={() => open(<QuestionImport name="Templat soal Exam" columns={EXAM_COLUMNS} lists={EXAM_LISTS} examples={EXAM_EXAMPLES} read={examReader(Array.from(new Set(all.map((q) => q.topic).filter(Boolean))))} known={all.map((q) => q.stem)} save={(items) => act(() => call(`${EXAM_BANK}/import`, { method: 'POST', body: { items } }))} onDone={refresh} />, 'lbr2')}>
            <Icon name="upload" />
            Impor soal
          </button>
          <AddButton onClick={() => open(<QuestionForm at={node ?? undefined} all={all} onDone={refresh} />, 'lbr')}>Tambah soal</AddButton>
        </>
      }
    >
      {!data ? (
        error ? (
          <Trouble onRetry={refresh} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <Part title="Persediaan tiap jalur" about={short.length ? `${short.map(nodeName).join('; ')} belum cukup untuk satu ujian.` : 'Semua jalur cukup untuk membuat ujian. Tekan satu jalur untuk melihat soalnya.'}>
            <PathMap
              picked={node}
              onPick={(n) => setNode(node === n ? null : n)}
              end={(n) => (thin(n) ? `kurang ${thin(n)}` : 'cukup')}
              cell={(n) => (
                <span className="x-stock">
                  {DOMAINS.map((d) => (
                    <span key={d} className={stock(n, d) < NEEDED ? 'low' : ''}>
                      <b>{count(stock(n, d))}</b> {DOMAIN_NAME[d].toLowerCase()}
                    </span>
                  ))}
                </span>
              )}
            />
          </Part>
          <section className="a-part q-room">
            <div className="a-parthead">
              <h2>{node ? nodeName(node) : 'Semua soal'}</h2>
              {node && <TextButton onClick={() => setNode(null)}>Tampilkan semua jalur</TextButton>}
            </div>
            <Bar>
              <SearchBox value={query} onChange={setQuery} label="Cari isi soal atau topik" />
              <Choice label="Domain kognitif" value={domain} onChange={(v) => setDomain(v)} options={[['', 'Semua'], ...DOMAINS.map((d) => [d, DOMAIN_NAME[d]] as const)]} />
              <Pick label="Bab" value={chapter} onChange={(v) => (setChapter(v), setTopic(''))} options={[['', 'Semua bab'], ...chapters.map((n) => [key(n.value), `${n.label} (${count(n.used)})`] as const)]} />
              <Pick
                label="Status"
                value={used}
                onChange={(v) => setUsed(v)}
                options={[
                  ['active', `Dipakai (${count(active.length)})`],
                  ['inactive', `Tidak dipakai (${count(all.length - active.length)})`],
                ]}
              />
            </Bar>
            <div>
              <TopicList rows={here} topic={(q) => topicName(q.topic)} value={topic} onChange={setTopic} />
              <QuestionRows
                key={`${node}${domain}${chapter}${topic}${used}${query}`}
                rows={rows}
                id={(q) => q.id}
                name={(q) => plain(q.stem).slice(0, 80)}
                onOpen={show}
                empty={<Nothing title={query || domain || chapter || topic || node ? 'Tidak ada soal yang cocok' : used === 'inactive' ? 'Semua soal sedang dipakai' : 'Belum ada soal'} />}
                stem={(q) => <QuestionRenderer content={q.stem} />}
                answers={(q) => ({ right: q.correctAnswer, all: LETTERS.filter((k) => q.options[k]?.trim()).map((k) => [k, <QuestionRenderer key={k} content={q.options[k]} />]) })}
                tags={(q) => (
                  <>
                    <Tag tone={DOMAIN_TONE[q.cognitiveDomain]}>
                      {DOMAIN_NAME[q.cognitiveDomain]} {q.cognitiveLevel}
                    </Tag>
                    <Tag>{topicName(q.topic)}</Tag>
                    {!!q.media?.length && <Tag>{attachments(q.media)}</Tag>}
                  </>
                )}
                side={(q) => (
                  <>
                    <div>
                      <dt>Tahap {q.stage}</dt>
                      <dd>
                        <MiniPath on={nodesOf(q)} />
                      </dd>
                    </div>
                    <div>
                      <dt>Jalur</dt>
                      <dd>{placeWords(q)}</dd>
                    </div>
                  </>
                )}
              />
            </div>
          </section>
        </>
      )}
    </Page>
  );
};
