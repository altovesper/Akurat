'use client';

import Link from 'next/link';
import { FC, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { ClassChat } from '../chat/ClassChat';
import { useAct, useRoom, useView } from '../data';
import { ACTIVITY, activeClasses, byId, phase, type Target } from '../lookup';
import { Page } from '../shell/Page';
import { clock, dayKey, dayNumber, isPast, shortDate, shortDay, when } from '../time';
import type { Assignment, ClassDetail, Exam, Klass, Student } from '../types';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { AddButton, Avatar, Back, Empty, Filter, Head, MaterialTile, NumberTile, Row, SearchBox, Section, Tabs, TileGrid, classColor, downloadCsv, rowsOf, useCopy, useNow, usePages, usePhone } from '../ui/kit';
import { classCover } from '../ui/covers';
import { Icon } from '../ui/icons';
import { Line } from '../ui/rich';
import { ClassBanner } from '../student/Classes';
import { LEVELS } from '../student/Practice';
import { ClassCode, ClassMaterials, ClassSheet, FirstClass, className, useTeacherTarget } from './forms';
import { useAdd } from './CreateMenu';
import { gradeColor } from './Grading';
import { MaterialPeek } from './Materials';

/** One dot per student: finished, busy, or not there yet. */
export const Dots: FC<{ done: number; busy: number; total: number; label: string; small?: boolean }> = ({ done, busy, total, label, small }) => (
  <ol className={`ttk ${small ? 'kcl2' : ''}`} aria-label={label}>
    {Array.from({ length: Math.max(total, done + busy) }, (_, i) => (
      <li key={i} className={i < done ? 'selesai' : i < done + busy ? 'kerja' : 'belum'} />
    ))}
  </ol>
);

function useClassNote() {
  const room = useRoom();
  return (k: Klass): [string, string] => {
    const live = room.exams.find((e) => e.classId === k.id && phase(e) === 'open' && (e.working || e.finished));
    if (live) return ['Ujian berlangsung', `${live.finished} siswa selesai`];
    const waiting = room.assignments.filter((a) => a.classId === k.id).reduce((n, a) => n + a.submitted - a.graded, 0);
    if (waiting) return [`${waiting} jawaban menunggu`, 'untuk dinilai'];
    if (k.unread) return [`${k.unread} pesan baru`, 'di obrolan kelas'];
    const next = [
      ...room.assignments.filter((a) => a.classId === k.id && a.dueAt && !isPast(a.dueAt)).map((a) => [a.title, a.dueAt!]),
      ...room.activities.filter((g) => g.classId === k.id && !isPast(g.at)).map((g) => [g.title, g.at]),
      ...room.exams.filter((e) => e.classId === k.id && e.opensAt && !isPast(e.opensAt)).map((e) => [e.title, e.opensAt!]),
    ].sort((a, b) => a[1].localeCompare(b[1]))[0];
    if (next) return [next[0], when(next[1])];
    return k.students ? ['', 'Belum ada yang dijadwalkan'] : [k.code ?? '', 'Bagikan kode ini ke siswa'];
  };
}
export const ClassGrid: FC<{ classes: Klass[] }> = ({ classes: all }) => {
  const [classes, pager] = usePages(all, usePhone() ? 5 : 6);
  const note = useClassNote();
  return (
    <>
      <div className="kls rata" style={rowsOf(classes.length)}>
        {classes.map((k) => {
          const [strong, rest] = note(k);
          return (
            <Link key={k.id} className="ukl" href={`/teacher/kelas/${k.id}`} style={tint(classColor(k))}>
              <Board spec={classCover(k)} color={classColor(k)} cell={[6, 4.5]} />
              <span>
                <b>{k.name}</b>
                <small>
                  {k.subject}, {k.students} siswa
                </small>
              </span>
              <em>
                {strong && (
                  <b>
                    <Line>{strong}</Line>
                  </b>
                )}
                {rest}
              </em>
            </Link>
          );
        })}
      </div>
      {pager}
    </>
  );
};

const gradeOf = (k: Klass) => /^(XII|XI|X|12|11|10)\b/i.exec(k.name)?.[1].toUpperCase().replace('10', 'X').replace('11', 'XI').replace('12', 'XII') ?? '';
export const TeacherClasses: FC = () => {
  const room = useRoom();
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');
  useNow();
  const classes = activeClasses(room);
  const old = room.classes.filter((k) => k.archived);
  const [rows, pager] = usePages(old);
  const archive = old.length > 0 && (
    <section className="lbc">
      <h2>Diarsipkan</h2>
      {rows.map((k) => (
        <Row
          key={k.id}
          tile={
            <NumberTile color={classColor(k)} look="md1">
              {k.students}
            </NumberTile>
          }
          title={className(k)}
          sub={`${k.students} siswa`}
          href={`/teacher/kelas/${k.id}`}
        />
      ))}
      {pager}
    </section>
  );
  if (!classes.length)
    return (
      <Page title="Kelas" scene="teacherClasses">
        <FirstClass title={old.length ? 'Buat kelas baru.' : 'Buat kelas pertamamu.'}>Setiap kelas punya kode sendiri. Siswa masuk dengan kode itu, tanpa perlu kamu daftarkan.</FirstClass>
        {archive}
      </Page>
    );
  const groups = ['X', 'XI', 'XII', ''].filter((g) => classes.some((k) => gradeOf(k) === g));
  const q = query.toLowerCase();
  const shown = classes.filter((k) => (group === 'all' || gradeOf(k) === group) && (!q || className(k).toLowerCase().includes(q)));
  return (
    <Page title="Kelas" scene="teacherClasses">
      <Head title="Kelas" action={<AddButton onClick={() => open(<ClassSheet />)}>Tambah</AddButton>} end={classes.length > 5 && <SearchBox value={query} onChange={setQuery} label="Cari kelas" />}>
        {classes.length} kelas, {classes.reduce((n, k) => n + k.students, 0)} siswa.
      </Head>
      {classes.length > 4 && groups.length > 1 && <Filter options={[['all', 'Semua'] as const, ...groups.map((g) => [g, g ? `Kelas ${g}` : 'Kelompok lain'] as const)]} value={group} onChange={setGroup} label="Tingkat" />}
      <ClassGrid key={group + q} classes={shown} />
      {!shown.length && <p className="p">Tidak ada kelas dengan kata “{query}”.</p>}
      {archive}
    </Page>
  );
};

interface Work {
  key: string;
  at: string;
  stage: 'grade' | 'now' | 'done';
  title: string;
  about: string;
  end: string;
  dots?: [number, number];
  mean: number | null;
  target: Target;
}
function work(k: Klass, room: ReturnType<typeof useRoom>, detail?: ClassDetail): Work[] {
  const out: Work[] = [];
  for (const a of room.assignments.filter((x) => x.classId === k.id)) {
    const over = isPast(a.dueAt);
    const scores = (detail?.submissions ?? []).filter((s) => s.assignmentId === a.id && s.percent !== null).map((s) => s.percent!);
    const waiting = a.submitted - a.graded;
    out.push({
      key: a.id,
      at: a.dueAt ?? '9999',
      stage: waiting ? 'grade' : over && a.status === 'published' ? 'done' : 'now',
      title: a.title,
      mean: scores.length ? Math.round(scores.reduce((x, y) => x + y, 0) / scores.length) : null,
      about: a.status === 'draft' ? 'Tugas, masih draf' : `Tugas, ${over ? `${a.submitted} dari ${k.students} mengumpulkan` : a.dueAt ? `sampai ${clock(a.dueAt)}` : 'tanpa batas waktu'}`,
      end: a.status === 'draft' ? 'Bagikan kalau sudah siap' : waiting ? `Nilai ${waiting} jawaban` : a.submitted ? `${a.submitted} dari ${k.students} terkumpul` : 'Belum ada yang mengumpulkan',
      dots: a.status === 'draft' ? undefined : [a.graded, waiting],
      target: { href: `/teacher/nilai/${a.id}` },
    });
  }
  for (const e of room.exams.filter((x) => x.classId === k.id)) {
    const p = phase(e);
    out.push({
      key: e.id,
      at: e.closesAt ?? e.opensAt ?? '9999',
      stage: p === 'over' ? (e.released || !e.finished ? 'done' : 'grade') : 'now',
      title: e.title,
      mean: e.average,
      about:
        p === 'draft'
          ? 'Ujian, masih draf'
          : p === 'open'
            ? `Ujian dibuka${e.closesAt ? ` sampai ${clock(e.closesAt)}` : ''}`
            : p === 'soon'
              ? `Ujian, mulai ${clock(e.opensAt!)}`
              : `Ujian${e.average === null ? ', tidak ada yang ikut' : `, rata-rata ${e.average}`}`,
      end: p === 'over' ? 'Periksa lalu buka hasilnya' : p === 'draft' ? (e.questions ? `${e.questions} soal, siap dibuka` : 'Belum ada soal') : `${e.finished} dari ${k.students} selesai`,
      dots: p === 'draft' ? undefined : [e.finished, e.working],
      target: { href: p === 'draft' ? `/teacher/ujian/buat?id=${e.id}` : `/teacher/ujian/${e.id}` },
    });
  }
  for (const g of room.activities.filter((x) => x.classId === k.id && !isPast(x.at)))
    out.push({
      key: g.id,
      at: g.at,
      stage: 'now',
      title: g.title,
      mean: null,
      about: `${ACTIVITY[g.kind]}${g.kind === 'practice' || g.kind === 'reading' ? '' : `, ${clock(g.at)}`}${g.note ? `. ${g.note}` : ''}`,
      end: '',
      target: { sheet: 'activity', id: g.id },
    });
  return out;
}

const WorkTab: FC<{ klass: Klass; detail?: ClassDetail }> = ({ klass: k, detail }) => {
  const room = useRoom();
  const add = useAdd();
  const go = useTeacherTarget();
  const color = classColor(k);
  const all = work(k, room, detail);
  const of = (stage: Work['stage']) => all.filter((x) => x.stage === stage).sort((a, b) => (stage === 'done' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
  const [done, pager] = usePages(of('done'));
  const [now, nowPager] = usePages(of('now'), 6);
  const grade = of('grade');
  if (!all.length)
    return (
      <Empty
        board={text('+')}
        color={color}
        title={`Belum ada kegiatan di ${k.name}.`}
        action={
          <button type="button" className="btn" onClick={() => add({ klass: k.id })}>
            <Icon name="add" />
            Tambah kegiatan pertama
          </button>
        }
      >
        Tugas, ujian, latihan, dan materi dibagikan dari tombol yang sama.
      </Empty>
    );
  const addButton = !k.archived && <AddButton onClick={() => add({ klass: k.id })}>Tambah</AddButton>;
  const card = (x: Work) => {
    const day = x.at === '9999' ? null : dayKey(x.at);
    return (
      <button key={x.key} type="button" className="kpr" style={tint(color)} onClick={() => go(x.target)}>
        <NumberTile color={color} look={x.stage === 'grade' ? '' : 'md1'} caption={day ? shortDay(day) : undefined}>
          {day ? dayNumber(day) : <Icon name="task" />}
        </NumberTile>
        <div>
          <b>
            <Line>{x.title}</Line>
          </b>
          <small>{x.about}</small>
          {x.dots && k.students > 0 && <Dots done={x.dots[0]} busy={x.dots[1]} total={k.students} label={x.end} small />}
          <em>{x.end}</em>
        </div>
      </button>
    );
  };
  return (
    <>
      {grade.length > 0 && (
        <Section title="Perlu dilihat" end={!now.length && addButton}>
          <div className="kpg">{grade.map(card)}</div>
        </Section>
      )}
      {now.length > 0 && (
        <Section title="Sedang berjalan" end={addButton}>
          <div className="kpg">{now.map(card)}</div>
          {nowPager}
        </Section>
      )}
      {!grade.length && !now.length && (
        <Section title="Sedang berjalan" end={addButton}>
          <p className="p">Tidak ada yang sedang berjalan.</p>
        </Section>
      )}
      {done.length > 0 && (
        <section className="lbc">
          <h2>Sudah selesai</h2>
          {done.map((x) => (
            <Row
              key={x.key}
              tile={
                <NumberTile color={color} look={x.mean === null ? 'md1' : ''}>
                  {x.mean ?? '-'}
                </NumberTile>
              }
              title={x.title}
              sub={x.about}
              end={x.at === '9999' ? '' : shortDate(x.at)}
              onClick={() => go(x.target)}
            />
          ))}
          {pager}
        </section>
      )}
    </>
  );
};

const MaterialsTab: FC<{ klass: Klass }> = ({ klass: k }) => {
  const { materials } = useRoom();
  const { open } = useSheet();
  const list = materials.filter((m) => k.materialIds.includes(m.id));
  const pick = () => open(<ClassMaterials id={k.id} />, 'lbr2');
  if (!list.length)
    return (
      <Empty
        board={text('Aa')}
        color={classColor(k)}
        title="Belum ada materi di kelas ini."
        action={
          <div className="br2">
            <button type="button" className="btn" onClick={pick}>
              Pilih materi
            </button>
            <Link className="btn l" href="/teacher/materials/tulis">
              Buat materi
            </Link>
          </div>
        }
      >
        Pilih dari materi yang sudah ada, atau buat sendiri.
      </Empty>
    );
  return (
    <>
      <div className="kpl ats">
        <p className="p">
          Siswa {k.name} melihat {list.filter((m) => m.status === 'published').length} materi ini.
        </p>
        <button type="button" className="lk" onClick={pick}>
          Atur materi
        </button>
      </div>
      <TileGrid>
        {list.map((m) => (
          <MaterialTile key={m.id} material={m} fill={m.status === 'draft' ? 0 : 1} caption={m.status === 'draft' ? 'Draf' : `${m.minutes} menit`} onClick={() => open(<MaterialPeek id={m.id} />, 'lbr2')} />
        ))}
      </TileGrid>
    </>
  );
};

interface Column {
  id: string;
  title: string;
  href: string;
  at: string;
  value: (student: string) => number | null | undefined;
}
/** Everything that has a grade, oldest first. `undefined` means there is nothing from this student. */
function columns(k: Klass, assignments: Assignment[], exams: Exam[], detail: ClassDetail): Column[] {
  const work = new Map(detail.submissions.map((s) => [`${s.assignmentId}|${s.studentId}`, s.percent]));
  const marks = new Map(detail.examGrades.map((g) => [`${g.examId}|${g.studentId}`, g.percent]));
  return [
    ...assignments.filter((a) => a.classId === k.id && a.graded).map((a): Column => ({ id: a.id, title: a.title, href: `/teacher/nilai/${a.id}`, at: a.dueAt ?? '', value: (s) => work.get(`${a.id}|${s}`) })),
    ...exams.filter((e) => e.classId === k.id && e.finished).map((e): Column => ({ id: e.id, title: e.title, href: `/teacher/ujian/${e.id}`, at: e.closesAt ?? e.opensAt ?? '', value: (s) => marks.get(`${e.id}|${s}`) })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}
const meanOf = (all: Column[], student: string) => {
  const values = all.map((c) => c.value(student)).filter((v): v is number => typeof v === 'number');
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
};

export const NameButton: FC<{ student: Pick<Student, 'id' | 'name'>; classId: string }> = ({ student, classId }) => {
  const { open } = useSheet();
  return (
    <button type="button" onClick={() => open(<StudentSheet id={student.id} classId={classId} />)}>
      {student.name}
    </button>
  );
};
const StudentsTab: FC<{ klass: Klass; detail: ClassDetail }> = ({ klass: k, detail }) => {
  const room = useRoom();
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const work = room.assignments.filter((a) => a.classId === k.id && a.status === 'published').sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'));
  const sent = new Map(detail.submissions.map((s) => [`${s.assignmentId}|${s.studentId}`, s]));
  const all = columns(k, room.assignments, room.exams, detail);
  const shown = detail.students.filter((s) => s.name.toLowerCase().includes(query.toLowerCase()));
  const [rows, pager] = usePages(shown);
  if (!detail.students.length)
    return (
      <ClassCode klass={k} title="Belum ada siswa.">
        Bagikan kode ini. Namanya muncul di sini begitu mereka masuk.
      </ClassCode>
    );
  const missing = (s: Student) => work.filter((a) => isPast(a.dueAt) && !sent.has(`${a.id}|${s.id}`) && (!a.dueAt || s.joinedAt < a.dueAt)).length;
  const worry = detail.students
    .map((s) => ({ s, missing: missing(s), mean: meanOf(all, s.id) }))
    .filter((x) => x.missing >= 2 || (x.mean ?? 100) < 60)
    .sort((a, b) => b.missing - a.missing || (a.mean ?? 100) - (b.mean ?? 100));
  const latest = work.slice(-8);
  return (
    <>
      {worry.length > 0 && !query && (
        <section className="pht">
          <h2>Perlu ditanya kabarnya</h2>
          <div className="phg">
            {worry.slice(0, 3).map(({ s, missing: n, mean }) => (
              <button key={s.id} type="button" onClick={() => open(<StudentSheet id={s.id} classId={k.id} />)}>
                <Avatar name={s.name} photo={s.photo} color={classColor(k)} />
                <span>
                  <b>{s.name}</b>
                  <small>{n >= 2 ? `${n} tugas tidak dikumpulkan` : `Rata-rata ${mean}`}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <Section title={`${detail.students.length} siswa`} end={<SearchBox value={query} onChange={setQuery} label="Cari siswa" />}>
        <div className="tbw">
          <table className="tb">
            <thead>
              <tr>
                <th>Nama</th>
                <th>{work.length > 8 ? '8 tugas terakhir' : 'Tugas'}</th>
                <th className="ak">Rata-rata</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <th scope="row">
                    <NameButton student={s} classId={k.id} />
                  </th>
                  <td>
                    <ol className="tps">
                      {latest.map((a) => {
                        const x = sent.get(`${a.id}|${s.id}`);
                        const [look, say] = x ? (x.percent !== null ? ['ok', String(x.percent)] : ['rg', 'menunggu dinilai']) : isPast(a.dueAt) ? ['sl', 'tidak mengumpulkan'] : ['', 'belum mengumpulkan'];
                        return (
                          <li key={a.id} className={look} title={`${a.title}: ${say}`}>
                            {x?.percent ?? ''}
                          </li>
                        );
                      })}
                    </ol>
                  </td>
                  <td className="ak">
                    <b>{meanOf(all, s.id) ?? ''}</b>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={3} className="p">
                    Tidak ada siswa dengan nama itu.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pager}
        <p className="kttk tpk2">
          <span className="ok">Sudah dinilai</span>
          <span className="rg">Menunggu kamu nilai</span>
          <span className="sl">Tidak mengumpulkan</span>
          <span className="belum">Belum, masih ada waktu</span>
        </p>
      </Section>
    </>
  );
};

const GradesTab: FC<{ klass: Klass; detail: ClassDetail }> = ({ klass: k, detail }) => {
  const room = useRoom();
  const { toast } = useSheet();
  const all = columns(k, room.assignments, room.exams, detail);
  const [rows, pager] = usePages(detail.students, 8);
  if (!all.length || !detail.students.length)
    return (
      <Empty board={text('100')} color={classColor(k)} title="Belum ada nilai di kelas ini.">
        Nilai muncul setelah kamu menilai tugas atau setelah siswa menyelesaikan ujian.
      </Empty>
    );
  const save = () => {
    downloadCsv(`nilai ${className(k)}`, [['Nama', 'Email', ...all.map((c) => c.title), 'Rata-rata'], ...detail.students.map((s) => [s.name, s.email, ...all.map((c) => c.value(s.id) ?? null), meanOf(all, s.id)])]);
    toast('Daftar nilai terunduh.');
  };
  return (
    <>
      <div className="kpl ats">
        <ul className="skl" aria-label="Arti warna">
          <li className="n4">85 ke atas</li>
          <li className="n3">70 sampai 84</li>
          <li className="n2">55 sampai 69</li>
          <li className="n1">Di bawah 55</li>
        </ul>
        <button type="button" className="lk" onClick={save}>
          <Icon name="download" />
          Unduh CSV
        </button>
      </div>
      <div className="tbw">
        <table className="tb nlt">
          <thead>
            <tr>
              <th>Nama</th>
              {all.map((c) => (
                <th key={c.id}>
                  <Link href={c.href}>
                    <Line>{c.title}</Line>
                  </Link>
                </th>
              ))}
              <th>Rata-rata</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <th scope="row">
                  <NameButton student={s} classId={k.id} />
                </th>
                {all.map((c) => {
                  const v = c.value(s.id);
                  return (
                    <td key={c.id} className={gradeColor(v)}>
                      {v ?? <span className="p">{v === null ? 'Belum dinilai' : '-'}</span>}
                    </td>
                  );
                })}
                <td>
                  <b>{meanOf(all, s.id) ?? ''}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </>
  );
};

export const StudentSheet: FC<{ id: string; classId: string }> = ({ id, classId }) => {
  const room = useRoom();
  const { data, error } = useView('student', { id }, 0);
  const { data: detail } = useView('class', { id: classId });
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const [note, setNote] = useState<string | null>(null);
  const k = room.classes.find((x) => x.id === classId);
  const known = detail?.students.find((s) => s.id === id);
  const name = data?.student.name ?? known?.name ?? 'Siswa';
  if (!k || !data || !detail)
    return (
      <SheetFrame title={name}>
        <p className="p" role="status">
          {error ? 'Data siswa ini belum bisa dibuka. Coba lagi sebentar.' : 'Mengambil data siswa.'}
        </p>
      </SheetFrame>
    );
  const color = classColor(k);
  const all = columns(k, room.assignments, room.exams, detail);
  const mean = meanOf(all, id);
  const work = room.assignments.filter((a) => a.classId === classId && a.status === 'published').sort((a, b) => (b.dueAt ?? '9').localeCompare(a.dueAt ?? '9'));
  const sent = new Map(detail.submissions.filter((s) => s.studentId === id).map((s) => [s.assignmentId, s]));
  const topics = byId(room.topics);
  const materials = byId(room.materials);
  const best = Array.from(data.practice.reduce((map, p) => map.set(`${p.topicId}|${p.level}`, Math.max(map.get(`${p.topicId}|${p.level}`) ?? 0, p.percent)), new Map<string, number>()));
  const { school, city, grade } = data.student.profile;
  const remove = () =>
    open(
      <Ask
        title={`Keluarkan ${name}?`}
        confirm="Ya, keluarkan"
        danger
        onConfirm={async () => {
          if (!(await act('class.removeStudent', { classId, studentId: id }))) return;
          close();
          toast(`${name} dikeluarkan dari kelas.`);
        }}
      >
        <p>Siswa ini tidak bisa lagi melihat tugas dan materi kelas. Nilainya tetap tersimpan, dan ia bisa bergabung lagi dengan kode kelas.</p>
      </Ask>,
      'kcl'
    );
  return (
    <SheetFrame
      title={name}
      footer={
        <div className="br2">
          <Link className="btn" href={`/teacher/messages?dengan=${id}`} onClick={close}>
            <Icon name="chat" />
            Kirim pesan
          </Link>
          <button type="button" className="btn l" onClick={remove}>
            Keluarkan dari kelas
          </button>
        </div>
      }
    >
      <div className="swk">
        <NumberTile color={color} look={mean === null ? 'md1' : ''}>
          {mean ?? <Icon name="clock" />}
        </NumberTile>
        <p>
          {className(k)}
          <br />
          <span className="p">
            {sent.size} dari {work.length} tugas terkumpul
          </span>
          <br />
          <span className="p">{[data.student.email, [grade, school, city].filter(Boolean).join(', ')].filter(Boolean).join('. ')}</span>
        </p>
      </div>
      <StudentWork color={color} work={work} sent={sent} exams={room.exams.filter((e) => e.classId === classId)} grades={detail.examGrades.filter((g) => g.studentId === id)} studentId={id} />
      {(best.length > 0 || data.read.length > 0) && (
        <>
          <h3>Belajar sendiri</h3>
          <ul className="bjr">
            {best.slice(0, 6).map(([key, value]) => {
              const [topicId, level] = key.split('|');
              const topic = topics.get(topicId);
              return topic ? (
                <li key={key}>
                  Latihan {topic.name}, {LEVELS[Number(level) - 1]?.toLowerCase()} <b>{value}</b>
                </li>
              ) : null;
            })}
            {data.read.slice(0, 6).map((r) => {
              const m = materials.get(r.materialId);
              return m ? (
                <li key={r.materialId}>
                  {m.title} <b>{r.read >= m.sections ? 'selesai dibaca' : `${r.read} dari ${m.sections} bagian`}</b>
                </li>
              ) : null;
            })}
          </ul>
        </>
      )}
      <form
        className="frm ctg"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act('note.save', { studentId: id, body: note ?? data.note }, { refresh: false })) toast('Catatannya tersimpan. Hanya kamu yang bisa membacanya.');
        }}
      >
        <div>
          <label htmlFor="tnote">Catatanmu tentang {name.split(' ')[0]}</label>
          <textarea id="tnote" rows={3} maxLength={4000} value={note ?? data.note} onChange={(e) => setNote(e.target.value)} placeholder="Hanya kamu yang bisa membacanya" />
          {data.oldNote && <small>Catatan lama: {data.oldNote}</small>}
        </div>
        {note !== null && note !== data.note && (
          <button className="btn" disabled={busy}>
            Simpan catatan
          </button>
        )}
      </form>
    </SheetFrame>
  );
};
const StudentWork: FC<{ color: string; work: Assignment[]; sent: Map<string, ClassDetail['submissions'][number]>; exams: Exam[]; grades: ClassDetail['examGrades']; studentId: string }> = ({ color, work, sent, exams, grades, studentId }) => {
  const items = [
    ...exams.flatMap((e) => {
      const g = grades.find((x) => x.examId === e.id);
      return g ? [{ id: e.id, title: e.title, percent: g.percent, sub: 'Ujian', href: `/teacher/ujian/${e.id}` }] : [];
    }),
    ...work.map((a) => {
      const s = sent.get(a.id);
      return {
        id: a.id,
        title: a.title,
        percent: s?.percent ?? null,
        sub: s ? (s.percent === null ? 'Menunggu dinilai' : s.late ? 'Dinilai, dikumpulkan terlambat' : 'Sudah dinilai') : isPast(a.dueAt) ? 'Tidak mengumpulkan' : 'Belum mengumpulkan',
        href: `/teacher/nilai/${a.id}${s ? `?siswa=${studentId}` : ''}`,
      };
    }),
  ];
  const [rows, pager] = usePages(items);
  return (
    <>
      {rows.map((x) => (
        <Row
          key={x.id}
          href={x.href}
          tile={
            <NumberTile color={color} look={x.percent === null ? 'md1' : ''}>
              {x.percent ?? '-'}
            </NumberTile>
          }
          title={x.title}
          sub={x.sub}
        />
      ))}
      {!items.length && <p className="p">Belum ada tugas atau ujian di kelas ini.</p>}
      {pager}
    </>
  );
};

export type TeacherTab = 'kegiatan' | 'materi' | 'siswa' | 'nilai' | 'obrolan';
export const TeacherClass: FC<{ id: string; tab: TeacherTab }> = ({ id, tab }) => {
  const room = useRoom();
  const { open } = useSheet();
  const copy = useCopy();
  useNow();
  const k = room.classes.find((x) => x.id === id);
  const { data: detail, error } = useView(k ? 'class' : null, { id });
  if (!k)
    return (
      <Page title="Kelas" scene="class">
        <Back href="/teacher/kelas">Semua kelas</Back>
        <Empty
          board={text('?')}
          color="ungu"
          title="Kelas ini tidak ada di akunmu."
          action={
            <Link className="btn" href="/teacher/kelas">
              Lihat kelasku
            </Link>
          }
        >
          Mungkin tautannya keliru, atau kelas ini milik guru lain.
        </Empty>
      </Page>
    );
  const base = `/teacher/kelas/${id}`;
  const tabs: Array<[TeacherTab, string]> = [
    ['kegiatan', 'Kegiatan'],
    ['materi', 'Materi'],
    ['siswa', 'Siswa'],
    ['nilai', 'Nilai'],
    ['obrolan', 'Obrolan'],
  ];
  return (
    <Page title={className(k)} scene="class">
      <ClassBanner
        klass={k}
        title={className(k)}
        sub={
          <>
            {k.students} siswa.{' '}
            {k.archived ? (
              'Diarsipkan.'
            ) : (
              <>
                Kode <b>{k.code}</b>
              </>
            )}
          </>
        }
        back={<Back href="/teacher/kelas">Semua kelas</Back>}
        end={
          <div className="br2">
            {!k.archived && (
              <button type="button" className="btn ptk" onClick={() => copy(k.code ?? '', `Kode ${k.code} tersalin.`)}>
                <Icon name="copy" />
                Salin kode
              </button>
            )}
            <button type="button" className="btn grs" onClick={() => open(<ClassSheet id={id} />)}>
              Atur kelas
            </button>
          </div>
        }
        tabs={<Tabs label={`Bagian ${className(k)}`} items={tabs.map(([key, label]) => ({ href: key === 'kegiatan' ? base : `${base}/${key}`, label, on: tab === key, count: key === 'obrolan' && tab !== 'obrolan' ? k.unread : 0 }))} />}
      />
      <div className="ikl">
        {tab === 'kegiatan' && <WorkTab klass={k} detail={detail} />}
        {tab === 'materi' && <MaterialsTab klass={k} />}
        {tab === 'obrolan' && <ClassChat klass={k} />}
        {(tab === 'siswa' || tab === 'nilai') &&
          (detail ? (
            tab === 'siswa' ? (
              <StudentsTab klass={k} detail={detail} />
            ) : (
              <GradesTab klass={k} detail={detail} />
            )
          ) : (
            <p className="p" role="status">
              {error ? 'Daftarnya belum bisa dibuka. Cek internetmu, halaman ini mencoba lagi sendiri.' : 'Mengambil daftar siswa.'}
            </p>
          ))}
      </div>
    </Page>
  );
};
