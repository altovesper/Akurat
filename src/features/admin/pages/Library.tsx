'use client';

import { FC, ReactNode, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { LibraryMaterial, LibraryQuestion } from '@/server/library';
import type { ContentTaxonomy } from '@/types/taxonomy';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { RoomProvider, useView } from '@/features/classroom/data';
import { InFrame } from '@/features/classroom/shell/Page';
import { MaterialEditor } from '@/features/classroom/teacher/MaterialForm';
import { MaterialPeek } from '@/features/classroom/teacher/Materials';
import { KINDS, LEVEL7, QuestionSheet, USED } from '@/features/classroom/teacher/QuestionForm';
import { AddButton, SearchBox } from '@/features/classroom/ui/kit';
import { QuestionView } from '@/features/classroom/ui/question';
import { Line } from '@/features/classroom/ui/rich';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { Icon } from '@/features/classroom/ui/icons';
import { useAsk } from '../Confirm';
import { ago, count, decimal, millis } from '../format';
import { plain } from '../ItemQuality';
import { QuestionRows, TopicList } from '../QuestionRows';
import { TopicField } from '../TopicField';
import { Bar, Choice, Field, FormSheet, has, IconButton, Loading, Nothing, Page, Share, State, Table, Tag, TextButton, Tiles, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';

const URL = '/api/admin/library';
/** The writing tools of the teachers need the classroom around them. */
const Room: FC<{ children: ReactNode }> = ({ children }) => <RoomProvider>{children}</RoomProvider>;

/* ---------- questions ---------- */

const rate = (q: LibraryQuestion) => (q.answered >= 5 ? (q.right / q.answered) * 100 : null);

const Info: FC<{ q: LibraryQuestion; onDone: () => void }> = ({ q, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [seconds, setSeconds] = useState(q.seconds ? String(q.seconds) : '');
  const [cognitive, setCognitive] = useState(q.cognitive);
  const [taxonomy, setTaxonomy] = useState<ContentTaxonomy>((q.taxonomy as ContentTaxonomy) ?? {});
  return (
    <FormSheet
      title="Keterangan soal"
      save="Simpan keterangan"
      onSave={async () => {
        await call(URL, { method: 'POST', body: { action: 'questionInfo', id: q.id, seconds: Number(seconds) || null, cognitive, taxonomy } });
        toast('Keterangan disimpan');
        onDone();
      }}
    >
      <Field half label="Waktu wajar, detik" hint="Dipakai untuk mengenali jawaban yang terlalu cepat.">
        {(id) => <input id={id} type="number" min={10} max={1800} value={seconds} onChange={(e) => setSeconds(e.target.value)} />}
      </Field>
      <Field half label="Tingkat berpikir">
        {(id) => (
          <select id={id} value={cognitive} onChange={(e) => setCognitive(e.target.value)}>
            <option value="">Tidak ditentukan</option>
            {['Mengingat', 'Memahami', 'Menerapkan', 'Menganalisis', 'Menilai', 'Mencipta'].map((name, i) => (
              <option key={name} value={`C${i + 1}`}>
                C{i + 1}, {name.toLowerCase()}
              </option>
            ))}
          </select>
        )}
      </Field>
      <TopicField value={taxonomy} onChange={setTaxonomy} />
    </FormSheet>
  );
};

const QuestionDetail: FC<{ q: LibraryQuestion; onDone: () => void }> = ({ q, onDone }) => {
  const { data, error } = useView(q.archived ? null : 'bank', {}, 0);
  const { open, close } = useSheet();
  const { call, act } = useAdmin();
  const ask = useAsk();
  const full = data?.questions.find((x) => x.id === q.id);
  const p = rate(q);
  const change = async (body: object, done: string) => {
    if (await act(() => call(URL, { method: 'POST', body: { id: q.id, ...body } }), done)) {
      close();
      onDone();
    }
  };
  const edit = () =>
    full &&
    open(
      <Room>
        <QuestionSheet question={full} onDone={onDone} />
      </Room>,
      'lbr'
    );
  return (
    <SheetFrame
      title={q.review === 'pending' ? 'Usulan soal' : 'Soal'}
      footer={
        q.review === 'pending' ? (
          <div className="br2">
            <button type="button" className="btn" onClick={() => void change({ action: 'review', verdict: 'approved' }, 'Soal masuk bank bersama')}>
              Setujui untuk semua guru
            </button>
            <button
              type="button"
              className="btn l"
              onClick={async () => {
                const note = await ask({
                  title: 'Tolak usulan ini?',
                  body: `${q.reviewer ?? 'Gurunya'} tetap bisa memakai soalnya sendiri, dan akan membaca alasanmu.`,
                  yes: 'Tolak usulan',
                  reason: { label: 'Alasan', least: 5, placeholder: 'Misalnya: kunci jawabannya belum tepat' },
                });
                if (note !== false) await change({ action: 'review', verdict: 'rejected', note }, 'Usulan ditolak');
              }}
            >
              Tolak
            </button>
            <TextButton onClick={edit} disabled={!full}>
              Ubah dulu
            </TextButton>
          </div>
        ) : (
          <div className="br2">
            {q.archived ? (
              <button type="button" className="btn" onClick={() => void change({ action: 'questionStatus', active: true }, 'Soal dipakai lagi')}>
                Pakai lagi
              </button>
            ) : (
              <>
                <button type="button" className="btn" disabled={!full} onClick={edit}>
                  Ubah soal
                </button>
                <TextButton onClick={() => open(<Info q={q} onDone={onDone} />, 'sdg')}>Keterangan</TextButton>
                <TextButton
                  danger
                  onClick={async () => {
                    if (
                      await ask({
                        title: 'Berhenti memakai soal ini?',
                        body: 'Soalnya hilang dari latihan dan dari pilihan guru. Ujian yang sudah memakainya tetap berjalan, dan soal ini bisa dipakai lagi kapan saja.',
                        yes: 'Berhenti memakai',
                        danger: true,
                      })
                    )
                      await change({ action: 'questionStatus', active: false }, 'Soal tidak dipakai lagi');
                  }}
                >
                  Berhenti memakai
                </TextButton>
              </>
            )}
          </div>
        )
      }
    >
      {full ? (
        <div className="a-question">
          <QuestionView heading="h2" question={full} answer={full.answer} check={{ ok: true, answer: full.answer }} />
          {full.explanation && (
            <p className="p">
              <b>Pembahasan.</b> <Line>{full.explanation}</Line>
            </p>
          )}
        </div>
      ) : (
        <div className="a-question">
          <h3 className="tny">
            <Line>{q.stem}</Line>
          </h3>
          {error && <p className="p">Pilihan jawabannya belum bisa dimuat.</p>}
        </div>
      )}
      <dl className="a-facts">
        <dt>Kompetensi</dt>
        <dd>
          {q.topic}, {q.subject}
        </dd>
        <dt>Tingkat</dt>
        <dd>{LEVEL7[q.level - 1]}</dd>
        <dt>Jenis</dt>
        <dd>
          {KINDS[q.kind]}, untuk {USED[q.usedFor][0].toLowerCase()}
        </dd>
        <dt>Dibuat</dt>
        <dd>{[q.author ?? 'AKURAT', q.school].filter(Boolean).join(', ')}</dd>
        <dt>Dipakai di</dt>
        <dd>{q.exams ? `${count(q.exams)} ujian` : 'Belum pernah'}</dd>
        <dt>Dijawab benar</dt>
        <dd>{p === null ? 'Jawabannya belum cukup untuk dihitung' : `${decimal(p, 0)}% dari ${count(q.answered)} jawaban`}</dd>
        {q.seconds && (
          <>
            <dt>Waktu wajar</dt>
            <dd>{q.seconds} detik</dd>
          </>
        )}
        {q.cognitive && (
          <>
            <dt>Tingkat berpikir</dt>
            <dd>{q.cognitive}</dd>
          </>
        )}
      </dl>
    </SheetFrame>
  );
};

type Look = 'used' | 'review' | 'school' | 'off';
export const Questions: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ questions: LibraryQuestion[] }>(URL, { refreshInterval: 60_000 });
  const { open } = useSheet();
  const { call, act } = useAdmin();
  const params = useSearchParams();
  const [query, setQuery] = useState('');
  const [look, setLook] = useState<Look>(params.get('lihat') === 'usulan' ? 'review' : 'used');
  const [level, setLevel] = useState<'all' | 'easy' | 'middle' | 'hard'>('all');
  const [topic, setTopic] = useState('');
  const questions = useMemo(() => data?.questions ?? [], [data]);
  const refresh = () => void mutate();
  const show = (q: LibraryQuestion) => open(<QuestionDetail q={q} onDone={refresh} />, 'lbr2');
  const wanted = params.get('buka');
  useEffect(() => {
    const found = wanted && questions.find((q) => q.id === wanted);
    if (found) show(found);
    // Opens once for the address that asked for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, !questions.length]);
  const is = (q: LibraryQuestion, k: Look) => (k === 'off' ? q.archived : !q.archived && (k === 'review' ? q.review === 'pending' : k === 'school' ? q.scope === 'school' : q.scope === 'global'));
  const band = (q: LibraryQuestion) => (q.level <= 2 ? 'easy' : q.level <= 5 ? 'middle' : 'hard');
  const n = (k: Look) => questions.filter((q) => is(q, k)).length;
  const here = useMemo(() => questions.filter((q) => is(q, look) && (level === 'all' || band(q) === level) && has(query, q.stem, q.topic, q.author)), [questions, look, level, query]);
  const rows = useMemo(() => here.filter((q) => !topic || q.topic === topic), [here, topic]);
  return (
    <Page
      title="Bank soal"
      about="Soal latihan dan ujian sekolah. Soal bersama bisa dipakai semua guru, soal guru hanya di sekolahnya."
      actions={
        <AddButton
          onClick={() =>
            open(
              <Room>
                <QuestionSheet onDone={refresh} />
              </Room>,
              'lbr'
            )
          }
        >
          Buat soal
        </AddButton>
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
          <Tiles
            label="Asal soal"
            value={look}
            onChange={(v) => (setLook(v), setTopic(''))}
            options={[
              { key: 'used', name: 'Soal bersama', n: n('used'), icon: 'world', note: 'Bisa dipakai semua guru', tone: 'people' },
              { key: 'school', name: 'Milik guru', n: n('school'), icon: 'school', note: 'Hanya untuk sekolahnya', tone: 'award' },
              { key: 'review', name: 'Usulan guru', n: n('review'), icon: 'upload', note: n('review') ? 'Menunggu keputusanmu' : 'Tidak ada yang menunggu', tone: 'pay' },
              { key: 'off', name: 'Tidak dipakai', n: n('off'), icon: 'archive', note: 'Disimpan, tidak tampil', tone: 'else' },
            ]}
          />
          <div className="a-panel q-room">
            <Bar>
              <SearchBox value={query} onChange={setQuery} label="Cari isi soal atau pembuatnya" />
              <Choice
                label="Tingkat"
                value={level}
                onChange={(v) => setLevel(v)}
                options={[
                  ['all', 'Semua tingkat'],
                  ['easy', 'Mudah'],
                  ['middle', 'Sedang'],
                  ['hard', 'Sulit'],
                ]}
              />
            </Bar>
            <div>
              <TopicList rows={here} topic={(q) => q.topic} value={topic} onChange={setTopic} />
              <QuestionRows
                key={look + level + topic + query}
                rows={rows}
                id={(q) => q.id}
                name={(q) => plain(q.stem).slice(0, 80)}
                onOpen={show}
                empty={
                  <Nothing title={query || topic || level !== 'all' ? 'Tidak ada soal yang cocok' : look === 'review' ? 'Tidak ada usulan yang menunggu' : look === 'school' ? 'Belum ada soal milik guru' : 'Belum ada soal di sini'}>
                    {!query &&
                      (look === 'review'
                        ? 'Guru bisa mengusulkan soal buatannya supaya dipakai semua guru. Usulannya muncul di sini untuk kamu setujui atau tolak.'
                        : look === 'school'
                          ? 'Soal yang ditulis guru di kelasnya muncul di sini, lengkap dengan nama dan sekolahnya.'
                          : '')}
                  </Nothing>
                }
                stem={(q) => <Line>{q.stem}</Line>}
                tags={(q) => (
                  <>
                    <Tag tone={band(q) === 'easy' ? 'green' : band(q) === 'middle' ? 'sun' : 'red'}>{LEVEL7[q.level - 1]}</Tag>
                    <Tag tone="blue">{q.topic}</Tag>
                    <span>
                      {look === 'used' || look === 'off' ? USED[q.usedFor][0] : [q.author ?? 'AKURAT', q.school].filter(Boolean).join(', ')}, diubah {ago(q.updatedAt)}
                    </span>
                  </>
                )}
                side={(q) => (
                  <>
                    <div>
                      <dt>Dijawab benar</dt>
                      <dd>
                        <Share value={rate(q)} none="Belum cukup data" />
                      </dd>
                    </div>
                    <div>
                      <dt>Dipakai di</dt>
                      <dd>{q.exams ? `${count(q.exams)} ujian` : 'Belum pernah'}</dd>
                    </div>
                  </>
                )}
                actions={(q) =>
                  q.review === 'pending' ? (
                    <>
                      <button type="button" className="btn kc1" onClick={() => void act(() => call(URL, { method: 'POST', body: { id: q.id, action: 'review', verdict: 'approved' } }), 'Soal masuk bank bersama').then((ok) => ok && refresh())}>
                        Setujui
                      </button>
                      <TextButton onClick={() => show(q)}>Baca dan putuskan</TextButton>
                    </>
                  ) : null
                }
              />
            </div>
          </div>
          <p className="p">
            Mutu setiap soal, termasuk daya beda dan pengecohnya, ada di <Link href="/admin/analytics">Statistik</Link>.
          </p>
        </>
      )}
    </Page>
  );
};

/* ---------- reading materials ---------- */

const MaterialInfo: FC<{ m: LibraryMaterial; onDone: () => void }> = ({ m, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [form, setForm] = useState({ title: m.title, summary: m.summary, minutes: String(m.minutes), position: String(m.position), objectives: m.objectives.join('\n') });
  const [taxonomy, setTaxonomy] = useState<ContentTaxonomy>((m.taxonomy as ContentTaxonomy) ?? {});
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <FormSheet
      title="Keterangan materi"
      save="Simpan keterangan"
      disabled={!form.title.trim()}
      onSave={async () => {
        await call(URL, { method: 'POST', body: { action: 'materialInfo', id: m.id, ...form, objectives: form.objectives.split('\n'), taxonomy } });
        toast('Keterangan disimpan');
        onDone();
      }}
    >
      <Field label="Judul">{(id) => <input id={id} type="text" maxLength={160} value={form.title} onChange={set('title')} />}</Field>
      <Field label="Ringkasan">{(id) => <textarea id={id} rows={2} maxLength={600} value={form.summary} onChange={set('summary')} />}</Field>
      <Field label="Tujuan belajar" hint="Satu baris satu tujuan.">
        {(id) => <textarea id={id} rows={4} value={form.objectives} onChange={set('objectives')} />}
      </Field>
      <Field half label="Lama membaca, menit">
        {(id) => <input id={id} type="number" min={1} max={600} value={form.minutes} onChange={set('minutes')} />}
      </Field>
      <Field half label="Urutan tampil" hint="Angka kecil tampil lebih dulu.">
        {(id) => <input id={id} type="number" min={0} value={form.position} onChange={set('position')} />}
      </Field>
      <TopicField value={taxonomy} onChange={setTaxonomy} />
    </FormSheet>
  );
};

export const Materials: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ materials: LibraryMaterial[] }>(`${URL}?kind=materials`, { refreshInterval: 60_000 });
  const { open } = useSheet();
  const { call, act } = useAdmin();
  const ask = useAsk();
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'all' | 'published' | 'draft'>('all');
  const materials = useMemo(() => data?.materials ?? [], [data]);
  const rows = useMemo(() => materials.filter((m) => (state === 'all' || m.status === state) && has(query, m.title, m.topic, m.author)), [materials, state, query]);
  const refresh = () => void mutate();
  const change = async (body: object, done: string) => {
    if (await act(() => call(URL, { method: 'POST', body }), done)) refresh();
  };
  const write = (
    <Link className="btn sbl" href="/admin/content/tulis">
      <Icon name="add" />
      <span>Tulis materi</span>
    </Link>
  );
  const drafts = materials.filter((m) => m.status === 'draft').length;
  return (
    <Page
      title="Materi"
      about="Bacaan yang bisa dibagikan guru ke kelasnya. Siswa melihatnya setelah terbit."
      actions={write}
      facts={
        data && [
          { label: 'Terbit', value: count(materials.length - drafts), note: drafts ? `${count(drafts)} masih draf` : 'tidak ada draf' },
          { label: 'Bagian bacaan', value: count(materials.reduce((s, m) => s + m.sections, 0)) },
          { label: 'Dipakai kelas', value: count(materials.reduce((s, m) => s + m.classes, 0)), note: 'kali dibagikan guru' },
          { label: 'Dibaca', value: count(materials.reduce((s, m) => s + m.readers, 0)), note: 'kali oleh siswa' },
        ]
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
          <Bar>
            <SearchBox value={query} onChange={setQuery} label="Cari judul, kompetensi, atau penulis" />
            <Choice
              label="Status"
              value={state}
              onChange={(v) => setState(v)}
              options={[
                ['all', 'Semua', materials.length],
                ['published', 'Terbit', materials.length - drafts],
                ['draft', 'Draf', drafts],
              ]}
            />
          </Bar>
          <Table
            key={state}
            label="Daftar materi"
            rows={rows}
            id={(m) => m.id}
            first={{ key: 'urut' }}
            onOpen={(m) =>
              open(
                <Room>
                  <MaterialPeek id={m.id} />
                </Room>,
                'lbr'
              )
            }
            empty={<Nothing title={query ? 'Tidak ada materi yang cocok' : 'Belum ada materi di sini'} action={query ? undefined : write} />}
            columns={[
              { key: 'judul', label: 'Materi', wide: true, sort: (m) => m.title, cell: (m) => <Two sub={`${m.topic}, ${m.author}`}>{m.title}</Two> },
              { key: 'status', label: 'Status', sort: (m) => m.status, cell: (m) => <State tone={m.status === 'draft' ? 'wait' : 'ok'}>{m.status === 'draft' ? 'Draf' : 'Terbit'}</State> },
              { key: 'bagian', label: 'Bagian', align: 'right', extra: true, sort: (m) => m.sections, cell: (m) => count(m.sections) },
              { key: 'kelas', label: 'Kelas', align: 'right', sort: (m) => m.classes, cell: (m) => count(m.classes) },
              { key: 'pembaca', label: 'Pembaca', align: 'right', sort: (m) => m.readers, cell: (m) => count(m.readers) },
              { key: 'urut', label: 'Urutan', align: 'right', extra: true, sort: (m) => m.position, cell: (m) => count(m.position) },
              { key: 'ubah', label: 'Diubah', align: 'right', extra: true, sort: (m) => millis(m.updatedAt), cell: (m) => ago(m.updatedAt) },
            ]}
            actions={(m) => (
              <>
                <IconButton icon="edit" label={`Keterangan ${m.title}`} onClick={() => open(<MaterialInfo m={m} onDone={refresh} />, 'sdg')} />
                <IconButton
                  icon={m.status === 'draft' ? 'eye' : 'eyeOff'}
                  label={m.status === 'draft' ? `Terbitkan ${m.title}` : `Jadikan ${m.title} draf`}
                  onClick={() => void change({ action: 'materialStatus', id: m.id, status: m.status === 'draft' ? 'published' : 'draft' }, m.status === 'draft' ? 'Materi terbit' : 'Materi jadi draf')}
                />
                <IconButton
                  icon="trash"
                  danger
                  label={`Hapus ${m.title}`}
                  onClick={async () => {
                    if (await ask({ title: `Hapus ${m.title}?`, body: `${m.classes ? `Materinya hilang dari ${m.classes} kelas. ` : ''}Catatan siapa yang sudah membaca tetap tersimpan.`, yes: 'Hapus materi', danger: true }))
                      await change({ action: 'materialRemove', id: m.id }, 'Materi dihapus');
                  }}
                />
              </>
            )}
          />
        </>
      )}
    </Page>
  );
};

export const WriteMaterial: FC<{ id?: string; copy?: string }> = (props) => (
  <InFrame.Provider value>
    <Room>
      <MaterialEditor {...props} />
    </Room>
  </InFrame.Provider>
);
