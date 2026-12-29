'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FC, ReactNode, useEffect, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useRoom } from '../data';
import { ACTIVITY, activeClasses, attemptGrade, canTake, examUntil, finishedAttempts, gradeRows, lastGrade, missed, percent, phase, studentAgenda, waits, type AgendaItem, type Target } from '../lookup';
import { Page } from '../shell/Page';
import { clock, dayKey, dayNumber, isPast, shortDay, whenInside, dayLabel } from '../time';
import type { Klass, Workspace } from '../types';
import { AddButton, Back, Empty, Head, MaterialTile, NumberTile, Row, SearchBox, Section, Tabs, TileGrid, classColor, rowsOf, useCopy, useNow, usePages, usePhone } from '../ui/kit';
import { classCover } from '../ui/covers';
import { Icon } from '../ui/icons';
import { Line } from '../ui/rich';
import { useSheet } from '../ui/Sheet';
import { ClassChat } from '../chat/ClassChat';
import { GradeLine, readable, suggestions } from './Home';
import { AssignmentSheet, ClassInfo, JoinForm, JoinSheet, useJoin, useTarget, type Join } from './sheets';

/** The class behind the code: colourless until the code matches. */
const JoinPreviewPanel: FC<{ join: Join }> = ({ join: { found } }) => {
  const copy = useCopy();
  const color = found ? classColor(found) : 'polos';
  return (
    <div className="kpv" style={tint(color)}>
      <Board spec={text(found ? found.subject : 'kelas?')} color={color} cell={[6.5, 5]} dotsOnly={!found} quick />
      <div id="kpt">
        {found ? (
          <>
            <h2>
              {found.subject} {found.name}
            </h2>
            <p>
              {found.teacher}, {found.students} siswa.
            </p>
            <ul className="kpi">
              {(
                [
                  [found.materials, 'materi'],
                  [found.waiting, 'tugas ditunggu'],
                ] as const
              )
                .filter(([n]) => n)
                .map(([n, name]) => (
                  <li key={name}>
                    <b>{n}</b>
                    {name}
                  </li>
                ))}
            </ul>
          </>
        ) : (
          <>
            <h2>Kelasmu muncul di sini.</h2>
            <p>Setelah kodenya lengkap, nama kelas dan gurunya tampil dulu. Pastikan sudah benar, baru bergabung.</p>
            <button type="button" className="btn l" onClick={() => copy('Pak/Bu, boleh minta kode kelas AKURAT-nya? Terima kasih.', 'Pesannya tersalin. Tempel di chat ke gurumu.')}>
              <Icon name="copy" />
              Salin pesan minta kode
            </button>
          </>
        )}
      </div>
    </div>
  );
};

const ClassTile: FC<{ klass: Klass; next?: AgendaItem }> = ({ klass: k, next }) => (
  <Link className="ukl" href={`/kelas/${k.id}`} style={tint(classColor(k))}>
    <Board spec={classCover(k)} color={classColor(k)} cell={[6, 4.5]} />
    <span>
      <b>{k.subject}</b>
      <small>
        {k.name}, {k.teacher.name}
      </small>
    </span>
    <em>
      {next ? (
        <>
          <b>
            <Line>{next.title}</Line>
          </b>
          {next.state === 'mn' ? 'Ujian sedang dibuka' : `${dayLabel(next.day)}${next.time !== '23.59' ? `, ${next.time}` : ''}`}
        </>
      ) : k.unread ? (
        `${k.unread} pesan baru di obrolan`
      ) : (
        'Tidak ada yang ditunggu'
      )}
    </em>
  </Link>
);

export const StudentClasses: FC = () => {
  const room = useRoom();
  const { open } = useSheet();
  const join = useJoin();
  const [query, setQuery] = useState('');
  useNow();
  const classes = activeClasses(room);
  const old = room.classes.filter((k) => k.archived);
  const q = query.toLowerCase();
  const shown = classes.filter((k) => !q || `${k.subject} ${k.name} ${k.teacher.name}`.toLowerCase().includes(q));
  const [page, pager] = usePages(shown, usePhone() ? 5 : 6);
  if (!classes.length)
    return (
      <Page title="Kelas" scene="firstClass">
        <section className="sbt" style={tint('ungu')}>
          <div>
            <h1>
              Masukkan kode
              <br />
              kelas pertamamu.
            </h1>
            <JoinForm join={join} />
          </div>
        </section>
        <section>
          <JoinPreviewPanel join={join} />
        </section>
        <OldClasses classes={old} />
        <Section title="Sambil menunggu kodenya" href="/materi" more="Semua materi">
          <div className="dinding em">
            {suggestions(room)
              .slice(0, 4)
              .map((m) => (
                <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} />
              ))}
          </div>
        </Section>
      </Page>
    );
  const waiting = studentAgenda(room).filter((x) => x.waits && x.classId);
  return (
    <Page title="Kelas" scene="classes">
      <Head title="Kelas" action={<AddButton onClick={() => open(<JoinSheet />, 'sdg')}>Tambah</AddButton>} end={classes.length > 5 && <SearchBox value={query} onChange={setQuery} label="Cari kelas atau guru" />}>
        {waiting.length ? `${waiting.length} hal ditunggu dari ${classes.length} kelas.` : `Tidak ada yang ditunggu dari ${classes.length} kelas.`}
      </Head>
      <div className="kls rata" style={rowsOf(page.length)}>
        {page.map((k) => (
          <ClassTile key={k.id} klass={k} next={waiting.find((x) => x.classId === k.id)} />
        ))}
        {!shown.length && <p className="p">Tidak ada kelas dengan kata “{query}”.</p>}
      </div>
      {pager}
      {classes.length < 4 && <FromClasses classes={classes} />}
      <OldClasses classes={old} />
    </Page>
  );
};
/** With only a few classes there is room for what their teachers shared. */
const FromClasses: FC<{ classes: Klass[] }> = ({ classes }) => {
  const room = useRoom();
  const shared = new Set(classes.flatMap((k) => k.materialIds));
  const list = shared.size ? readable(room).filter((m) => shared.has(m.id)) : suggestions(room);
  if (!list.length) return null;
  return (
    <Section title={shared.size ? 'Dibagikan gurumu' : 'Bisa kamu baca sekarang'} href="/materi" more="Semua materi">
      <div className="dinding em">
        {list.slice(0, 4).map((m) => (
          <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} />
        ))}
      </div>
    </Section>
  );
};
const OldClasses: FC<{ classes: Klass[] }> = ({ classes }) => {
  const [rows, pager] = usePages(classes);
  if (!classes.length) return null;
  return (
    <Section title="Kelas yang sudah selesai">
      {rows.map((k) => (
        <Row
          key={k.id}
          href={`/kelas/${k.id}/nilai`}
          tile={
            <NumberTile color={classColor(k)} look="md1">
              {k.subject.slice(0, 2)}
            </NumberTile>
          }
          title={`${k.subject} ${k.name}`}
          sub={k.teacher.name}
        />
      ))}
      {pager}
    </Section>
  );
};

interface Todo {
  key: string;
  day: string | null;
  order: string;
  title: string;
  about: string;
  detail: string;
  time: string;
  done: boolean;
  /** An exam that can be started right now. */
  running?: boolean;
  tile: ReactNode;
  grade: number | null;
  action: string;
  target: Target;
}
/** Homework, exams and practice of one class in one list, without separate places to check. */
function todos(room: Workspace, k: Klass): Todo[] {
  const out: Todo[] = [];
  for (const a of room.assignments.filter((x) => x.classId === k.id)) {
    const g = lastGrade(a.submission?.grades);
    const lost = missed(a) && !a.allowLate;
    out.push({
      key: a.id,
      day: a.dueAt ? dayKey(a.dueAt) : null,
      order: a.dueAt ?? '9',
      title: a.title,
      detail: a.instructions,
      time: a.dueAt ? clock(a.dueAt) : '',
      done: !waits(a),
      about: g ? g.note || 'Sudah dinilai' : a.submission ? `Terkirim${a.submission.at ? ` ${whenInside(a.submission.at)}` : ''}, menunggu dinilai` : missed(a) ? (a.allowLate ? 'Terlambat, masih diterima' : 'Tidak dikumpulkan') : 'Tugas',
      tile: lost ? <Icon name="close" /> : <Icon name="check" />,
      grade: g ? percent(g) : null,
      action: 'Kerjakan',
      target: { sheet: 'assignment', id: a.id },
    });
  }
  for (const e of room.exams.filter((x) => x.classId === k.id && x.status !== 'draft')) {
    const [p, tried] = [phase(e), finishedAttempts(e).length > 0];
    const done = p === 'over' || (tried && !canTake(e));
    const g = e.released ? attemptGrade(e) : undefined;
    out.push({
      key: e.id,
      day: e.closesAt ? dayKey(e.closesAt) : e.opensAt ? dayKey(e.opensAt) : null,
      order: e.closesAt ?? e.opensAt ?? '0',
      title: e.title,
      detail: `${e.questions ? `${e.questions} soal dalam ` : ''}${e.minutes} menit. Siapkan kode dari gurumu.`,
      time: p === 'soon' ? clock(e.opensAt!) : p === 'open' ? examUntil(e) : '',
      done,
      running: p === 'open' && !done,
      about: tried ? (e.released ? 'Ujian, hasilnya sudah dibuka' : 'Terkirim, hasilnya belum dibuka') : done ? 'Ujian, tidak kamu ikuti' : `Ujian, ${e.minutes} menit`,
      tile: tried ? <Icon name="check" /> : <Icon name="close" />,
      grade: g ? percent(g) : null,
      action: 'Masukkan kode',
      target: tried && done ? { href: `/ujian/${e.id}` } : p === 'soon' ? { sheet: 'exam', id: e.id } : { href: '/ujian' },
    });
  }
  for (const g of room.activities.filter((x) => x.classId === k.id)) {
    const m = room.materials.find((x) => x.id === g.materialId);
    const practice = g.kind === 'practice' && !!g.topicId && !!g.level;
    const done = practice ? g.result !== null : m ? m.read >= m.sections : isPast(g.at);
    out.push({
      key: g.id,
      day: dayKey(g.at),
      order: g.at,
      title: g.title,
      detail: g.note || (practice ? 'Boleh diulang kapan saja.' : m ? `${m.minutes} menit membaca.` : ACTIVITY[g.kind]),
      time: practice || m ? '' : clock(g.at),
      done,
      about: ACTIVITY[g.kind],
      tile: <Icon name="check" />,
      grade: practice ? g.result : null,
      action: practice ? 'Mulai' : m ? 'Baca' : 'Lihat',
      target: practice ? { href: `/latihan/${g.topicId}/${g.level}` } : m ? { href: `/materi/${m.id}` } : { sheet: 'activity', id: g.id },
    });
  }
  return out.sort((a, b) => a.order.localeCompare(b.order));
}

const TaskTab: FC<{ klass: Klass }> = ({ klass: k }) => {
  const room = useRoom();
  const go = useTarget();
  const color = classColor(k);
  const all = todos(room, k);
  const [open, done] = [all.filter((t) => !t.done), all.filter((t) => t.done).reverse()];
  const [rows, pager] = usePages(done);
  const first = open[0];
  return (
    <div className="dk tgs">
      <div>
        <h2>Ditunggu</h2>
        {first ? (
          <article className="utm" style={tint(color)}>
            <p>{first.running ? 'Sedang dibuka' : first.day ? `${dayLabel(first.day)}${first.time ? `, ${first.time}` : ''}` : 'Tanpa batas waktu'}</p>
            <h3>
              <Line>{first.title}</Line>
            </h3>
            <p className="utk">
              <Line>{first.detail}</Line>
            </p>
            <button type="button" className="btn ptk" onClick={() => go(first.target)}>
              {first.action}
            </button>
          </article>
        ) : (
          <div className="hbs">
            <Board spec={text('0')} color={`${color}-m`} cell={[6, 5]} still />
            <p>Tidak ada yang ditunggu di {k.subject}.</p>
          </div>
        )}
        {open.slice(1).map((t) => (
          <Row
            key={t.key}
            tile={
              <NumberTile color={color} look="md1" caption={t.day ? shortDay(t.day) : undefined}>
                {t.day ? dayNumber(t.day) : <Icon name="task" />}
              </NumberTile>
            }
            title={t.title}
            sub={t.about}
            end={t.time}
            onClick={() => go(t.target)}
          />
        ))}
      </div>
      <div>
        <h2>Sudah lewat</h2>
        {rows.map((t) => (
          <Row
            key={t.key}
            tile={
              <NumberTile color={color} look={t.grade === null ? 'md1' : ''}>
                {t.grade ?? t.tile}
              </NumberTile>
            }
            title={t.title}
            sub={<Line>{t.about}</Line>}
            onClick={() => go(t.target)}
          />
        ))}
        {!done.length && <p className="p">Belum ada.</p>}
        {pager}
      </div>
    </div>
  );
};

const MaterialTab: FC<{ klass: Klass }> = ({ klass: k }) => {
  const room = useRoom();
  const shared = readable(room).filter((m) => k.materialIds.includes(m.id));
  if (!shared.length)
    return (
      <Empty
        board={text('?')}
        color={classColor(k)}
        title={`${k.teacher.name} belum membagikan materi.`}
        action={
          <Link className="btn" href="/materi">
            Lihat semua materi
          </Link>
        }
      >
        Kamu tetap bisa membaca materi dari topik lain.
      </Empty>
    );
  return (
    <TileGrid>
      {shared.map((m) => (
        <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} />
      ))}
    </TileGrid>
  );
};

const GradeTab: FC<{ klass: Klass }> = ({ klass: k }) => {
  const room = useRoom();
  const phone = usePhone();
  const grades = gradeRows(room).filter((g) => g.classId === k.id);
  const [rows, pager] = usePages(grades, phone ? 6 : 5);
  if (!grades.length)
    return (
      <Empty board={text('A+')} color={classColor(k)} title="Belum ada nilai.">
        Nilai dan catatan dari {k.teacher.name} akan muncul di sini.
      </Empty>
    );
  const mean = Math.round(grades.reduce((sum, g) => sum + g.percent, 0) / grades.length);
  return (
    <div className="dk nlm">
      <div className="nlp" style={tint(classColor(k))}>
        <Board spec={text(mean)} color={classColor(k)} cell={[10, 7]} />
        <p>Rata-ratamu dari {grades.length} penilaian</p>
      </div>
      <div>
        {rows.map((g) => (
          <GradeLine key={g.key} row={g} color={classColor(k)} fallback={k.subject} />
        ))}
        {pager}
      </div>
    </div>
  );
};

/** The coloured head of a class, shared by students and teachers. */
export const ClassBanner: FC<{ klass: Klass; title: ReactNode; sub: ReactNode; back: ReactNode; end: ReactNode; tabs: ReactNode }> = ({ klass: k, title, sub, back, end, tabs }) => {
  const color = classColor(k);
  return (
    <header className="pita" style={tint(color)}>
      <Board spec={classCover(k)} color={color} cell={[7, 5]} />
      <div className="pt1">
        <div>
          {back}
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
        {end}
      </div>
      {tabs}
    </header>
  );
};

export type StudentTab = 'tugas' | 'materi' | 'obrolan' | 'nilai';
export const StudentClass: FC<{ id: string; tab: StudentTab }> = ({ id, tab }) => {
  const room = useRoom();
  const { open } = useSheet();
  useNow();
  const k = room.classes.find((x) => x.id === id);
  // Notices and chat mentions link straight to one assignment.
  const router = useRouter();
  const linked = useSearchParams().get('tugas');
  useEffect(() => {
    if (!linked) return;
    router.replace(`/kelas/${id}`, { scroll: false });
    open(<AssignmentSheet id={linked} />);
  }, [linked, id, open, router]);
  if (!k)
    return (
      <Page title="Kelas" scene="class">
        <Back href="/kelas">Semua kelas</Back>
        <Empty
          board={text('?')}
          color="ungu"
          title="Kelas ini tidak ada di akunmu."
          action={
            <Link className="btn" href="/kelas">
              Lihat kelasku
            </Link>
          }
        >
          Mungkin kamu sudah keluar, atau masuk dengan akun lain. Minta kodenya ke gurumu untuk masuk lagi.
        </Empty>
      </Page>
    );
  const base = `/kelas/${id}`;
  return (
    <Page title={k.subject} scene="class">
      <ClassBanner
        klass={k}
        title={k.subject}
        sub={`${k.name}, bersama ${k.teacher.name}${k.archived ? '. Kelas ini sudah selesai.' : ''}`}
        back={<Back href="/kelas">Semua kelas</Back>}
        end={
          <button type="button" className="btn ptk" onClick={() => open(<ClassInfo id={id} />, 'kcl')}>
            Tentang kelas
          </button>
        }
        tabs={
          <Tabs
            label={`Bagian ${k.subject}`}
            items={[
              { href: base, label: 'Tugas', on: tab === 'tugas' },
              { href: `${base}/materi`, label: 'Materi', on: tab === 'materi' },
              { href: `${base}/obrolan`, label: 'Obrolan', on: tab === 'obrolan', count: tab === 'obrolan' ? 0 : k.unread },
              { href: `${base}/nilai`, label: 'Nilai', on: tab === 'nilai' },
            ]}
          />
        }
      />
      <div className="ikl">
        {tab === 'tugas' && <TaskTab klass={k} />}
        {tab === 'materi' && <MaterialTab klass={k} />}
        {tab === 'obrolan' && <ClassChat klass={k} />}
        {tab === 'nilai' && <GradeTab klass={k} />}
      </div>
    </Page>
  );
};
