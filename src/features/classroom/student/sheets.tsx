'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { ACTIVITY, lastGrade, missed, percent, plainNumber, readShare, type Target } from '../lookup';
import { dayInside, when, whenInside } from '../time';
import type { Block, Grade, JoinPreview } from '../types';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { CodeInput, Facts, classColor, codeClass, coverOf, materialColor, type CodeState } from '../ui/kit';
import { Line, Media, Prose, WebLink } from '../ui/rich';
import { Writer } from '../ui/Writer';

/** Every grade that was ever given, newest first, with the reason it changed. */
export const GradeHistory: FC<{ grades: Grade[]; color: string }> = ({ grades, color }) =>
  grades.length < 2 ? null : (
    <section className="rwn">
      <h3>Riwayat nilai</h3>
      <ol>
        {[...grades].reverse().map((g, i) => (
          <li key={g.at}>
            <b className={i ? '' : 'kini'} style={i ? undefined : tint(color)}>
              {percent(g)}
            </b>
            <span>
              {g.reason || 'Nilai pertama'}
              <small>{when(g.at)}</small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );

const isPicture = (url: string) => url.startsWith('/api/files/content/');
export const SentAnswer: FC<{ body: string; links: string[] }> = ({ body, links }) => (
  <>
    {body && <Prose text={body} />}
    <Media blocks={links.filter(isPicture).map((url): Block => ({ type: 'image', url, caption: '' }))} />
    {links.filter((l) => !isPicture(l)).map((l) => (
      <WebLink key={l} url={l} />
    ))}
  </>
);
const toMedia = (links: string[]): Block[] => links.map((url) => (isPicture(url) ? { type: 'image', url, caption: '' } : { type: 'link', url, caption: '' }));

export const AssignmentSheet: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const a = room.assignments.find((x) => x.id === id);
  const k = room.classes.find((x) => x.id === a?.classId);
  const sent = a?.submission ?? null;
  const [editing, setEditing] = useState(false);
  const draftKey = `akurat:tugas:${room.me.id}:${id}`;
  const [body, setBody] = useState(sent?.body ?? '');
  const [media, setMedia] = useState<Block[]>(() => toMedia(sent?.links ?? []));
  const field = useRef<HTMLTextAreaElement>(null);
  const getField = useCallback(() => field.current, []);
  const formId = useId();
  // What was typed survives a closed sheet or a dead battery.
  useEffect(() => {
    if (sent) return;
    try {
      const kept = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (kept) {
        setBody(kept.body);
        setMedia(kept.media);
      }
    } catch {
      /* nothing worth restoring */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (sent || (!body && !media.length)) return;
    localStorage.setItem(draftKey, JSON.stringify({ body, media }));
  }, [body, media, draftKey, sent]);
  if (!a || !k) return <SheetFrame title="Tugas">Tugas ini sudah dihapus oleh gurumu.</SheetFrame>;

  const grade = lastGrade(sent?.grades);
  const late = missed(a) || (!!a.dueAt && new Date(a.dueAt) < new Date());
  const open = (!late || a.allowLate) && !k.archived && !grade;
  const writing = open && (!sent || editing);
  const color = classColor(k);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const links = media.flatMap((b) => ('url' in b ? [b.url] : []));
    if (!body.trim() && !links.length) {
      toast('Tulis jawabanmu, unggah fotonya, atau tempel tautannya dulu.');
      field.current?.focus();
      return;
    }
    if (!(await act('assignment.submit', { assignmentId: a.id, body, links }))) return;
    localStorage.removeItem(draftKey);
    close();
    toast(`Terkirim ke ${k.teacher.name}.`);
  };
  return (
    <SheetFrame
      title={<Line>{a.title}</Line>}
      footer={
        writing ? (
          <button className="btn" form={formId} disabled={busy}>
            {busy ? 'Mengirim' : sent ? 'Kirim ulang' : 'Kumpulkan'}
          </button>
        ) : sent && open ? (
          <button type="button" className="btn l" onClick={() => setEditing(true)}>
            Ubah jawaban
          </button>
        ) : null
      }>
      <p className="p">
        {k.subject}, {k.teacher.name}
      </p>
      {grade ? (
        <>
          <div className="nl" style={tint(color)}>
            <strong>{percent(grade)}</strong>
            <p>
              {grade.max !== 100 && `${plainNumber(grade.score)} dari ${plainNumber(grade.max)}. `}
              <Line>{grade.note || 'Tanpa catatan.'}</Line>
            </p>
          </div>
          <GradeHistory grades={sent!.grades} color={color} />
        </>
      ) : (
        <Facts
          items={[
            ['Dikumpulkan', a.dueAt ? <span className={!sent && late ? 'm' : ''}>{when(a.dueAt)}</span> : 'Tanpa batas waktu'],
            a.dueAt ? ['Kalau terlambat', a.allowLate ? 'Masih diterima' : 'Tidak diterima'] : null,
          ]}
        />
      )}
      <div className="ins">
        <Prose text={a.instructions} />
      </div>
      <Media blocks={a.media} />
      {writing ? (
        <form className="frm" id={formId} onSubmit={submit}>
          <div>
            <label htmlFor={`${formId}t`}>Jawabanmu</label>
            <textarea id={`${formId}t`} ref={field} rows={5} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} />
            <Writer tools={['formula', 'image', 'link']} media={media} onMedia={setMedia} field={getField} max={5} captions={false} />
          </div>
        </form>
      ) : sent ? (
        <>
          <h3>Jawabanmu</h3>
          <div className="jwbn">
            <SentAnswer body={sent.body} links={sent.links} />
          </div>
          {sent.at && (
            <small className="p">
              Terkirim {whenInside(sent.at)}
              {sent.late ? ', terlambat' : ''}
            </small>
          )}
        </>
      ) : (
        <p className="p">Waktunya sudah lewat dan tugas ini tidak menerima jawaban terlambat. Kalau ada alasannya, tulis ke gurumu lewat Pesan.</p>
      )}
    </SheetFrame>
  );
};

const ActivitySheet: FC<{ id: string }> = ({ id }) => {
  const { activities, classes } = useRoom();
  const g = activities.find((x) => x.id === id);
  const k = classes.find((x) => x.id === g?.classId);
  if (!g || !k) return <SheetFrame title="Kegiatan">Kegiatan ini sudah dihapus.</SheetFrame>;
  return (
    <SheetFrame title={g.title}>
      <Facts items={[['Jenis', ACTIVITY[g.kind]], ['Kapan', when(g.at)], ['Kelas', `${k.subject} ${k.name}`]]} />
      <p className="ins">{g.note || 'Tanpa catatan.'}</p>
    </SheetFrame>
  );
};

const PlanSheet: FC<{ id: string }> = ({ id }) => {
  const { plan, materials } = useRoom();
  const { act, busy } = useAct();
  const { close } = useSheet();
  const router = useRouter();
  const p = plan.find((x) => x.id === id);
  if (!p) return <SheetFrame title="Rencana">Rencana ini sudah dihapus.</SheetFrame>;
  const m = materials.find((x) => x.id === p.materialId);
  return (
    <SheetFrame
      title={<Line>{m?.title ?? p.title}</Line>}
      footer={
        <div className="br2">
          {m ? (
            <button type="button" className="btn" onClick={() => router.push(`/materi/${m.id}`)}>
              Baca sekarang
            </button>
          ) : (
            <button type="button" className="btn" disabled={busy} onClick={async () => (await act('plan.update', { id, done: !p.done })) && close()}>
              {p.done ? 'Belum selesai' : 'Sudah selesai'}
            </button>
          )}
          <button type="button" className="btn l" disabled={busy} onClick={async () => (await act('plan.remove', { id })) && close()}>
            Hapus
          </button>
        </div>
      }>
      <p className="p">Rencanamu untuk {dayInside(p.day)}.</p>
    </SheetFrame>
  );
};

export const AddPlan: FC<{ day: string }> = ({ day }) => {
  const { materials } = useRoom();
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const id = useId();
  const choices = materials.filter((m) => m.status === 'published' && readShare(m) < 1).slice(0, 8);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const m = materials.find((x) => x.id === picked);
    if (!title.trim() && !m) return toast('Tulis rencanamu atau pilih satu materi.');
    if (!(await act('plan.add', title.trim() ? { day, title } : { day, title: m!.title.slice(0, 120), materialId: m!.id }))) return;
    close();
    toast(`Tersimpan untuk ${dayInside(day)}.`);
  };
  return (
    <SheetFrame
      title={`Rencana untuk ${dayInside(day)}`}
      footer={
        <button className="btn" form={id} disabled={busy}>
          Taruh di mingguku
        </button>
      }>
      <form className="frm" id={id} onSubmit={save}>
        <div>
          <label htmlFor={`${id}t`}>Mau belajar apa?</label>
          <input type="text" id={`${id}t`} maxLength={120} placeholder="Misalnya ulangi catatan bab 3" autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        {choices.length > 0 && (
          <fieldset>
            <legend>Atau pilih materi</legend>
            <div className="plm">
              {choices.map((m) => (
                <label key={m.id} style={tint(materialColor(m))}>
                  <input type="radio" name="material" checked={picked === m.id} onChange={() => setPicked(m.id)} />
                  <Board spec={coverOf(m)} color="polos" cell={[3.8, 3.8]} dotsOnly still />
                  <span>
                    <Line>{m.title}</Line>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </form>
    </SheetFrame>
  );
};

/** Looks a class code up while it is being typed. Codes have 6, 8 or 10 letters. */
export function useJoin() {
  const [code, setCode] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    if (code.length < 6) return setAsked('');
    const timer = setTimeout(() => setAsked(code), 280);
    return () => clearTimeout(timer);
  }, [code]);
  const { data, error } = useView(asked.length >= 6 ? 'class.preview' : null, { code: asked }, 0);
  const settled = asked === code && !!data;
  const found: JoinPreview | null = settled ? (data.found ?? null) : null;
  const state: CodeState = found ? (found.joined ? 'known' : 'ok') : settled && code.length >= 8 ? 'wrong' : 'typing';
  const hint = found
    ? found.joined
      ? `Kamu sudah ada di ${found.subject} ${found.name}.`
      : `${found.subject} ${found.name}, bersama ${found.teacher}.`
    : error && asked === code
      ? 'Belum bisa memeriksa kodenya. Tunggu sebentar, lalu ketik ulang.'
      : settled && code.length >= 6
        ? code.length >= 8
          ? 'Kode itu tidak ditemukan. Cek lagi hurufnya, atau tanya gurumu.'
          : 'Belum cocok. Kalau kodenya lebih panjang, lanjutkan mengetik.'
        : 'Kodenya dari gurumu, biasanya ditulis di papan.';
  return { code, setCode, found, state, hint };
}
export type Join = ReturnType<typeof useJoin>;
export const JoinForm: FC<{ join: Join; autoFocus?: boolean }> = ({ join, autoFocus }) => {
  const { act, busy } = useAct();
  const { toast, close } = useSheet();
  const router = useRouter();
  const { code, setCode, found, state, hint } = join;
  const hintId = useId();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!found) return;
    if (!found.joined && !(await act('class.join', { code }))) return;
    close();
    router.push(`/kelas/${found.id}`);
    if (!found.joined) toast(`Kamu sudah masuk ke ${found.subject} ${found.name}.`);
  };
  return (
    <form className={`kf ${codeClass(state)}`} onSubmit={submit}>
      <CodeInput size={8} value={code} state={state} onChange={setCode} label="Kode kelas" hintId={hintId} autoFocus={autoFocus} />
      <div className="kfb">
        <p id={hintId} role="status">
          {hint}
        </p>
        <button className="btn" disabled={!found || busy}>
          {found?.joined ? 'Buka kelasnya' : busy ? 'Masuk' : 'Gabung'}
        </button>
      </div>
    </form>
  );
};
export const JoinSheet: FC = () => {
  const join = useJoin();
  return (
    <SheetFrame title="Tambah kelas">
      <JoinForm join={join} autoFocus />
    </SheetFrame>
  );
};

export const ClassInfo: FC<{ id: string }> = ({ id }) => {
  const { classes } = useRoom();
  const { act } = useAct();
  const { open, toast } = useSheet();
  const router = useRouter();
  const k = classes.find((x) => x.id === id);
  if (!k) return null;
  const name = `${k.subject} ${k.name}`;
  return (
    <SheetFrame
      title={name}
      footer={
        <div className="br2">
          <Link className="btn" href={`/pesan?dengan=${k.teacher.id}`}>
            Kirim pesan ke guru
          </Link>
          <button
            type="button"
            className="btn l"
            onClick={() =>
              open(
                <Ask
                  title={`Keluar dari ${name}?`}
                  confirm="Keluar dari kelas"
                  danger
                  onConfirm={async () => {
                    if (!(await act('class.leave', { classId: id }))) return;
                    router.push('/kelas');
                    toast(`Kamu keluar dari ${name}.`);
                  }}>
                  <p>Tugas dan nilaimu di kelas ini tidak terlihat lagi. Kamu perlu kode dari gurumu untuk masuk lagi, dan nilaimu kembali seperti semula.</p>
                </Ask>,
                'kcl',
              )
            }>
            Keluar dari kelas
          </button>
        </div>
      }>
      <Facts items={[['Guru', k.teacher.name], ['Teman sekelas', `${k.students} siswa`], ['Materi', `${k.materialIds.length} bacaan`]]} />
    </SheetFrame>
  );
};

const STEPS: Array<[board: string, color: string, title: string, body: string]> = [
  ['MOL7K2', 'ungu', 'Masuk pakai kode', 'Gurumu menulis enam huruf atau angka di papan saat ujian dibuka. Ketik di halaman ini, lalu tekan Lanjut.'],
  ['3', 'merah', 'Tetap di layar ujian', 'Ujian bisa memenuhi layar. Pindah tab atau keluar dari layar penuh akan dihitung, dan batasnya diatur gurumu. Lewat dari itu, jawabanmu terkirim sendiri.'],
  ['A B C', 'malam', 'Kerjakan dengan caramu', 'Tandai soal yang mau dicek lagi, singkirkan pilihan yang pasti salah, dan buka kalkulator kalau gurumu menyediakannya.'],
  ['5/5', 'biru', 'Jawabanmu aman', 'Setiap jawaban langsung tersimpan, juga saat internet putus. Setelah dikirim, tunggu gurumu membuka hasilnya. Kamu dikabari di Beranda.'],
];
export const ExamHowTo: FC = () => {
  const { close } = useSheet();
  const [at, setAt] = useState(0);
  const [board, color, title, body] = STEPS[at];
  return (
    <SheetFrame
      title="Cara kerja ujian"
      footer={
        <div id="cuk">
          <ol className="cuo" aria-hidden="true">
            {STEPS.map((s, i) => (
              <li key={s[2]} className={`o ${i < at ? 'ok' : i === at ? 'ini' : ''}`} />
            ))}
          </ol>
          <div className="br2">
            {at > 0 && (
              <button type="button" className="btn l" onClick={() => setAt(at - 1)}>
                Kembali
              </button>
            )}
            <button type="button" className="btn" onClick={() => (at < STEPS.length - 1 ? setAt(at + 1) : close())}>
              {at < STEPS.length - 1 ? 'Lanjut' : 'Mengerti'}
            </button>
          </div>
        </div>
      }>
      <div className="cuj" style={tint(color)}>
        <Board spec={text(board)} color={color} cell={[8, 6]} quick />
        <div id="cui" aria-live="polite">
          <p className="p">
            Langkah {at + 1} dari {STEPS.length}
          </p>
          <h3>{title}</h3>
          <p>{body}</p>
        </div>
      </div>
    </SheetFrame>
  );
};
const ExamInfo: FC<{ id: string }> = ({ id }) => {
  const { exams, classes } = useRoom();
  const { close } = useSheet();
  const e = exams.find((x) => x.id === id);
  const k = classes.find((x) => x.id === e?.classId);
  if (!e || !k) return null;
  return (
    <SheetFrame
      title={<Line>{e.title}</Line>}
      footer={
        <button type="button" className="btn" onClick={close}>
          Mengerti
        </button>
      }>
      <p>
        {k.subject}, bersama {k.teacher.name}.
      </p>
      <p>
        {e.opensAt ? `Dibuka ${whenInside(e.opensAt)}, waktunya` : 'Waktunya'} {e.minutes} menit. Kodenya diberikan saat ujian dibuka.
      </p>
    </SheetFrame>
  );
};

/** Opens whatever an agenda item, a grade or a notice points to. */
export function useTarget() {
  const { open } = useSheet();
  const router = useRouter();
  return useCallback(
    (target: Target) => {
      if ('href' in target) return router.push(target.href);
      const { id } = target;
      if (target.sheet === 'assignment') open(<AssignmentSheet id={id} />);
      else if (target.sheet === 'activity') open(<ActivitySheet id={id} />, 'kcl');
      else if (target.sheet === 'plan') open(<PlanSheet id={id} />, 'kcl');
      else open(<ExamInfo id={id} />, 'kcl');
    },
    [open, router],
  );
}
