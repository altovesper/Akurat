'use client';

import { FC, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { DOMAIN_NAME, DOMAINS, NEEDED, nodeName, NODES, nodesOf, PATH, type Domain, type PathNode } from '@/lib/exam-path';
import type { ContentTaxonomy } from '@/types/taxonomy';
import QuestionRenderer from '@/components/shared/QuestionRenderer';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { AddButton, SearchBox } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { Writer, type Field as TextArea } from '@/features/classroom/ui/Writer';
import { useAsk } from '../Confirm';
import { PathMap } from '../ExamPath';
import { count } from '../format';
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
  stem: string;
  options: Record<string, string>;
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

const Paper: FC<{ stem: string; options: Record<string, string>; right: string }> = ({ stem, options, right }) => (
  <div className="x-paper">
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

const BLANK = {
  module: 'stoikiometri',
  topic: '',
  stage: 1 as 1 | 2 | 3,
  node: 'stage1_medium' as PathNode,
  cognitiveDomain: 'knowing' as Domain,
  cognitiveLevel: 'L1',
  stem: '',
  options: { A: '', B: '', C: '', D: '', E: '' } as Record<Letter, string>,
  correctAnswer: 'A',
  subElement: '',
  competency: '',
  taxonomy: {} as ContentTaxonomy,
};
const QuestionForm: FC<{ q?: ExamQuestion; at?: PathNode; all: ExamQuestion[]; onDone: () => void }> = ({ q, at, all, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [f, setF] = useState(() =>
    q
      ? {
          ...BLANK,
          ...q,
          node: nodesOf(q)[0] ?? NODES.find((n) => PATH[n].stage === q.stage)!,
          options: { ...BLANK.options, ...q.options },
          subElement: q.subElement ?? '',
          competency: q.competency ?? '',
          taxonomy: q.taxonomy ?? {},
          topic: q.topic ?? '',
        }
      : { ...BLANK, node: at ?? BLANK.node, stage: PATH[at ?? BLANK.node].stage }
  );
  // An older label stays as it is until the level is changed by hand.
  const [moved, setMoved] = useState(!q);
  const put = (part: Partial<typeof f>) => setF((old) => ({ ...old, ...part }));
  const last = useRef<TextArea | null>(null);
  const touch = (e: { currentTarget: TextArea }) => (last.current = e.currentTarget);
  const names = (key: 'module' | 'topic', more: string[] = []) => Array.from(new Set([...more, ...all.map((x) => x[key])].filter(Boolean)));
  const missing = f.stem.trim().length < 10 ? 'Pertanyaan minimal 10 huruf.' : LETTERS.some((k) => !f.options[k].trim()) ? 'Lengkapi kelima pilihannya.' : '';
  return (
    <FormSheet
      title={q ? 'Ubah soal Exam' : 'Soal Exam baru'}
      save={q ? 'Simpan perubahan' : 'Simpan soal'}
      onSave={async () => {
        if (missing) throw new Problem(missing, 400);
        const { node, id: _id, status: _status, ...rest } = f as typeof f & { id?: string; status?: string };
        const body = { ...rest, stage: PATH[node].stage, ...(moved ? { difficulty: PATH[node].difficulty, categoryLabel: PATH[node].labels[0], tierPath: undefined } : {}) };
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
          <Field label="Pertanyaan">{(id) => <textarea id={id} rows={4} value={f.stem} onFocus={touch} onChange={(e) => put({ stem: e.target.value })} />}</Field>
          <fieldset className="x-opts">
            <legend>Pilihan jawaban, tekan hurufnya untuk menandai yang benar</legend>
            {LETTERS.map((k) => (
              <div key={k} className={f.correctAnswer === k ? 'on' : ''}>
                <button type="button" aria-pressed={f.correctAnswer === k} aria-label={`Jawaban ${k} benar`} onClick={() => put({ correctAnswer: k })}>
                  {k}
                </button>
                <input type="text" aria-label={`Pilihan ${k}`} value={f.options[k]} onFocus={touch} onChange={(e) => put({ options: { ...f.options, [k]: e.target.value } })} />
              </div>
            ))}
          </fieldset>
          <Writer tools={['formula']} media={[]} onMedia={() => undefined} field={() => last.current} />
          <Field half label="Bab">
            {(id) => (
              <>
                <input id={id} type="text" list={`${id}l`} value={f.module} onChange={(e) => put({ module: e.target.value })} />
                <datalist id={`${id}l`}>
                  {names('module', ['stoikiometri', 'termokimia', 'larutan', 'kesetimbangan', 'asam_basa', 'redoks', 'elektrokimia', 'kimia_organik']).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field half label="Topik">
            {(id) => (
              <>
                <input id={id} type="text" list={`${id}l`} placeholder="Misalnya konsep mol" value={f.topic} onChange={(e) => put({ topic: e.target.value })} />
                <datalist id={`${id}l`}>
                  {names('topic').map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </>
            )}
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
          <Paper stem={f.stem} options={f.options} right={f.correctAnswer} />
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
      <Paper stem={q.stem} options={q.options} right={q.correctAnswer} />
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
  const { data, error, mutate } = useAuthSWR<{ questions: ExamQuestion[] }>(`${EXAM_BANK}?limit=500`, { refreshInterval: 0 });
  const params = useSearchParams();
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const [node, setNode] = useState<PathNode | null>(null);
  const [domain, setDomain] = useState<Domain | ''>('');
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
    () => all.filter((q) => (q.status === 'active') === (used === 'active') && (!node || nodesOf(q).includes(node)) && (!domain || q.cognitiveDomain === domain) && has(query, q.stem, q.topic, q.module, q.competency)),
    [all, used, node, domain, query]
  );
  const rows = topic ? here.filter((q) => q.topic === topic) : here;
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
      actions={<AddButton onClick={() => open(<QuestionForm at={node ?? undefined} all={all} onDone={refresh} />, 'lbr')}>Tambah soal</AddButton>}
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
              <TopicList rows={here} topic={(q) => q.topic} value={topic} onChange={setTopic} name={topicName} />
              <QuestionRows
                key={`${node}${domain}${topic}${used}${query}`}
                rows={rows}
                id={(q) => q.id}
                name={(q) => plain(q.stem).slice(0, 80)}
                onOpen={show}
                empty={<Nothing title={query || domain || topic || node ? 'Tidak ada soal yang cocok' : used === 'inactive' ? 'Semua soal sedang dipakai' : 'Belum ada soal'} />}
                stem={(q) => <QuestionRenderer content={q.stem} />}
                answers={(q) => ({ right: q.correctAnswer, all: LETTERS.filter((k) => q.options[k]?.trim()).map((k) => [k, <QuestionRenderer key={k} content={q.options[k]} />]) })}
                tags={(q) => (
                  <>
                    <Tag tone={DOMAIN_TONE[q.cognitiveDomain]}>
                      {DOMAIN_NAME[q.cognitiveDomain]} {q.cognitiveLevel}
                    </Tag>
                    <Tag>{topicName(q.topic)}</Tag>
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
