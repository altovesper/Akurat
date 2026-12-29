'use client';

import { useRouter } from 'next/navigation';
import { FC, FormEvent, ReactNode, useId, useRef, useState } from 'react';
import { Board, text } from '../board/Board';
import { COLORS, shade, tint } from '../board/palette';
import { refreshRoom, useAct, useRoom, useUpload } from '../data';
import { ACTIVITY, activeClasses, byId, type Target } from '../lookup';
import { addDays, dayInside, dayKey, dayNumber, inputClock, moment, monday, shortDay, today, whenInside } from '../time';
import type { Block, Klass, Material } from '../types';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { classColor, coverOf, materialColor, useCopy } from '../ui/kit';
import { WORD, classCover } from '../ui/covers';
import { CoverStock } from '../ui/CoverStock';
import { Icon } from '../ui/icons';
import { Line } from '../ui/rich';
import { Writer } from '../ui/Writer';
import { LEVELS, topicBoard } from '../student/Practice';

export const className = (k: Pick<Klass, 'subject' | 'name'>) => (k.name.toLowerCase().startsWith(k.subject.toLowerCase()) ? k.name : `${k.subject} ${k.name}`);

export const ColorPicker: FC<{ value: string; onChange: (color: string) => void }> = ({ value, onChange }) => {
  const group = useId();
  const own = value.startsWith('#');
  return (
    <fieldset>
      <legend>Warna</legend>
      <div className="wrn">
        {COLORS.map(([key, name]) => (
          <label key={key}>
            <input type="radio" name={group} checked={value === key} onChange={() => onChange(key)} aria-label={name} />
            <i style={{ background: shade(key).ground }} />
          </label>
        ))}
        <label className="wsd" title="Warna sendiri">
          <input type="color" value={own ? value : '#0a7a55'} onChange={(e) => onChange(e.target.value)} aria-label="Warna sendiri" />
          <i className={own ? 'on' : ''} style={own ? { background: value } : undefined}>
            <Icon name="color" />
          </i>
        </label>
      </div>
    </fieldset>
  );
};

export interface ClassDraft {
  subject: string;
  name: string;
  color: string;
  cover: string;
}
/** The board above, or beside, the form follows what is typed. */
export const ClassFields: FC<{ draft: ClassDraft; onChange: (draft: ClassDraft) => void; onSubmit: () => void; id: string }> = ({ draft, onChange, onSubmit, id }) => (
  <form
    className="frm"
    id={id}
    onSubmit={(e) => {
      e.preventDefault();
      onSubmit();
    }}>
    <div className="dr">
      <div>
        <label htmlFor={`${id}s`}>Mata pelajaran</label>
        <input id={`${id}s`} type="text" maxLength={60} value={draft.subject} placeholder="Kimia" onChange={(e) => onChange({ ...draft, subject: e.target.value })} />
      </div>
      <div>
        <label htmlFor={`${id}n`}>Nama kelas</label>
        <input id={`${id}n`} type="text" maxLength={60} value={draft.name} placeholder="XI IPA 3" onChange={(e) => onChange({ ...draft, name: e.target.value })} />
      </div>
    </div>
    <fieldset>
      <legend>Gambar depan</legend>
      <CoverStock about={`${draft.subject} ${draft.name}`} value={draft.cover} onPick={(c) => onChange({ ...draft, cover: c.id, color: c.color })}>
        <OwnCover onPick={(url) => onChange({ ...draft, cover: url })} />
        <button type="button" className="lk" aria-pressed={draft.cover === WORD} onClick={() => onChange({ ...draft, cover: WORD })}>
          Pakai tulisan saja
        </button>
      </CoverStock>
    </fieldset>
    <ColorPicker value={draft.color} onChange={(color) => onChange({ ...draft, color })} />
  </form>
);
const OwnCover: FC<{ onPick: (url: string) => void }> = ({ onPick }) => {
  const field = useId();
  const upload = useUpload();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        className="sr"
        type="file"
        id={field}
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          void upload(file)
            .then((url) => url && onPick(url))
            .finally(() => setBusy(false));
        }}
      />
      <label className="lk" htmlFor={field}>
        {busy ? 'Mengunggah…' : 'Unggah gambar sendiri'}
      </label>
    </>
  );
};
export function useClassForm(k?: Klass) {
  const { act, busy } = useAct();
  const { toast, close } = useSheet();
  const router = useRouter();
  const [draft, setDraft] = useState<ClassDraft>({ subject: k?.subject ?? 'Kimia', name: k?.name ?? '', color: k ? classColor(k) : 'biru', cover: k?.cover ?? '' });
  const save = async () => {
    if (!draft.subject.trim() || !draft.name.trim()) return toast('Isi mata pelajaran dan nama kelasnya.');
    const result = await act('class.save', { id: k?.id, ...draft });
    if (!result) return;
    close();
    if (!k) router.push(`/teacher/kelas/${result.classId}`);
    toast(k ? 'Perubahan disimpan.' : 'Kelas dibuat. Bagikan kodenya ke siswa.');
  };
  return { draft, setDraft, save, busy };
}

export const ClassSheet: FC<{ id?: string }> = ({ id }) => {
  const room = useRoom();
  const k = room.classes.find((x) => x.id === id);
  const { draft, setDraft, save, busy } = useClassForm(k);
  const { act } = useAct();
  const { toast, close } = useSheet();
  const archive = async () => {
    if (!(await act('class.archive', { classId: k!.id, archived: !k!.archived }))) return;
    close();
    toast(k!.archived ? `${className(k!)} aktif lagi.` : `${className(k!)} diarsipkan.`);
  };
  return (
    <SheetFrame
      title={k ? className(k) : 'Tambah kelas'}
      footer={
        <div className="br2">
          <button className="btn" form="class-form" disabled={busy}>
            {k ? 'Simpan' : 'Buat kelas'}
          </button>
          {k && (
            <button type="button" className="btn l" onClick={() => void archive()}>
              {k.archived ? 'Aktifkan lagi' : 'Arsipkan'}
            </button>
          )}
        </div>
      }>
      <div className="klp" style={tint(draft.color)}>
        <Board spec={classCover(draft)} color={draft.color} cell={[6.5, 5]} quick />
      </div>
      <ClassFields id="class-form" draft={draft} onChange={setDraft} onSubmit={() => void save()} />
      {k && !k.archived && (
        <>
          <h3>Arsipkan kelas</h3>
          <p className="p">Kelasnya pindah ke daftar selesai di halaman siswa. Semua nilainya tetap tersimpan, dan kamu bisa mengaktifkannya kapan saja.</p>
        </>
      )}
    </SheetFrame>
  );
};
/** The first class is made right on the page. */
export const FirstClass: FC<{ title: string; children: ReactNode }> = ({ title, children }) => {
  const { draft, setDraft, save, busy } = useClassForm();
  return (
    <section className="sbt grb" style={tint(draft.color)}>
      <Board spec={classCover(draft)} color={draft.color} cell={[8, 6]} quick />
      <div className="grf">
        <h1>{title}</h1>
        <p className="p">{children}</p>
        <ClassFields id="first-class" draft={draft} onChange={setDraft} onSubmit={() => void save()} />
        <button className="btn bsr" form="first-class" disabled={busy}>
          Buat kelas pertama
        </button>
      </div>
    </section>
  );
};

export const CodeSheet: FC<{ title: string; code: string; color: string; children: ReactNode }> = ({ title, code, color, children }) => {
  const copy = useCopy();
  return (
    <SheetFrame
      title={title}
      footer={
        <button type="button" className="btn l" onClick={() => copy(code, `Kode ${code} tersalin.`)}>
          <Icon name="copy" />
          Salin kode
        </button>
      }>
      <div className="klp bsk" style={tint(color)}>
        <span className="sr">Kode {code}</span>
        <Board spec={text(code)} color={color} cell={[9, 5]} />
      </div>
      <p className="p">{children}</p>
    </SheetFrame>
  );
};
export const ClassCode: FC<{ klass: Klass; title: string; children: ReactNode }> = ({ klass: k, title, children }) => {
  const copy = useCopy();
  const { open } = useSheet();
  const color = classColor(k);
  const code = k.code ?? '';
  return (
    <section className="kdg" style={tint(color)}>
      <Board spec={text(code)} color={color} cell={[8.5, 5]} />
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
        <div className="br2">
          <button type="button" className="btn ptk" onClick={() => copy(code, `Kode ${code} tersalin.`)}>
            <Icon name="copy" />
            Salin {code}
          </button>
          <button type="button" className="btn grs" onClick={() => open(<BigCode klass={k} />, 'lbr')}>
            <Icon name="screen" />
            Tampilkan besar
          </button>
        </div>
      </div>
    </section>
  );
};
export const BigCode: FC<{ klass: Klass }> = ({ klass: k }) => (
  <CodeSheet title={className(k)} code={k.code ?? ''} color={classColor(k)}>
    Buka AKURAT, pilih Kelas, tekan Tambah, lalu ketik kode ini.
  </CodeSheet>
);

export const ClassPicker: FC<{ value: string[]; onChange: (ids: string[]) => void; label?: string }> = ({ value, onChange, label = 'Untuk kelas' }) => {
  const classes = activeClasses(useRoom());
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="pkl">
        {classes.map((k) => (
          <label key={k.id} style={tint(classColor(k))}>
            <input type="checkbox" checked={value.includes(k.id)} onChange={(e) => onChange(e.target.checked ? [...value, k.id] : value.filter((x) => x !== k.id))} />
            <span>{className(k)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
/** Day and clock with the phone's own pickers. */
export const DayTime: FC<{ day: string; time: string; onChange: (day: string, time: string) => void; dayLabel?: string; timeLabel?: string; optional?: boolean }> = ({ day, time, onChange, dayLabel = 'Hari', timeLabel = 'Jam', optional }) => {
  const id = useId();
  return (
    <div className="dr">
      <div>
        <label htmlFor={`${id}d`}>{dayLabel}</label>
        <input id={`${id}d`} type="date" required={!optional} value={day} onChange={(e) => onChange(e.target.value, time)} />
      </div>
      <div>
        <label htmlFor={`${id}t`}>{timeLabel}</label>
        <input id={`${id}t`} type="time" required={!optional} value={time} onChange={(e) => onChange(day, e.target.value)} />
      </div>
    </div>
  );
};

const useClasses = (klass?: string) => {
  const classes = activeClasses(useRoom());
  return useState<string[]>(() => (klass ? [klass] : classes.slice(0, 1).map((k) => k.id)));
};
const useNames = () => {
  const classes = byId(useRoom().classes);
  return (ids: string[]) => ids.map((id) => classes.get(id)?.name).filter(Boolean).join(', ');
};
export interface Slot {
  day?: string;
  klass?: string;
}

export const AssignmentForm: FC<Slot & { id?: string }> = ({ id, day, klass }) => {
  const room = useRoom();
  const router = useRouter();
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const names = useNames();
  const old = room.assignments.find((a) => a.id === id);
  const [classes, setClasses] = useClasses(klass);
  const [title, setTitle] = useState(old?.title ?? '');
  const [instructions, setInstructions] = useState(old?.instructions ?? '');
  const [media, setMedia] = useState<Block[]>(old?.media ?? []);
  const [due, setDue] = useState(() => (old ? (old.dueAt ? [dayKey(old.dueAt), inputClock(old.dueAt)] : ['', '']) : [day ?? addDays(today(), 2), '07:00']));
  const [max, setMax] = useState(String(old?.maxScore ?? 100));
  const [late, setLate] = useState(old?.allowLate ?? true);
  const field = useRef<HTMLTextAreaElement>(null);
  const save = async (draft: boolean) => {
    if (!title.trim()) return toast('Judulnya masih kosong.');
    if (!old && !classes.length) return toast('Pilih paling sedikit satu kelas.');
    const done = await act('assignment.save', {
      id, classIds: old ? [old.classId] : classes, title, instructions, media, dueAt: due[0] ? moment(due[0], due[1]) : null, maxScore: Number(max) || 100, allowLate: late, status: draft ? 'draft' : 'published',
    });
    if (!done) return;
    close();
    toast(draft ? 'Tersimpan sebagai draf. Siswa belum melihatnya.' : old && old.status === 'published' ? 'Perubahan disimpan.' : `${title.trim()} dibagikan ke ${names(old ? [old.classId] : classes)}.`);
  };
  const remove = () =>
    open(
      <Ask
        title="Hapus tugas ini?"
        confirm="Hapus tugas"
        danger
        onConfirm={async () => {
          if (!(await act('assignment.remove', { id }))) return;
          close();
          router.push(`/teacher/kelas/${old!.classId}`);
          toast('Tugas dihapus.');
        }}>
        <p>{old!.submitted ? `${old!.submitted} jawaban dan nilainya ikut hilang dari halamanmu dan halaman siswa.` : 'Belum ada siswa yang mengumpulkan, jadi tidak ada jawaban yang hilang.'}</p>
      </Ask>,
      'kcl',
    );
  return (
    <SheetFrame
      title={old ? 'Atur tugas' : 'Tugas baru'}
      footer={
        <div className="br2">
          <button className="btn" form="assignment-form" disabled={busy}>
            {old?.status === 'published' ? 'Simpan' : 'Bagikan ke kelas'}
          </button>
          {old?.status !== 'published' && (
            <button type="button" className="btn l" disabled={busy} onClick={() => void save(true)}>
              Simpan draf
            </button>
          )}
          {old && (
            <button type="button" className="btn l" onClick={remove}>
              Hapus tugas
            </button>
          )}
        </div>
      }>
      <form
        className="frm"
        id="assignment-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}>
        <div>
          <label htmlFor="as-title">Judul</label>
          <input id="as-title" type="text" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Misalnya LKS halaman 45" />
        </div>
        {!old && <ClassPicker value={classes} onChange={setClasses} />}
        <div>
          <label htmlFor="as-text">Perintahnya</label>
          <textarea ref={field} id="as-text" rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          <Writer media={media} onMedia={setMedia} field={() => field.current} />
        </div>
        <DayTime dayLabel="Dikumpulkan paling lambat" day={due[0]} time={due[1]} optional onChange={(d, t) => setDue([d, t || (d ? '23:59' : '')])} />
        <div className="dr">
          <div>
            <label htmlFor="as-max">Nilai penuh</label>
            <input id="as-max" type="number" inputMode="numeric" min={1} max={1000} value={max} onChange={(e) => setMax(e.target.value)} />
          </div>
          <label className="sak ltm">
            <input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> Terima jawaban yang terlambat
          </label>
        </div>
      </form>
    </SheetFrame>
  );
};

export const PracticeForm: FC<Slot & { topicId?: string }> = ({ day, klass, topicId }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const names = useNames();
  const topics = room.topics.filter((t) => t.practice.some(Boolean));
  const [classes, setClasses] = useClasses(klass);
  const [topic, setTopic] = useState(topics.some((t) => t.id === topicId) ? topicId! : topics[0]?.id ?? '');
  const chosen = topics.find((t) => t.id === topic);
  const [level, setLevel] = useState(1);
  const [until, setUntil] = useState(day ?? addDays(today(), 2));
  const has = (l: number) => (chosen?.practice[l - 1] ?? 0) > 0;
  const right = has(level) ? level : [1, 2, 3].find(has) ?? 1;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!classes.length) return toast('Pilih paling sedikit satu kelas.');
    if (!chosen) return toast('Belum ada soal latihan. Buat soalnya dulu.');
    if (!(await act('activity.save', { classIds: classes, kind: 'practice', title: `Latihan ${chosen.name}`.slice(0, 120), topicId: topic, level: right, at: moment(until, '23:59') }))) return;
    close();
    toast(`${chosen.practice[right - 1]} soal dibagikan ke ${names(classes)}.`);
  };
  return (
    <SheetFrame
      title="Latihan baru"
      footer={
        <button className="btn" form="practice-form" disabled={busy}>
          Bagikan ke kelas
        </button>
      }>
      <form className="frm" id="practice-form" onSubmit={(e) => void save(e)}>
        <ClassPicker value={classes} onChange={setClasses} />
        <fieldset>
          <legend>Soalnya tentang</legend>
          <div className="plm">
            {topics.map((t) => (
              <label key={t.id} style={tint(topicColor(room.materials, t.id))}>
                <input type="radio" name="topic" checked={topic === t.id} onChange={() => setTopic(t.id)} />
                <Board spec={topicBoard(room, t)} color={`${topicColor(room.materials, t.id)}-m`} cell={[5, 4]} still />
                <span>
                  {t.name}
                  <small>{t.practice.reduce((a, b) => a + b, 0)} soal</small>
                </span>
              </label>
            ))}
            {!topics.length && <p className="p">Belum ada soal latihan. Buat soalnya dulu di halaman Soal.</p>}
          </div>
        </fieldset>
        <div className="dr">
          <div>
            <label htmlFor="pr-level">Tingkat</label>
            <select id="pr-level" value={right} onChange={(e) => setLevel(Number(e.target.value))}>
              {LEVELS.map((name, i) => (
                <option key={name} value={i + 1} disabled={!has(i + 1)}>
                  {name}, {chosen?.practice[i] ?? 0} soal
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pr-day">Selesai sebelum</label>
            <input id="pr-day" type="date" required min={today()} value={until} onChange={(e) => setUntil(e.target.value)} />
          </div>
        </div>
      </form>
    </SheetFrame>
  );
};
export const topicColor = (materials: Material[], topicId: string) => {
  const m = materials.find((x) => x.topicId === topicId);
  return m ? materialColor(m) : materialColor({ topicId, color: '' });
};

/** Pictures with a tick box, for picking several materials at once. */
export const MaterialPicker: FC<{ value: string[]; onChange: (ids: string[]) => void }> = ({ value, onChange }) => {
  const list = useRoom().materials.filter((m) => m.status === 'published');
  return (
    <div className="plm">
      {list.map((m) => (
        <label key={m.id} style={tint(materialColor(m))}>
          <input type="checkbox" checked={value.includes(m.id)} onChange={(e) => onChange(e.target.checked ? [...value, m.id] : value.filter((x) => x !== m.id))} />
          <Board spec={coverOf(m)} color={`${materialColor(m)}-m`} cell={[5, 4]} still />
          <span>
            <Line>{m.title}</Line>
            <small>{m.topic}</small>
          </span>
        </label>
      ))}
      {!list.length && <p className="p">Belum ada materi yang terbit.</p>}
    </div>
  );
};
export const ShareForm: FC<Slot> = ({ day, klass }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const names = useNames();
  const [classes, setClasses] = useClasses(klass);
  const [materials, setMaterials] = useState<string[]>([]);
  const [until, setUntil] = useState(day ?? '');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!classes.length) return toast('Pilih paling sedikit satu kelas.');
    if (!materials.length) return toast('Pilih paling sedikit satu materi.');
    for (const id of classes) {
      const now = room.classes.find((k) => k.id === id)!.materialIds;
      if (!(await act('class.materials', { classId: id, materialIds: Array.from(new Set([...now, ...materials])) }, { refresh: false }))) return;
    }
    if (until)
      for (const id of materials) {
        const m = room.materials.find((x) => x.id === id)!;
        if (!(await act('activity.save', { classIds: classes, kind: 'reading', title: m.title.slice(0, 120), materialId: id, at: moment(until, '23:59') }, { refresh: false }))) return;
      }
    await refreshRoom();
    close();
    toast(`${materials.length} materi dibagikan ke ${names(classes)}.`);
  };
  return (
    <SheetFrame
      title="Bagikan materi"
      footer={
        <button className="btn" form="share-form" disabled={busy}>
          Bagikan ke kelas
        </button>
      }>
      <form className="frm" id="share-form" onSubmit={(e) => void save(e)}>
        <ClassPicker value={classes} onChange={setClasses} />
        <fieldset>
          <legend>Materi</legend>
          <MaterialPicker value={materials} onChange={setMaterials} />
        </fieldset>
        <div>
          <label htmlFor="sh-day">Dibaca sebelum, boleh kosong</label>
          <input id="sh-day" type="date" min={today()} value={until} onChange={(e) => setUntil(e.target.value)} />
          <small>Kalau diisi, bacaannya juga muncul di minggu siswa.</small>
        </div>
      </form>
    </SheetFrame>
  );
};
export const ClassMaterials: FC<{ id: string }> = ({ id }) => {
  const k = useRoom().classes.find((x) => x.id === id)!;
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const [picked, setPicked] = useState(k.materialIds);
  return (
    <SheetFrame
      title={`Materi ${className(k)}`}
      footer={
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            if (!(await act('class.materials', { classId: id, materialIds: picked }))) return;
            close();
            toast('Materi kelas diperbarui.');
          }}>
          Simpan
        </button>
      }>
      <MaterialPicker value={picked} onChange={setPicked} />
    </SheetFrame>
  );
};

const KINDS = ['practicum', 'presentation', 'other'] as const;
export const ActivityForm: FC<Slot & { id?: string }> = ({ id, day, klass }) => {
  const old = useRoom().activities.find((g) => g.id === id);
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const [classes, setClasses] = useClasses(old?.classId ?? klass);
  const [title, setTitle] = useState(old?.title ?? '');
  const [note, setNote] = useState(old?.note ?? '');
  const [kind, setKind] = useState<string>(old && old.kind !== 'practice' && old.kind !== 'reading' ? old.kind : 'practicum');
  const [at, setAt] = useState(() => (old ? [dayKey(old.at), inputClock(old.at)] : [day ?? addDays(today(), 2), '09:15']));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return toast('Tulis dulu nama kegiatannya.');
    if (!classes.length) return toast('Pilih paling sedikit satu kelas.');
    if (!(await act('activity.save', { id, classIds: old ? [old.classId] : classes, kind, title, note, at: moment(at[0], at[1]) }))) return;
    close();
    toast(old ? 'Perubahan disimpan.' : `${title.trim()} ada di ${dayInside(at[0])}.`);
  };
  return (
    <SheetFrame
      title={old ? 'Ubah kegiatan' : 'Kegiatan baru'}
      footer={
        <button className="btn" form="activity-form" disabled={busy}>
          {old ? 'Simpan' : 'Taruh di harinya'}
        </button>
      }>
      <form className="frm" id="activity-form" onSubmit={(e) => void save(e)}>
        <div>
          <label htmlFor="ac-title">Nama kegiatan</label>
          <input id="ac-title" type="text" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Misalnya praktikum titrasi" />
        </div>
        <fieldset>
          <legend>Jenisnya</legend>
          <div className="srg">
            {KINDS.map((x) => (
              <button key={x} type="button" aria-pressed={kind === x} onClick={() => setKind(x)}>
                {ACTIVITY[x]}
              </button>
            ))}
          </div>
        </fieldset>
        {!old && <ClassPicker value={classes} onChange={setClasses} />}
        <DayTime day={at[0]} time={at[1]} onChange={(d, t) => setAt([d, t])} />
        <div>
          <label htmlFor="ac-note">Catatan untuk siswa</label>
          <input id="ac-note" type="text" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tempat dan yang perlu dibawa" />
        </div>
      </form>
    </SheetFrame>
  );
};

/** Two weeks to tap, for people who do not drag. */
export const MoveSheet: FC<{ kind: 'activity' | 'assignment'; id: string }> = ({ kind, id }) => {
  const room = useRoom();
  const move = useMove();
  const { close } = useSheet();
  const item = kind === 'activity' ? room.activities.find((x) => x.id === id) : room.assignments.find((x) => x.id === id);
  const at = item && ('at' in item ? item.at : item.dueAt);
  if (!item || !at) return null;
  const first = monday(today());
  return (
    <SheetFrame title="Pindah hari">
      <p className="p">
        {item.title}, sekarang {whenInside(at, false)}.
      </p>
      <div className="phr">
        {Array.from({ length: 14 }, (_, i) => addDays(first, i)).map((day) => (
          <button
            key={day}
            type="button"
            disabled={day < today()}
            aria-current={day === dayKey(at) ? 'true' : undefined}
            onClick={async () => {
              close();
              await move({ kind, id }, day);
            }}>
            <small>{shortDay(day)}</small>
            <b>{dayNumber(day)}</b>
          </button>
        ))}
      </div>
    </SheetFrame>
  );
};
/** Moves something to another day and keeps its clock. */
export function useMove() {
  const room = useRoom();
  const { act } = useAct();
  const { toast } = useSheet();
  return async (item: { kind: 'activity' | 'assignment'; id: string }, day: string) => {
    const a = room.assignments.find((x) => x.id === item.id);
    const g = room.activities.find((x) => x.id === item.id);
    const from = item.kind === 'activity' ? g?.at : a?.dueAt;
    if (!from || dayKey(from) === day) return;
    const put = (at: string) =>
      item.kind === 'activity'
        ? act('activity.move', { id: item.id, at })
        : act('assignment.save', { id: a!.id, classIds: [a!.classId], title: a!.title, instructions: a!.instructions, media: a!.media, dueAt: at, maxScore: a!.maxScore, allowLate: a!.allowLate, status: a!.status });
    if (await put(moment(day, inputClock(from)))) toast(`${(a ?? g)!.title} pindah ke ${dayInside(day)}.`, { label: 'Batalkan', run: () => void put(from) });
  };
}

export const ActivitySheet: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const { act } = useAct();
  const { open, close, toast } = useSheet();
  const g = room.activities.find((x) => x.id === id);
  if (!g) return null;
  const k = room.classes.find((x) => x.id === g.classId);
  const topic = room.topics.find((t) => t.id === g.topicId);
  const own = g.kind !== 'practice' && g.kind !== 'reading';
  return (
    <SheetFrame
      title={g.title}
      footer={
        <div className="br2">
          {own && (
            <button type="button" className="btn" onClick={() => open(<ActivityForm id={id} />, '')}>
              Ubah
            </button>
          )}
          <button type="button" className="btn l" onClick={() => open(<MoveSheet kind="activity" id={id} />, 'sdg')}>
            Pindah hari
          </button>
          <button
            type="button"
            className="btn l"
            onClick={async () => {
              if (!(await act('activity.remove', { id }))) return;
              close();
              toast(own ? 'Kegiatan dihapus.' : 'Ditarik dari kelas.');
            }}>
            {own ? 'Hapus' : 'Tarik dari kelas'}
          </button>
        </div>
      }>
      <p className="p">
        {ACTIVITY[g.kind]} {k ? className(k) : ''}, {whenInside(g.at, own)}.
      </p>
      {topic && g.level && (
        <p>
          {topic.practice[g.level - 1]} soal {topic.name}, tingkat {LEVELS[g.level - 1].toLowerCase()}.
        </p>
      )}
      {g.note && <p>{g.note}</p>}
    </SheetFrame>
  );
};
/** Opens whatever stands on the teacher's week. */
export function useTeacherTarget() {
  const router = useRouter();
  const { open } = useSheet();
  return (target: Target) => {
    if ('href' in target) router.push(target.href);
    else if (target.sheet === 'activity') open(<ActivitySheet id={target.id} />, 'sdg');
  };
}
