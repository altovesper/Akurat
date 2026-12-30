'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { activeClasses, byId } from '../lookup';
import { Page } from '../shell/Page';
import { clock, dayKey, inputClock, moment, today, whenInside } from '../time';
import type { BankQuestion, Exam, ExamSetupQuestion } from '../types';
import { useSheet } from '../ui/Sheet';
import { Back, Empty, classColor, usePages } from '../ui/kit';
import { Icon, type IconName } from '../ui/icons';
import { Line } from '../ui/rich';
import { groupBy } from '../student/Materials';
import { from, Levels, missingLevels, SOURCES, type Source } from './Bank';
import { ClassSheet, className, DayTime } from './forms';
import { KINDS, LEVEL7, QuestionSheet } from './QuestionForm';

interface Draft {
  title: string;
  classId: string;
  mode: 'fixed' | 'adaptive';
  opens: [string, string];
  closes: [string, string];
  minutes: string;
  attempts: number;
  shuffle: boolean;
  fullscreen: boolean;
  blockCopy: boolean;
  tools: boolean;
  maxLeaves: number;
  topics: string[];
  /** Ids from the bank, in order. Older exams can also hold questions that are in no bank. */
  picked: Array<string | ExamSetupQuestion>;
}
const plus = (clockText: string, minutes: number) => {
  const [h, m] = clockText.split(':').map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
function start(e: Exam | undefined, setup: ExamSetupQuestion[], bank: Map<string, BankQuestion>, classId: string, day: string): Draft {
  if (!e)
    return { title: '', classId, mode: 'fixed', opens: [day, '08:00'], closes: [day, '09:00'], minutes: '30', attempts: 1, shuffle: true, fullscreen: true, blockCopy: true, tools: true, maxLeaves: 3, topics: [], picked: [] };
  const part = (at: string | null): [string, string] => (at ? [dayKey(at), inputClock(at)] : ['', '']);
  return {
    title: e.title, classId: e.classId, mode: e.mode, opens: part(e.opensAt), closes: part(e.closesAt), minutes: String(e.minutes), attempts: e.maxAttempts, shuffle: e.shuffle, fullscreen: !!e.guards.fullscreen, blockCopy: !!e.guards.blockCopy, tools: !!e.guards.tools,
    maxLeaves: e.guards.maxLeaves ?? 0, topics: Array.from(new Set(setup.flatMap((q) => (q.topicId ? [q.topicId] : [])))), picked: setup.map((q) => (q.questionId && bank.has(q.questionId) ? q.questionId : q)),
  };
}

export const ExamEditor: FC<{ id?: string; klass?: string; day?: string }> = ({ id, klass, day }) => {
  const room = useRoom();
  const { open } = useSheet();
  const bank = useView('bank', {}, 60_000);
  const setup = useView(id ? 'examSetup' : null, { id }, 0);
  const e = room.exams.find((x) => x.id === id);
  const classes = activeClasses(room);
  const frame = (children: ReactNode) => (
    <Page title="Ujian" scene="teacherExamForm">
      <Back href="/teacher/ujian">Ujian</Back>
      {children}
    </Page>
  );
  if (!classes.length)
    return frame(
      <Empty board={text('10')} color="merah" title="Buat kelasnya dulu, baru ujiannya." action={<button type="button" className="btn" onClick={() => open(<ClassSheet />)}>Buat kelas</button>}>
        Ujian selalu dibagikan ke satu kelas, supaya nilainya masuk ke tempat yang benar.
      </Empty>,
    );
  if (id && !e)
    return frame(
      <Empty board={text('?')} color="merah" title="Ujian ini tidak ada." action={<Link className="btn" href="/teacher/ujian">Lihat semua ujian</Link>}>
        Mungkin sudah dihapus, atau milik guru lain.
      </Empty>,
    );
  if (!bank.data || (id && !setup.data))
    return frame(
      <p className="p" role="status">
        {bank.error || setup.error ? 'Soalnya belum bisa dibuka. Cek internetmu, halaman ini mencoba lagi sendiri.' : 'Mengambil bank soal.'}
      </p>,
    );
  return <Form key={id ?? 'new'} exam={e} questions={bank.data.questions} first={start(e, setup.data?.questions ?? [], byId(bank.data.questions), classes.find((k) => k.id === klass)?.id ?? classes[0].id, day && day >= today() ? day : today())} />;
};

const Form: FC<{ exam?: Exam; first: Draft; questions: BankQuestion[] }> = ({ exam: e, first, questions }) => {
  const room = useRoom();
  const router = useRouter();
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const [d, setD] = useState(first);
  const set = (part: Partial<Draft>) => setD((old) => ({ ...old, ...part }));
  const dirty = useRef(false);
  useEffect(() => {
    if (d !== first) dirty.current = true;
    const warn = (event: BeforeUnloadEvent) => dirty.current && event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [d, first]);
  const bank = byId(questions);
  const usable = questions.filter((q) => q.usedFor !== 'practice');
  const k = room.classes.find((x) => x.id === d.classId);
  const frozen = !!e && e.finished + e.working > 0;
  const count = d.mode === 'adaptive' ? d.topics.length * 3 : d.picked.length;
  const live = e?.status === 'active';
  const save = async (openIt: boolean) => {
    const problem: [string, string] | false = !d.title.trim()
      ? ['Judulnya masih kosong.', 'e-title']
      : !count
        ? [d.mode === 'adaptive' ? 'Pilih paling sedikit satu kompetensi.' : 'Pilih paling sedikit satu soal.', 'e-source']
        : d.opens[0] && d.closes[0] && `${d.closes[0]}${d.closes[1]}` <= `${d.opens[0]}${d.opens[1]}`
          ? ['Waktu tutup harus setelah jam buka.', 'e-title']
          : openIt && !live && d.closes[0] && moment(d.closes[0], d.closes[1]) < new Date().toISOString() && ['Waktu tutupnya sudah lewat. Pilih waktu lain.', 'e-title'];
    if (problem) {
      toast(problem[0]);
      return document.getElementById(problem[1])?.focus();
    }
    const done = await act('exam.saveSetup', {
      id: e?.id, classId: d.classId, title: d.title, mode: d.mode, opensAt: d.opens[0] ? moment(d.opens[0], d.opens[1] || '00:00') : null, closesAt: d.closes[0] ? moment(d.closes[0], d.closes[1] || '23:59') : null, minutes: Number(d.minutes) || 30, maxAttempts: d.attempts, shuffle: d.shuffle,
      guards: { fullscreen: d.fullscreen, blockCopy: d.blockCopy, tools: d.tools, maxLeaves: d.maxLeaves }, topicIds: d.topics, open: openIt,
      questions: d.picked.map((q) => (typeof q === 'string' ? { questionId: q } : { topicId: q.topicId, kind: q.kind, intro: q.intro, stem: q.stem, options: q.options, media: q.media, answer: q.answer, explanation: q.explanation, explanationMedia: q.explanationMedia })),
    });
    if (!done) return;
    dirty.current = false;
    router.push('/teacher/ujian');
    toast(live ? 'Perubahan disimpan.' : openIt ? (d.opens[0] && moment(d.opens[0], d.opens[1]) > new Date().toISOString() ? 'Ujian dijadwalkan. Siswa mendapat kabar.' : 'Ujian dibuka. Bagikan kodenya.') : 'Ujian tersimpan sebagai draf.');
  };
  const guard = (key: 'fullscreen' | 'blockCopy' | 'tools' | 'shuffle', icon: IconName, name: string, about: string) => (
    <label className="skl2">
      <Icon name={icon} />
      <span>
        <b>{name}</b>
        <small>{about}</small>
      </span>
      <input type="checkbox" role="switch" checked={d[key]} onChange={(event) => set({ [key]: event.target.checked })} />
    </label>
  );
  return (
    <Page title={e ? 'Ubah ujian' : 'Buat ujian'} scene="teacherExamForm">
      <div className="gr">
        <form
          className="frm"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void save(true);
          }}>
          <div>
            <Back href="/teacher/ujian">Ujian</Back>
            <h1>{e ? 'Ubah ujian' : 'Buat ujian'}</h1>
          </div>
          <div>
            <label htmlFor="e-title">Judul</label>
            <input id="e-title" type="text" maxLength={160} value={d.title} onChange={(event) => set({ title: event.target.value })} placeholder="Misalnya Ulangan pengenceran" />
          </div>
          <div className="dr tg3">
            <div>
              <label htmlFor="e-class">Kelas</label>
              <select id="e-class" value={d.classId} disabled={frozen} onChange={(event) => set({ classId: event.target.value })}>
                {room.classes
                  .filter((x) => !x.archived || x.id === d.classId)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {className(x)}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="e-minutes">Lama (menit)</label>
              <input id="e-minutes" type="number" inputMode="numeric" min={1} max={600} value={d.minutes} onChange={(event) => set({ minutes: event.target.value })} />
            </div>
            <div>
              <label htmlFor="e-attempts">Kesempatan</label>
              <select id="e-attempts" value={d.attempts} onChange={(event) => set({ attempts: Number(event.target.value) })}>
                {[1, 2, 3, 5, 0, ...([0, 1, 2, 3, 5].includes(d.attempts) ? [] : [d.attempts])].map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} kali` : 'Tanpa batas'}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DayTime dayLabel="Dibuka hari" timeLabel="Jam buka" day={d.opens[0]} time={d.opens[1]} optional onChange={(x, t) => set({ opens: [x, t], ...(d.closes[0] === d.opens[0] ? { closes: [x, d.closes[1] <= t ? plus(t || '08:00', Number(d.minutes) + 30 || 60) : d.closes[1]] } : {}) })} />
          <div>
            <DayTime dayLabel="Ditutup hari" timeLabel="Jam tutup" day={d.closes[0]} time={d.closes[1]} optional onChange={(x, t) => set({ closes: [x, t || (x ? '23:59' : '')] })} />
            <small>Di jam tutup, semua jawaban terkirim sendiri. Kosongkan harinya kalau kamu ingin menutupnya sendiri.</small>
          </div>
          <section className="ktk" id="e-source" tabIndex={-1}>
            {frozen ? (
              <p>Sudah ada siswa yang mengerjakan, jadi soalnya tidak bisa diganti lagi. Waktu dan pengamannya masih bisa diubah.</p>
            ) : (
              <>
                <fieldset>
                  <legend>Soalnya</legend>
                  <div className="jns">
                    {([['fixed', 'Pilih sendiri', 'Semua siswa mengerjakan soal yang sama.'], ['adaptive', 'Menyesuaikan siswa', 'Soal berikutnya mengikuti jawaban sebelumnya, tiga per kompetensi.']] as const).map(([mode, name, about]) => (
                      <label key={mode}>
                        <input type="radio" name="mode" checked={d.mode === mode} onChange={() => set({ mode })} />
                        <span>
                          <b>{name}</b>
                          <small>{about}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {d.mode === 'adaptive' ? <TopicList questions={usable} value={d.topics} onChange={(topics) => set({ topics })} /> : <QuestionPicker questions={usable} bank={bank} value={d.picked} onChange={(picked) => set({ picked: typeof picked === 'function' ? picked(d.picked) : picked })} onAdd={(q) => setD((old) => ({ ...old, picked: [...old.picked, q] }))} />}
              </>
            )}
          </section>
          <section className="ktk">
            <fieldset>
              <legend>Pengaman</legend>
              <div className="png">
                {guard('fullscreen', 'screen', 'Wajib layar penuh', 'Tab dan aplikasi lain tertutup selama ujian.')}
                {guard('blockCopy', 'key', 'Matikan salin dan klik kanan', 'Termasuk cetak dan pintasan alat browser.')}
                {guard('tools', 'tool', 'Sediakan kalkulator', 'Dengan tabel massa atom di dalamnya.')}
                {guard('shuffle', 'redo', 'Acak urutan soal', 'Teman sebangku melihat urutan berbeda.')}
                <div className="skl2">
                  <Icon name="eye" />
                  <label htmlFor="e-leaves">
                    <b>Batas keluar layar</b>
                    <small>Lebih dari ini, ujiannya terkirim otomatis.</small>
                  </label>
                  <select id="e-leaves" value={d.maxLeaves} onChange={(event) => set({ maxLeaves: Number(event.target.value) })}>
                    {[1, 3, 5, 0, ...([0, 1, 3, 5].includes(d.maxLeaves) ? [] : [d.maxLeaves])].map((n) => (
                      <option key={n} value={n}>
                        {n ? `${n} kali` : 'Hanya dicatat'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </fieldset>
          </section>
          <div className="br2 akh">
            <button className="btn" disabled={busy}>
              {live ? 'Simpan perubahan' : 'Simpan dan jadwalkan'}
            </button>
            {!live && (
              <button type="button" className="btn l" disabled={busy} onClick={() => void save(false)}>
                Simpan draf
              </button>
            )}
          </div>
        </form>
        <aside className="tlk">
          <p className="p">Yang dilihat siswa sebelum mulai</p>
          <div className="tlkk">
            <section className="papan" style={tint(k ? classColor(k) : 'merah')}>
              <Board spec={text(count || k?.name || '?')} color={k ? classColor(k) : 'merah'} cell={[9, 7]} quick />
            </section>
            <div className="tlku">
              <h2>
                <Line>{d.title || 'Judul ujian'}</Line>
              </h2>
              <p className="p">
                {k && className(k)}
                {d.opens[0] && `, dibuka ${whenInside(moment(d.opens[0], d.opens[1] || '00:00'))}`}
              </p>
              <dl className="tga">
                <div>
                  <dd>{count}</dd>
                  <dt>soal</dt>
                </div>
                <div>
                  <dd>{Number(d.minutes) || 0}</dd>
                  <dt>menit</dt>
                </div>
                {d.closes[0] && (
                  <div>
                    <dd>{clock(moment(d.closes[0], d.closes[1] || '23:59'))}</dd>
                    <dt>ditutup</dt>
                  </div>
                )}
              </dl>
              <ul className="prl kcl3">
                {([d.fullscreen && ['screen', 'Ujian memenuhi layar'], d.maxLeaves > 0 && ['eye', `Keluar layar paling banyak ${d.maxLeaves} kali`], d.blockCopy && ['key', 'Klik kanan dan salin dimatikan'], ['tool', d.tools ? 'Kalkulator tersedia' : 'Tanpa kalkulator']] as Array<false | [IconName, string]>).map(
                  (x) =>
                    x && (
                      <li key={x[1]}>
                        <Icon name={x[0]} />
                        <div>{x[1]}</div>
                      </li>
                    ),
                )}
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </Page>
  );
};

const TopicList: FC<{ questions: BankQuestion[]; value: string[]; onChange: (ids: string[]) => void }> = ({ questions, value, onChange }) => {
  const { topics } = useRoom();
  const list = topics
    .map((t) => ({ t, own: questions.filter((q) => q.topicId === t.id) }))
    .filter(({ own }) => own.length)
    .map((x) => ({ ...x, missing: missingLevels(x.own).length }))
    .sort((a, b) => a.missing - b.missing);
  return (
    <fieldset className="mt">
      <legend>Kompetensi yang diuji</legend>
      <div className="ckl skr">
        {list.map(({ t, own, missing }) => (
          <label key={t.id} className={missing ? 'x' : ''}>
            <input type="checkbox" disabled={missing > 0} checked={value.includes(t.id) && !missing} onChange={(e) => onChange(e.target.checked ? [...value, t.id] : value.filter((x) => x !== t.id))} />
            <span>
              {t.name}
              <small>{missing ? `Butuh soal di ${missing} tingkat lagi` : `${own.length} soal, lengkap`}</small>
            </span>
            <Levels questions={own} />
          </label>
        ))}
        {!list.length && <p className="p">Belum ada soal untuk ujian di bank soal.</p>}
      </div>
    </fieldset>
  );
};

type Picked = Draft['picked'];
const QuestionPicker: FC<{ questions: BankQuestion[]; bank: Map<string, BankQuestion>; value: Picked; onChange: (picked: Picked | ((old: Picked) => Picked)) => void; onAdd: (id: string) => void }> = ({ questions, bank, value, onChange, onAdd }) => {
  const { topics } = useRoom();
  const { open } = useSheet();
  const [source, setSource] = useState<Source>('all');
  const [query, setQuery] = useState('');
  const own = new Map(groupBy(questions.filter(from(source)), (q) => q.topicId));
  const shelf = topics.filter((t) => own.has(t.id));
  const firstPicked = value.map((v) => (typeof v === 'string' ? bank.get(v)?.topicId : null)).find(Boolean);
  const [topic, setTopic] = useState(firstPicked ?? shelf[0]?.id ?? '');
  const now = shelf.find((t) => t.id === topic) ?? shelf[0];
  const q = query.trim().toLowerCase();
  const list = q ? questions.filter(from(source)).filter((x) => x.stem.toLowerCase().includes(q)) : now ? own.get(now.id)! : [];
  const [rows, pager] = usePages([...list].sort((a, b) => a.level - b.level), 8);
  const chosen = new Set(value.filter((v): v is string => typeof v === 'string'));
  const written = value.filter((v): v is ExamSetupQuestion => typeof v !== 'string');
  return (
    <fieldset className="mt">
      <legend>Pilih soal{value.length ? `, ${value.length} dipilih` : ''}</legend>
      <div className="srg skp" role="group" aria-label="Kumpulan soal">
        {SOURCES.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={source === key} onClick={() => setSource(key)}>
            {name}
          </button>
        ))}
      </div>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari di semua soal" aria-label="Cari soal" />
      {!q && (
        <div className="plk">
          {shelf.map((t) => {
            const n = own.get(t.id)!.filter((x) => chosen.has(x.id)).length;
            return (
              <button key={t.id} type="button" aria-pressed={t.id === now?.id} onClick={() => setTopic(t.id)}>
                {t.name}
                {n > 0 && <b> {n}</b>}
              </button>
            );
          })}
        </div>
      )}
      <div className="ckl">
        {rows.map((x) => (
          <label key={x.id}>
            <input type="checkbox" checked={chosen.has(x.id)} onChange={(e) => onChange(e.target.checked ? [...value, x.id] : value.filter((v) => v !== x.id))} />
            <span>
              <Line>{x.stem}</Line>
              <small>
                {LEVEL7[x.level - 1]}
                {x.kind !== 'single' && `, ${KINDS[x.kind].toLowerCase()}`}
                {x.media.length > 0 && ', ada gambar'}. {x.scope === 'global' ? 'Soal global' : x.mine ? 'Buatanmu' : `Dari ${x.author}`}
                {x.usedFor === 'exam' && ', ujian saja'}
              </small>
            </span>
          </label>
        ))}
        {!rows.length && <p className="p">{q ? `Tidak ada soal dengan kata “${query}”.` : 'Belum ada soal di kumpulan ini.'}</p>}
      </div>
      {pager}
      {written.length > 0 && (
        <details>
          <summary>{written.length} soal yang hanya ada di ujian ini</summary>
          <div className="ckl">
            {written.map((x) => (
              <label key={x.id}>
                <input type="checkbox" checked onChange={() => onChange(value.filter((v) => v !== x))} />
                <span>
                  <Line>{x.stem}</Line>
                  <small>{KINDS[x.kind]}</small>
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
      <button type="button" className="lk" onClick={() => open(<QuestionSheet topicId={now?.id} forExam={(id, topicId) => { onAdd(id); setTopic(topicId); }} />, 'lbr')}>
        <Icon name="add" />
        Buat soal {now ? now.name.toLowerCase() : ''} baru
      </button>
    </fieldset>
  );
};
