'use client';

import { FC, FormEvent, useRef, useState } from 'react';
import { useAct, useRoom, useUpload, useView } from '../data';
import type { BankQuestion, Block, Kind } from '../types';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { LETTERS, QuestionView } from '../ui/question';
import { Icon } from '../ui/icons';
import { Line, Markdown, Media } from '../ui/rich';
import { insertAtCursor, Writer, type Field } from '../ui/Writer';
import { ownModule, TOPICS, topicInput } from './topics';

export const LEVEL7 = ['Sangat mudah', 'Mudah', 'Agak mudah', 'Sedang', 'Agak sulit', 'Sulit', 'Sangat sulit'];
export const KINDS: Record<Kind, string> = { single: 'Pilihan ganda', multiple: 'Lebih dari satu jawaban', true_false: 'Benar atau salah', short: 'Isian singkat' };
export const USED: Record<BankQuestion['usedFor'], [string, string]> = {
  both: ['Latihan dan ujian', 'Siswa bisa bertemu soal ini di latihan, lengkap dengan pembahasannya, sebelum ujian.'],
  practice: ['Latihan', 'Tidak muncul saat kamu memilih soal ujian.'],
  exam: ['Ujian', 'Tidak muncul di latihan, jadi siswa baru melihatnya saat ujian.'],
};
interface Draft {
  kind: Kind;
  intro: string | null;
  stem: string;
  media: Block[];
  options: Array<{ text: string; image?: string }>;
  right: number[];
  truth: 0 | 1;
  short: string;
  explanation: string;
  explanationMedia: Block[];
  level: number;
  usedFor: BankQuestion['usedFor'];
}
const blank = (usedFor: Draft['usedFor'] = 'both'): Draft => ({
  kind: 'single', intro: null, stem: '', media: [], options: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], right: [0], truth: 0, short: '', explanation: '', explanationMedia: [], level: 2, usedFor,
});
function load(q: BankQuestion): Draft {
  const at = q.answer.map((k) => q.options.findIndex((o) => o.key === k)).filter((i) => i >= 0);
  const choice = q.kind === 'single' || q.kind === 'multiple';
  return {
    ...blank(q.usedFor), kind: q.kind, intro: q.intro || null, stem: q.stem, media: q.media, level: q.level, explanation: q.explanation, explanationMedia: q.explanationMedia,
    ...(choice ? { options: q.options.map((o) => ({ text: o.text, image: o.image })), right: at.length ? at : [0] } : {}), truth: at[0] === 1 ? 1 : 0, short: q.kind === 'short' ? q.answer.join('|') : '',
  };
}
/** Empty options fall away and the rest move up, together with the marked answers. */
function pack(d: Draft) {
  const base = { kind: d.kind, intro: (d.intro ?? '').trim(), stem: d.stem.trim(), media: d.media, explanation: d.explanation.trim(), explanationMedia: d.explanationMedia, level: d.level, usedFor: d.usedFor };
  if (d.kind === 'true_false') return { ...base, options: ['Benar', 'Salah'].map((text, i) => ({ key: LETTERS[i], text })), answer: [LETTERS[d.truth]] };
  if (d.kind === 'short') return { ...base, options: [], answer: d.short.split('|').map((x) => x.trim()).filter(Boolean) };
  const kept = d.options.map((o, i) => ({ o, i })).filter(({ o }) => o.text.trim() || o.image);
  return {
    ...base, options: kept.map(({ o }, i) => ({ key: LETTERS[i], text: o.text.trim(), ...(o.image ? { image: o.image } : {}) })),
    answer: kept.flatMap(({ i }, at) => ((d.kind === 'multiple' ? d.right : d.right.slice(0, 1)).includes(i) ? [LETTERS[at]] : [])),
  };
}

interface QuestionSheetProps {
  question?: BankQuestion;
  /** Start from someone else's question and save it as your own. */
  copy?: boolean;
  topicId?: string;
  /** Set when an exam asks for the question. */
  forExam?: (id: string, topicId: string) => void;
  /** After every save or removal, for lists kept elsewhere. */
  onDone?: () => void;
}
export const QuestionSheet: FC<QuestionSheetProps> = ({ question: q, copy, topicId, forExam, onDone }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const upload = useUpload();
  const { mutate } = useView('bank', {}, 0);
  const [d, setD] = useState<Draft>(() => (q ? load(q) : blank(forExam ? 'exam' : 'both')));
  const [topic, setTopic] = useState(q?.topicId ?? topicId ?? room.topics[0]?.id ?? 'new');
  const [fresh, setFresh] = useState({ subject: 'Kimia', module: '', name: '', code: '' });
  const [propose, setPropose] = useState(false);
  const stem = useRef<HTMLTextAreaElement>(null);
  const explain = useRef<HTMLTextAreaElement>(null);
  const last = useRef<Field | null>(null);
  const again = useRef(false);
  const edit = !!q && !copy;
  const set = (part: Partial<Draft>) => setD((old) => ({ ...old, ...part }));
  const option = (i: number, part: Partial<Draft['options'][number]>) => set({ options: d.options.map((o, j) => (j === i ? { ...o, ...part } : o)) });
  const mark = (i: number) => set({ right: d.kind === 'multiple' ? (d.right.includes(i) ? d.right.filter((x) => x !== i) : [...d.right, i]) : [i] });
  const drop = (i: number) => {
    const right = d.right.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x));
    set({ options: d.options.filter((_, j) => j !== i), right: right.length || d.kind === 'multiple' ? right : [0] });
  };
  const picture = async (i: number, files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const url = await upload(file);
    if (url) setD((old) => ({ ...old, options: old.options.map((o, j) => (j === i ? { ...o, image: url } : o)) }));
  };
  const ready = pack(d);
  const problem = !ready.stem
    ? 'Pertanyaannya masih kosong.'
    : d.kind === 'short'
      ? !ready.answer.length && 'Jawaban yang benar masih kosong.'
      : ready.options.length < 2
        ? 'Isi paling sedikit dua pilihan.'
        : !ready.answer.length && (d.kind === 'multiple' ? 'Tandai paling sedikit satu jawaban benar.' : 'Jawaban yang kamu tandai benar masih kosong.');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const more = again.current;
    again.current = false;
    if (problem) {
      toast(problem);
      if (!ready.stem) stem.current?.focus();
      return;
    }
    if (topic === 'new' && !fresh.name.trim()) {
      toast('Tulis nama kompetensinya.');
      return document.getElementById('qn-name')?.focus();
    }
    const where = topic === 'new' ? topicInput({ subject: fresh.subject.trim() || 'Kimia', module: fresh.module.trim() || ownModule, name: fresh.name.trim() }, { code: fresh.code.trim() }) : { topicId: topic };
    const saved = await act('question.save', { ...ready, ...where, id: edit ? q.id : undefined, copiedFrom: copy ? q?.id : undefined });
    if (!saved) return;
    if (propose) await act('question.propose', { id: saved.questionId }, { quiet: true });
    const bank = await mutate();
    const place = bank?.questions.find((x) => x.id === saved.questionId)?.topicId ?? topic;
    forExam?.(saved.questionId, place);
    onDone?.();
    if (more) {
      setD({ ...blank(d.usedFor), kind: d.kind, level: d.level });
      setTopic(place);
      setPropose(false);
      stem.current?.focus();
      return toast('Tersimpan. Lanjut soal berikutnya.');
    }
    close();
    toast(edit ? 'Perubahan disimpan.' : forExam ? 'Soal tersimpan dan sudah dipilih untuk ujian ini.' : propose ? 'Tersimpan dan diajukan. Admin akan meninjaunya.' : 'Soal tersimpan di bank soal.');
  };
  const remove = () =>
    open(
      <Ask
        title="Hapus soal ini?"
        confirm="Hapus soal"
        danger
        onConfirm={async () => {
          if (!(await act('question.remove', { id: q!.id }))) return;
          await mutate();
          onDone?.();
          close();
          toast('Soal dihapus.');
        }}>
        <p>{q!.used ? `Soal ini dipakai di ${q!.used} ujian. Ujian itu tetap berjalan dengan soal yang sama, hanya saja soalnya hilang dari bank.` : 'Soalnya hilang dari bank dan dari latihan.'}</p>
      </Ask>,
      'kcl',
    );
  return (
    <SheetFrame
      title={edit ? 'Ubah soal' : copy ? 'Salin soal' : 'Soal baru'}
      footer={
        <div className="br2">
          <button className="btn" form="question-form" disabled={busy}>
            {edit ? 'Simpan perubahan' : 'Simpan'}
          </button>
          {edit ? (
            <button type="button" className="btn l" onClick={remove}>
              Hapus soal
            </button>
          ) : (
            <button className="btn l" form="question-form" disabled={busy} onClick={() => (again.current = true)}>
              Simpan, lalu buat lagi
            </button>
          )}
        </div>
      }>
      <div className="edt">
        <form className="frm" id="question-form" onSubmit={(e) => void save(e)}>
          <div className="srg jn4" role="group" aria-label="Jenis soal">
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <button key={k} type="button" aria-pressed={d.kind === k} onClick={() => set({ kind: k, right: k === 'multiple' ? d.right : d.right.slice(0, 1).concat(d.right.length ? [] : [0]) })}>
                {KINDS[k]}
              </button>
            ))}
          </div>
          {d.intro !== null && (
            <div>
              <div className="lyt">
                <label htmlFor="q-intro">Cerita atau data</label>
                <button type="button" className="lk" onClick={() => set({ intro: null })}>
                  Hapus
                </button>
              </div>
              <textarea id="q-intro" rows={3} value={d.intro} onChange={(e) => set({ intro: e.target.value })} onFocus={(e) => (last.current = e.target)} />
            </div>
          )}
          <div>
            <div className="lyt">
              <label htmlFor="q-stem">Pertanyaan</label>
              {d.intro === null && (
                <button type="button" className="lk" onClick={() => set({ intro: '' })}>
                  <Icon name="add" />
                  Cerita atau data
                </button>
              )}
            </div>
            <textarea ref={stem} id="q-stem" rows={2} value={d.stem} onChange={(e) => set({ stem: e.target.value })} onFocus={(e) => (last.current = e.target)} placeholder="Tulis pertanyaannya. Rumus dan gambar ditambah lewat tombol di bawah." />
            <Writer media={d.media} onMedia={(media) => set({ media })} field={() => (last.current?.isConnected && last.current !== explain.current ? last.current : stem.current)} />
          </div>
          <fieldset>
            <legend>{{ single: 'Pilihan jawaban, tekan hurufnya untuk menandai yang benar', multiple: 'Pilihan jawaban, tandai semua yang benar', true_false: 'Jawaban yang benar', short: 'Jawaban yang benar' }[d.kind]}</legend>
            {d.kind === 'true_false' && (
              <div className="srg bsr3">
                {['Benar', 'Salah'].map((t, i) => (
                  <button key={t} type="button" aria-pressed={d.truth === i} onClick={() => set({ truth: i as 0 | 1 })}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            {d.kind === 'short' && (
              <>
                <input type="text" maxLength={300} value={d.short} onChange={(e) => set({ short: e.target.value })} onFocus={(e) => (last.current = e.target)} placeholder="Misalnya 3 mol" aria-label="Jawaban yang benar" />
                <small>Kalau ada beberapa cara menulis, pisahkan dengan garis tegak: 3|3 mol</small>
              </>
            )}
            {(d.kind === 'single' || d.kind === 'multiple') && (
              <>
                <div className="ops">
                  {d.options.map((o, i) => {
                    const on = d.right.includes(i);
                    return (
                      <div key={i} className={on ? 'bnr' : ''}>
                        <button type="button" className="knc" aria-pressed={on} aria-label={`Tandai ${LETTERS[i]} sebagai jawaban benar`} onClick={() => mark(i)}>
                          {on ? <Icon name="check" /> : LETTERS[i]}
                        </button>
                        <div>
                          {o.image && (
                            <span className="ogm">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={o.image} alt="" />
                              <button type="button" className="bul" onClick={() => option(i, { image: undefined })} aria-label={`Hapus gambar pilihan ${LETTERS[i]}`}>
                                <Icon name="trash" />
                              </button>
                            </span>
                          )}
                          <input type="text" id={`q-o${i}`} maxLength={1000} value={o.text} onChange={(e) => option(i, { text: e.target.value })} onFocus={(e) => (last.current = e.target)} aria-label={`Pilihan ${LETTERS[i]}`} placeholder={o.image ? 'Keterangan, boleh kosong' : `Pilihan ${LETTERS[i]}`} />
                        </div>
                        <button
                          type="button"
                          className="bul"
                          aria-label={`Rumus untuk pilihan ${LETTERS[i]}`}
                          title="Rumus"
                          onClick={() => {
                            const field = document.getElementById(`q-o${i}`) as HTMLInputElement;
                            insertAtCursor(field, '$$');
                            field.setSelectionRange(field.selectionStart! - 1, field.selectionStart! - 1);
                          }}>
                          <Icon name="formula" />
                        </button>
                        <input className="sr" type="file" id={`q-i${i}`} accept="image/*" onChange={(e) => void picture(i, e.target.files)} />
                        <label htmlFor={`q-i${i}`} className="bul" title="Gambar">
                          <span className="sr">Gambar untuk pilihan {LETTERS[i]}</span>
                          <Icon name="picture" />
                        </label>
                        {d.options.length > 2 && (
                          <button type="button" className="bul" onClick={() => drop(i)} aria-label={`Hapus pilihan ${LETTERS[i]}`}>
                            <Icon name="close" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {d.options.length < 6 && (
                  <button type="button" className="lk" onClick={() => set({ options: [...d.options, { text: '' }] })}>
                    <Icon name="add" />
                    Tambah pilihan
                  </button>
                )}
              </>
            )}
          </fieldset>
          <div>
            <label htmlFor="q-why">Pembahasan</label>
            <textarea ref={explain} id="q-why" rows={2} value={d.explanation} onChange={(e) => set({ explanation: e.target.value })} placeholder="Muncul setelah siswa menjawab latihan" />
            <Writer tools={['formula', 'image', 'video', 'link']} media={d.explanationMedia} onMedia={(explanationMedia) => set({ explanationMedia })} field={() => explain.current} />
          </div>
          <div>
            <label htmlFor="q-topic">Kompetensi</label>
            <select id="q-topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <TopicOptions />
              <option value="new">Kompetensi baru…</option>
            </select>
          </div>
          {topic === 'new' && (
            <div className="dr">
              <div>
                <label htmlFor="qn-name">Nama kompetensi</label>
                <input id="qn-name" type="text" maxLength={160} value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} placeholder="Misalnya Larutan penyangga" />
              </div>
              <div>
                <label htmlFor="qn-subject">Mata pelajaran</label>
                <input id="qn-subject" type="text" list="qn-subjects" maxLength={60} value={fresh.subject} onChange={(e) => setFresh({ ...fresh, subject: e.target.value })} />
                <datalist id="qn-subjects">
                  {Array.from(new Set([...Object.keys(TOPICS), ...room.topics.map((t) => t.subject)])).map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="qn-module">Bab</label>
                <input id="qn-module" type="text" maxLength={80} value={fresh.module} onChange={(e) => setFresh({ ...fresh, module: e.target.value })} placeholder="Boleh kosong" />
              </div>
              <div>
                <label htmlFor="qn-code">Kode TP</label>
                <input id="qn-code" type="text" maxLength={30} value={fresh.code} onChange={(e) => setFresh({ ...fresh, code: e.target.value })} placeholder="Boleh kosong" />
              </div>
            </div>
          )}
          <fieldset>
            <legend>Tingkat</legend>
            <div className="tk7">
              {LEVEL7.map((name, i) => (
                <label key={name}>
                  <input type="radio" name="level" checked={d.level === i + 1} onChange={() => set({ level: i + 1 })} />
                  <i />
                  <span>{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Dipakai di</legend>
            <div className="srg pk3">
              {(Object.keys(USED) as Array<keyof typeof USED>).map((k) => (
                <button key={k} type="button" aria-pressed={d.usedFor === k} onClick={() => set({ usedFor: k })}>
                  {USED[k][0]}
                </button>
              ))}
            </div>
            <small>{USED[d.usedFor][1]}</small>
          </fieldset>
          {room.me.role !== 'admin' && !(edit && q.review) && (
            <div className="skr2">
              <Icon name="school" />
              <p>
                <b>Masuk ke soal sekolah.</b> Hanya kamu dan guru di sekolahmu yang bisa memakainya.
                <label className="sak">
                  <input type="checkbox" checked={propose} onChange={(e) => setPropose(e.target.checked)} /> Ajukan juga jadi soal global
                </label>
              </p>
            </div>
          )}
        </form>
        <aside>
          <p className="p">Yang dilihat siswa</p>
          <div className="tlkk pd">
            <QuestionView heading="h2" question={{ id: 'preview', ...ready, options: ready.options.length || d.kind === 'short' ? ready.options : [{ key: 'A', text: '...' }, { key: 'B', text: '...' }] }} answer={null} check={d.kind === 'short' ? undefined : { ok: true, answer: ready.answer }} />
            {d.kind === 'short' && (
              <p className="p">
                Kunci: <b><Line>{ready.answer.join(' atau ') || 'belum diisi'}</Line></b>
              </p>
            )}
            {(ready.explanation || ready.explanationMedia.length > 0) && (
              <div className="pbh">
                <b>Pembahasan</b>
                <Markdown text={ready.explanation} />
                <Media blocks={ready.explanationMedia} />
              </div>
            )}
          </div>
        </aside>
      </div>
    </SheetFrame>
  );
};
export const TopicOptions: FC = () => {
  const { topics } = useRoom();
  const groups = Array.from(new Set(topics.map((t) => `${t.subject}, ${t.module}`)));
  return (
    <>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {topics
            .filter((t) => `${t.subject}, ${t.module}` === g)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.code ? `${t.code} ${t.name}` : t.name}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
};
