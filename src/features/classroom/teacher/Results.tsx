'use client';

import Link from 'next/link';
import { FC, FormEvent, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { lastGrade, phase, plainNumber } from '../lookup';
import { UNDERSTANDING, type Understanding } from '../scoring';
import { Page } from '../shell/Page';
import type { Exam, ExamResults, Klass, Material } from '../types';
import { SheetFrame, useSheet } from '../ui/Sheet';
import { Avatar, Back, Empty, Filter, Head, NumberTile, classColor, downloadCsv, useNow, usePages } from '../ui/kit';
import { Icon } from '../ui/icons';
import { LETTERS, letterOf, sayAnswer } from '../ui/question';
import { Line } from '../ui/rich';
import { GradeHistory } from '../student/sheets';
import { className, topicColor } from './forms';
import { StudentSheet } from './Classes';
import { TimeLeft, useCloseExam } from './Exams';
import { gradeColor, readScore, Reason } from './Grading';

type Attempt = ExamResults['attempts'][number];
type Item = ExamResults['questions'][number];
const left = (a: Attempt) => a.events.filter((x) => x === 'left').length;
const latest = (attempts: Attempt[]) => {
  const last = new Map<string, Attempt>();
  for (const a of attempts) if (a.status !== 'in_progress') last.set(a.studentId, a);
  return Array.from(last.values());
};
/** Things worth asking the student about. They are hints, never proof. */
function oddities(a: Attempt): string[] {
  const timed = a.answers.filter((x) => x.ms !== null);
  const out: string[] = [];
  if (timed.filter((x) => x.ms! < 3000).length >= 5) out.push('Banyak soal dijawab kurang dari tiga detik');
  if (timed.filter((x) => x.ms! < 5000 && x.ok).length >= 5) out.push('Cepat sekali, dan hampir semuanya benar');
  if (a.status === 'terminated') out.push('Terkirim sendiri karena terlalu sering keluar layar');
  if (a.events.includes('offline')) out.push('Internetnya sempat terputus');
  if (a.events.includes('copy')) out.push('Mencoba menyalin soal');
  return out;
}
/** How much better the strong students did on a question than the weak ones, from -1 to 1. */
function sharpness(q: Item, done: Attempt[]): number | null {
  const ranked = done.filter((a) => a.percent !== null && a.answers.some((x) => x.questionId === q.id)).sort((a, b) => b.percent! - a.percent!);
  const size = Math.round(ranked.length * 0.27);
  if (ranked.length < 10 || !size) return null;
  const share = (group: Attempt[]) => group.filter((a) => a.answers.some((x) => x.questionId === q.id && x.ok)).length / size;
  return share(ranked.slice(0, size)) - share(ranked.slice(-size));
}

export const ExamResultsPage: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const close = useCloseExam();
  useNow();
  const e = room.exams.find((x) => x.id === id);
  const k = room.classes.find((x) => x.id === e?.classId);
  const live = !!e && phase(e) === 'open';
  const { data, error } = useView(e ? 'exam.results' : null, { id }, live ? 8000 : 30_000);
  const [sort, setSort] = useState<'low' | 'name'>('low');
  const done = data ? latest(data.attempts) : [];
  const score = (a: Attempt) => a.percent ?? 0;
  const [rows, pager] = usePages([...done].sort((a, b) => (sort === 'low' ? score(a) - score(b) : 0) || a.name.localeCompare(b.name)), 8);
  if (!e || !k)
    return (
      <Page title="Hasil ujian" scene="teacherResults">
        <Back href="/teacher/ujian">Ujian</Back>
        <Empty board={text('?')} color="merah" title="Ujian ini tidak ada." action={<Link className="btn" href="/teacher/ujian">Lihat semua ujian</Link>}>
          Mungkin sudah dihapus, atau milik guru lain.
        </Empty>
      </Page>
    );
  const color = classColor(k);
  const working = data?.attempts.filter((a) => a.status === 'in_progress') ?? [];
  const mean = done.length ? Math.round(done.reduce((n, a) => n + score(a), 0) / done.length) : 0;
  const bands = ([['Di bawah 55', 0, 55, 'n1'], ['55 sampai 69', 55, 70, 'n2'], ['70 sampai 84', 70, 85, 'n3'], ['85 ke atas', 85, 101, 'n4']] as const).map(([name, a, b, look]) => ({ name, look, n: done.filter((x) => score(x) >= a && score(x) < b).length }));
  const most = Math.max(1, ...bands.map((b) => b.n));
  const over = phase(e) === 'over';
  const csv = () => {
    if (!data) return;
    const fixed = e.mode === 'fixed';
    const topics = Array.from(new Set(data.attempts.flatMap((a) => a.categories.map((c) => c.topic))));
    downloadCsv(`hasil ${e.title}`, [
      ['Nama', 'Pengerjaan', 'Nilai', 'Benar', 'Dari', 'Lama (menit)', 'Keluar layar', ...(fixed ? data.questions.map((_, i) => `Soal ${i + 1}`) : topics)],
      ...data.attempts
        .filter((a) => a.status !== 'in_progress')
        .map((a) => [a.name, a.number, a.percent, a.right, a.total, a.minutes, left(a), ...(fixed ? data.questions.map((q) => sayAnswer(q.kind, q.options, a.answers.find((x) => x.questionId === q.id)?.answer)) : topics.map((t) => UNDERSTANDING[a.categories.find((c) => c.topic === t)?.category as Understanding] ?? ''))]),
      ...data.absent.map((s) => [s.name, 0, null, null, null, null, null]),
    ]);
    toast('Hasil ujian terunduh.');
  };
  return (
    <Page title={e.title} scene="teacherResults">
      <Back href="/teacher/ujian">Ujian</Back>
      <Head
        title={<Line>{e.title}</Line>}
        end={
          <>
            {live && (
              <button type="button" className="btn" onClick={() => close(e, k.students)}>
                Tutup ujian
              </button>
            )}
            {over && done.length > 0 && (
              <button
                type="button"
                className={`btn ${e.released ? 'l' : ''}`}
                disabled={busy}
                onClick={async () => {
                  if (await act('exam.release', { id, released: !e.released })) toast(e.released ? 'Hasil ditutup lagi. Siswa tidak melihatnya.' : 'Hasil dibuka. Siswa mendapat kabar.');
                }}>
                {e.released ? 'Tutup hasil dari siswa' : 'Buka hasil untuk siswa'}
              </button>
            )}
            {over && (
              <button
                type="button"
                className="btn l"
                disabled={busy}
                onClick={async () => {
                  if (await act('exam.setStatus', { id, status: 'active', now: true })) toast(`Dibuka lagi. Kodenya ${e.code}.`);
                }}>
                Buka ujian lagi
              </button>
            )}
            <Link className="btn l" href={`/teacher/ujian/buat?id=${id}`}>
              Atur ujian
            </Link>
            {done.length > 0 && (
              <button type="button" className="btn l" onClick={csv}>
                <Icon name="download" />
                Unduh CSV
              </button>
            )}
          </>
        }>
        {className(k)}. {done.length} dari {k.students} siswa selesai.
        {live && e.closesAt && (
          <>
            {' '}
            Ditutup <TimeLeft until={e.closesAt} />.
          </>
        )}
        {e.released && ' Siswa sudah bisa melihat hasilnya.'}
      </Head>
      {working.length > 0 && (
        <section>
          <h2>Sedang mengerjakan</h2>
          <ul className="krj">
            {working.map((a) => (
              <li key={a.id}>
                <Avatar name={a.name} photo={a.photo} color={color} />
                <span>
                  <b>{a.name}</b>
                  <small>
                    {a.answered} dari {a.total} terjawab{left(a) ? `, keluar layar ${left(a)} kali` : ''}
                  </small>
                </span>
                <progress max={Math.max(1, a.total)} value={a.answered} aria-label={`${a.answered} dari ${a.total} terjawab`} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!data ? (
        <p className="p" role="status">
          {error ? 'Hasilnya belum bisa dibuka. Cek internetmu, halaman ini mencoba lagi sendiri.' : 'Mengambil hasil ujian.'}
        </p>
      ) : !done.length ? (
        <Empty board={text('0')} color={color} title="Belum ada yang selesai.">
          Hasilnya muncul begitu siswa pertama mengirim jawaban.
        </Empty>
      ) : (
        <>
          <section className="rkp">
            <div className="rkb" style={tint(color)}>
              <Board spec={text(mean)} color={color} cell={[10, 7]} />
              <p>Rata-rata kelas</p>
            </div>
            <div>
              <h2>Sebaran nilai</h2>
              <ul className="sbr">
                {bands.map((b) => (
                  <li key={b.name}>
                    <span>{b.name}</span>
                    <u className={b.look} style={{ '--v': b.n / most } as React.CSSProperties} />
                    <em>{b.n} siswa</em>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          {e.mode === 'fixed' ? <Mistakes exam={e} data={data} done={done} klass={k} /> : <Topics done={done} />}
          <PerQuestion data={data} done={done} adaptive={e.mode === 'adaptive'} />
          <section>
            <div className="kpl">
              <h2>Per siswa</h2>
              <Filter<'low' | 'name'> value={sort} onChange={setSort} label="Urutkan" options={[['low', 'Nilai terendah dulu'], ['name', 'Menurut nama']]} />
            </div>
            <div className="tbw">
              <table className="tb">
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>{e.mode === 'fixed' ? 'Per soal' : 'Per kompetensi'}</th>
                    <th className="ak">Keluar layar</th>
                    <th className="ak">Nilai</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <StudentRow key={a.id} attempt={a} exam={e} data={data} klass={k} />
                  ))}
                </tbody>
              </table>
            </div>
            <p className="kttk tpk2">
              {e.mode === 'fixed' ? (
                <>
                  <span className="ok">Benar</span>
                  <span className="rg">Benar, masih ragu</span>
                  <span className="sl">Salah, tapi yakin</span>
                  <span className="belum">Salah atau kosong</span>
                </>
              ) : (
                <>
                  <span className="ok">Paham</span>
                  <span className="rg">Paham sebagian</span>
                  <span className="sl">Yakin, tapi keliru</span>
                  <span className="belum">Menebak atau belum paham</span>
                </>
              )}
            </p>
            {pager}
          </section>
        </>
      )}
      {data && data.absent.length > 0 && (
        <details className="lnn">
          <summary>{data.absent.length} siswa tidak ikut</summary>
          <p>{data.absent.map((s) => s.name).join(', ')}</p>
        </details>
      )}
    </Page>
  );
};

/** Wrong answers that several students were sure about. */
const Mistakes: FC<{ exam: Exam; data: ExamResults; done: Attempt[]; klass: Klass }> = ({ data, done, klass }) => {
  const room = useRoom();
  const found = data.questions
    .flatMap((q) => {
      const sure = new Map<string, string[]>();
      for (const a of done) {
        const x = a.answers.find((y) => y.questionId === q.id);
        if (x && !x.ok && x.sure !== false) sure.set(x.answer.join('|'), [...(sure.get(x.answer.join('|')) ?? []), a.name]);
      }
      const [pick, names] = Array.from(sure).sort((a, b) => b[1].length - a[1].length)[0] ?? [];
      return pick && names.length >= Math.max(2, Math.ceil(done.length * 0.15)) ? [{ q, pick, names }] : [];
    })
    .sort((a, b) => b.names.length - a.names.length)
    .slice(0, 3);
  return (
    <section>
      <h2>Perlu dijelaskan ulang</h2>
      <p className="p">Siswa di bawah ini memilih jawaban keliru yang sama.</p>
      {found.length ? (
        <div className="ulg">
          {found.map(({ q, pick, names }) => {
            const color = q.topicId ? topicColor(room.materials, q.topicId) : classColor(klass);
            const m = room.materials.find((x) => x.topicId === q.topicId && x.status === 'published');
            return (
              <article key={q.id} style={tint(color)}>
                <NumberTile color={color} look="md1" caption="siswa">
                  {names.length}
                </NumberTile>
                <h3>{q.topic ?? 'Soal ujian ini'}</h3>
                <p>
                  Menjawab “<Line>{sayAnswer(q.kind, q.options, pick.split('|'))}</Line>” untuk soal “<Line>{q.stem}</Line>”
                </p>
                <p className="p">
                  {names.slice(0, 3).join(', ')}
                  {names.length > 3 && `, dan ${names.length - 3} lagi`}
                </p>
                {m && <ShareAgain material={m} klass={klass} />}
              </article>
            );
          })}
        </div>
      ) : (
        <p>Tidak ada salah paham yang menonjol.</p>
      )}
    </section>
  );
};
const ShareAgain: FC<{ material: Material; klass: Klass }> = ({ material: m, klass: k }) => {
  const { act, busy } = useAct();
  const { toast } = useSheet();
  if (k.materialIds.includes(m.id))
    return (
      <Link className="lk" href={`/materi/${m.id}`}>
        {m.title} sudah ada di kelas
      </Link>
    );
  return (
    <button
      type="button"
      className="btn l"
      disabled={busy}
      onClick={async () => {
        if (await act('class.materials', { classId: k.id, materialIds: [...k.materialIds, m.id] })) toast(`${m.title} dibagikan ke ${k.name}.`);
      }}>
      Bagikan materi {m.title}
    </button>
  );
};

const ADVICE: Record<Understanding, string> = {
  paham: 'Bisa diberi soal yang lebih menantang.',
  sebagian: 'Ulangi bagian yang masih ragu sebelum lanjut.',
  miskonsepsi: 'Perlu diajak bicara langsung. Mereka yakin dengan jawaban yang keliru.',
  menebak: 'Jawabannya tidak konsisten. Coba tanya lisan sebentar.',
  belum: 'Mulai lagi dari konsep dasarnya.',
};
const LOOK: Record<string, string> = { paham: 'ok', sebagian: 'rg', miskonsepsi: 'sl' };
/** Adaptive exams tell what the class understands per competency. */
const Topics: FC<{ done: Attempt[] }> = ({ done }) => {
  const names = Array.from(new Set(done.flatMap((a) => a.categories.map((c) => c.topic))));
  return (
    <section>
      <h2>Per kompetensi</h2>
      <div className="ps">
        {names.map((topic) => {
          const groups = (Object.keys(UNDERSTANDING) as Understanding[]).map((c) => ({ c, who: done.filter((a) => a.categories.some((x) => x.topic === topic && x.category === c)) })).filter((g) => g.who.length);
          const total = groups.reduce((n, g) => n + g.who.length, 0);
          return (
            <article key={topic}>
              <div className="psj">
                <b>{topic}</b>
                <span>{Math.round(((groups.find((g) => g.c === 'paham')?.who.length ?? 0) / total) * 100)}% paham</span>
              </div>
              <ol>
                {groups.map(({ c, who }) => (
                  <li key={c} className={c === 'paham' ? 'bn' : c === 'miskonsepsi' ? 'sl' : ''} title={who.map((a) => a.name).join(', ')}>
                    <i>{who.length}</i>
                    <span>
                      {UNDERSTANDING[c]}
                      <small>{ADVICE[c]}</small>
                    </span>
                    <u style={{ '--v': who.length / total } as React.CSSProperties} />
                    <em>{who.length}</em>
                  </li>
                ))}
              </ol>
            </article>
          );
        })}
      </div>
    </section>
  );
};

const PerQuestion: FC<{ data: ExamResults; done: Attempt[]; adaptive: boolean }> = ({ data, done, adaptive }) => {
  const list = data.questions.map((q, i) => ({ q, i })).filter(({ q }) => q.answered > 0);
  const [order, setOrder] = useState<'number' | 'hard'>('number');
  const share = (q: Item) => q.right / q.answered;
  const [rows, pager] = usePages(order === 'hard' ? [...list].sort((a, b) => share(a.q) - share(b.q)) : list, 6);
  if (!list.length) return null;
  return (
    <section>
      <div className="kpl">
        <h2>Per soal</h2>
        <Filter<'number' | 'hard'> value={order} onChange={setOrder} label="Urutkan soal" options={[['number', 'Urutan ujian'], ['hard', 'Tersulit dulu']]} />
      </div>
      <p className="p">Berapa siswa memilih tiap jawaban. Yang biru jawaban benar.</p>
      <div className="ps">
        {rows.map(({ q, i }) => {
          const d = sharpness(q, done);
          const wrong = q.options.filter((o) => !q.correct.includes(o.key)).sort((a, b) => (q.picks[b.key] ?? 0) - (q.picks[a.key] ?? 0))[0];
          const strange = d !== null && d < 0 ? 'Siswa yang nilainya rendah justru lebih sering benar. Cek lagi kuncinya.' : wrong && (q.picks[wrong.key] ?? 0) > q.right && q.answered >= 5 ? `Lebih banyak yang memilih ${letterOf(q.options, wrong.key)} daripada jawaban benar.` : d !== null && d < 0.1 ? 'Soal ini kurang membedakan siswa yang paham dan yang belum.' : '';
          return (
            <article key={q.id}>
              <div className="psj">
                <b>
                  {!adaptive && `${i + 1}. `}
                  <Line>{q.stem}</Line>
                </b>
                <span>{Math.round(share(q) * 100)}% benar</span>
              </div>
              {q.kind === 'short' ? (
                <ol>
                  {Object.entries(q.picks)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 5)
                    .map(([value, n]) => (
                      <li key={value} className={q.correct.some((c) => c.toLowerCase().trim() === value.toLowerCase().trim()) ? 'bn' : ''}>
                        <i>{n}</i>
                        <span>
                          <Line>{value}</Line>
                        </span>
                        <u style={{ '--v': n / q.answered } as React.CSSProperties} />
                        <em>{n}</em>
                      </li>
                    ))}
                </ol>
              ) : (
                <ol>
                  {q.options.map((o, x) => {
                    const n = q.picks[o.key] ?? 0;
                    return (
                      <li key={o.key} className={q.correct.includes(o.key) ? 'bn' : o === wrong && n >= Math.max(3, q.answered * 0.25) ? 'sl' : ''}>
                        <i>{LETTERS[x]}</i>
                        <span>{o.text ? <Line>{o.text}</Line> : `Gambar ${LETTERS[x]}`}</span>
                        <u style={{ '--v': n / q.answered } as React.CSSProperties} />
                        <em>{n}</em>
                      </li>
                    );
                  })}
                </ol>
              )}
              {strange && <p className="p">{strange}</p>}
            </article>
          );
        })}
      </div>
      {pager}
    </section>
  );
};

const StudentRow: FC<{ attempt: Attempt; exam: Exam; data: ExamResults; klass: Klass }> = ({ attempt: a, exam: e, data, klass }) => {
  const { open } = useSheet();
  const n = left(a);
  const before = a.grades.length > 1 ? a.grades[a.grades.length - 2] : null;
  return (
    <tr>
      <th scope="row">
        <button type="button" onClick={() => open(<AttemptSheet attempt={a} exam={e} data={data} klass={klass} />)}>
          {a.name}
        </button>
      </th>
      <td>
        <ol className="tps">
          {e.mode === 'fixed'
            ? data.questions.map((q, i) => {
                const x = a.answers.find((y) => y.questionId === q.id);
                const [look, say] = !x ? ['', 'kosong'] : x.ok ? (x.sure === false ? ['rg', 'benar, ragu'] : ['ok', 'benar']) : x.sure ? ['sl', 'salah, yakin'] : ['', 'salah'];
                return (
                  <li key={q.id} className={look} title={`Soal ${i + 1}: ${say}`}>
                    {i + 1}
                  </li>
                );
              })
            : a.categories.map((c, i) => (
                <li key={c.topic} className={LOOK[c.category] ?? ''} title={`${c.topic}: ${UNDERSTANDING[c.category as Understanding]}`}>
                  {i + 1}
                </li>
              ))}
        </ol>
      </td>
      <td className={`ak ${e.guards.maxLeaves && n >= e.guards.maxLeaves ? 'm' : ''}`}>{n ? `${n} kali` : ''}</td>
      <td className="ak nub">
        {before && <small>dari {Math.round((before.score / before.max) * 100)}</small>}
        <button type="button" className={gradeColor(a.percent)} aria-label={`Ubah nilai ${a.name}, sekarang ${a.percent}`} onClick={() => open(<AttemptSheet attempt={a} exam={e} data={data} klass={klass} edit />)}>
          <b>{a.percent ?? '-'}</b>
          <Icon name="edit" />
        </button>
      </td>
    </tr>
  );
};

const AttemptSheet: FC<{ attempt: Attempt; exam: Exam; data: ExamResults; klass: Klass; edit?: boolean }> = ({ attempt: a, exam: e, data, klass, edit }) => {
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const [score, setScore] = useState(String(a.percent ?? ''));
  const [note, setNote] = useState(lastGrade(a.grades)?.note ?? '');
  const [reason, setReason] = useState('');
  const color = classColor(klass);
  const others = data.attempts.filter((x) => x.studentId === a.studentId && x.status !== 'in_progress').length;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const value = readScore(score);
    if (!score.trim() || !(value >= 0 && value <= 100)) return toast('Isi nilai 0 sampai 100.');
    if (value === a.percent && note === (lastGrade(a.grades)?.note ?? '')) return toast('Nilainya masih sama.');
    if (!reason.trim()) {
      toast('Tulis dulu alasannya. Siswa akan membacanya.');
      return document.getElementById('reason')?.focus();
    }
    if (!(await act('grade.attempt', { attemptId: a.id, score: value, note, reason }))) return;
    close();
    toast(value === a.percent ? 'Catatannya disimpan.' : `Nilai ${a.name} berubah dari ${a.percent ?? '-'} jadi ${plainNumber(value)}.`);
  };
  const strange = oddities(a);
  return (
    <SheetFrame
      title={a.name}
      footer={
        <div className="br2">
          <button className="btn" form="attempt-form" disabled={busy}>
            Simpan nilai
          </button>
          <button type="button" className="btn l" onClick={() => open(<StudentSheet id={a.studentId} classId={klass.id} />)}>
            Lihat siswa ini
          </button>
        </div>
      }>
      <div className="swk">
        <NumberTile color={color}>{a.percent ?? '-'}</NumberTile>
        <p>
          <Line>{e.title}</Line>
          <br />
          <span className="p">
            {a.right} dari {a.total} soal benar{a.minutes !== null && `, ${Math.max(1, a.minutes)} menit`}
            {others > 1 && `. Pengerjaan ke-${a.number}`}
          </span>
        </p>
      </div>
      {strange.length > 0 && (
        <p className="krg">
          <Icon name="info" />
          <span>{strange.join('. ')}. Tanyakan dulu sebelum menyimpulkan.</span>
        </p>
      )}
      <form className="frm" id="attempt-form" onSubmit={(event) => void save(event)}>
        <div>
          <label htmlFor="a-score">Ubah nilai</label>
          <input id="a-score" type="text" inputMode="decimal" maxLength={5} autoFocus={edit} value={score} onChange={(event) => setScore(event.target.value.replace(/[^\d.,]/g, ''))} />
        </div>
        <div>
          <label htmlFor="a-note">Catatan untuk siswa</label>
          <textarea id="a-note" rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Boleh dikosongkan" />
        </div>
        <Reason from={a.percent ?? '-'} value={reason} onChange={setReason} />
      </form>
      <GradeHistory grades={a.grades} color={color} />
      {a.categories.length > 0 && (
        <>
          <h3>Per kompetensi</h3>
          <ul className="bjr">
            {a.categories.map((c) => (
              <li key={c.topic}>
                <span>
                  {c.topic}
                  <small>{ADVICE[c.category as Understanding]}</small>
                </span>
                <b>{UNDERSTANDING[c.category as Understanding]}</b>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Jawabannya</h3>
      <ol className="jwn">
        {a.answers.map((x) => {
          const i = data.questions.findIndex((q) => q.id === x.questionId);
          const q = data.questions[i];
          return q ? (
            <li key={x.questionId} className={x.ok ? 'ya' : 'no'}>
              <b>
                {e.mode === 'fixed' && `${i + 1}. `}
                <Line>{q.stem}</Line>
              </b>
              <span>
                <Line>{sayAnswer(q.kind, q.options, x.answer)}</Line>
                {!x.ok && (
                  <>
                    . Yang benar <Line>{sayAnswer(q.kind, q.options, q.correct)}</Line>
                  </>
                )}
              </span>
              <small>{[x.ok ? 'Benar' : 'Salah', x.sure === true ? 'yakin' : x.sure === false ? 'ragu' : '', x.ms ? `${Math.max(1, Math.round(x.ms / 1000))} detik` : ''].filter(Boolean).join(', ')}</small>
            </li>
          ) : null;
        })}
        {!a.answers.length && <li>Tidak ada jawaban yang tersimpan.</li>}
      </ol>
    </SheetFrame>
  );
};
