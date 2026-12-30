'use client';

import Link from 'next/link';
import { FC } from 'react';
import { Board } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom } from '../data';
import { activeClasses, gradeRows, inOrder, readShare, studentAgenda, type GradeRow } from '../lookup';
import { Page } from '../shell/Page';
import { Week } from '../shell/Week';
import { addDays, dayInside, dayLabel, today } from '../time';
import type { Material, Workspace } from '../types';
import { Head, Mark, MaterialTile, NumberTile, Row, Section, classColor, coverOf, materialColor, useNow, usePhone } from '../ui/kit';
import { Line } from '../ui/rich';
import { useSheet } from '../ui/Sheet';
import { AddPlan, JoinForm, useJoin, useTarget } from './sheets';

const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'kamu';
export const readable = (room: Workspace) => room.materials.filter((m) => m.status === 'published');

/** Unread material, best first: from the own classes, then favourite topics, then the rest. */
export function suggestions(room: Workspace): Material[] {
  const mine = new Set(activeClasses(room).flatMap((k) => k.materialIds));
  const liked = new Set(room.me.preferences.selectedTopics ?? []);
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const rank = (m: Material) => (mine.has(m.id) ? 4 : 0) + (liked.has(m.topicId) || liked.has(slug(m.topic)) ? 2 : 0) + (m.read ? 1 : 0);
  return readable(room).filter((m) => readShare(m) < 1).sort((a, b) => rank(b) - rank(a));
}

const EmptyWeek: FC<{ first: string }> = ({ first }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const planned = new Set(room.plan.map((p) => p.materialId));
  const goal = room.me.preferences.dailyGoal ?? 10;
  const step = first === today() ? 1 : 2;
  const ideas = suggestions(room).filter((m) => !planned.has(m.id)).slice(0, goal >= 20 ? 4 : 3).map((m, i) => ({ m, day: addDays(first, i * step) }));
  if (!ideas.length) return null;
  const fresh = !activeClasses(room).length;
  return (
    <div className="usl">
      <div>
        <h3>{fresh ? 'Belum ada tugas. Mau mulai sendiri dulu?' : 'Minggu ini belum ada tugas.'}</h3>
        <p>{fresh ? 'Taruh bacaan pendek ini di minggumu. Tugas dari guru akan muncul di garis yang sama.' : 'Pakai untuk mengejar yang belum sempat kamu baca.'}</p>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => (await act('plan.add', { items: ideas.map(({ m, day }) => ({ day, title: m.title.slice(0, 120), materialId: m.id })) })) && toast('Bacaannya sudah ada di minggumu.')}>
          Taruh di mingguku
        </button>
      </div>
      <ul>
        {ideas.map(({ m, day }) => (
          <li key={m.id} style={tint(materialColor(m))}>
            <Board spec={coverOf(m)} color="polos" dotsOnly still cell={[4.5, 3.6]} />
            <span>
              <b>
                <Line>{m.title}</Line>
              </b>
              <small>
                {dayLabel(day)}, {m.minutes} menit
              </small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const GradeLine: FC<{ row: GradeRow; color: string; fallback: string }> = ({ row, color, fallback }) => {
  const go = useTarget();
  return <Row tile={<NumberTile color={color}>{row.percent}</NumberTile>} title={row.title} sub={<Line>{row.note || fallback}</Line>} onClick={() => go(row.target)} />;
};

export const StudentHome: FC = () => {
  const room = useRoom();
  const go = useTarget();
  const { open } = useSheet();
  const join = useJoin();
  const phone = usePhone();
  useNow();
  const classes = activeClasses(room);
  const agenda = studentAgenda(room);
  const week = <Week items={agenda} onOpen={go} onAdd={(day) => open(<AddPlan day={day} />)} addLabel="Tambah rencana" empty={(first) => <EmptyWeek first={first} />} />;

  if (!classes.length)
    return (
      <Page title="Beranda" scene="firstClass">
        <section className="sbt" style={tint('ungu')}>
          <div>
            <h1>
              Halo, {firstName(room.me.name)}.<br />
              Punya kode kelas?
            </h1>
            <JoinForm join={join} />
          </div>
        </section>
        {week}
        <Section title="Bisa dibaca tanpa kelas" href="/materi" more="Semua materi">
          <div className="dinding em">
            {suggestions(room).slice(0, 4).map((m) => (
              <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} />
            ))}
          </div>
        </Section>
      </Page>
    );

  const waiting = agenda.filter((x) => x.waits);
  const next = waiting.filter((x) => x.day >= today()).sort(inOrder)[0];
  const ideas = suggestions(room);
  const started = ideas.find((m) => m.read) ?? ideas[0];
  const others = ideas.filter((m) => m !== started).slice(0, phone ? 2 : 3);
  const grades = gradeRows(room).filter((g) => classes.some((k) => k.id === g.classId));
  const late = room.assignments.filter((a) => classes.some((k) => k.id === a.classId) && waiting.some((w) => w.key === a.id && w.day < today())).length;
  return (
    <Page title="Beranda" scene="home">
      <Head title={<>Halo, <Mark>{firstName(room.me.name)}.</Mark></>}>
        {next ? (
          next.state === 'mn' ? (
            <>
              <Line>{next.title}</Line> sedang dibuka.{' '}
              <Link className="lk" href="/ujian">
                Masukkan kodenya
              </Link>
            </>
          ) : (
            <>
              Yang paling dekat: <Line>{next.title}</Line>, {dayInside(next.day)}
              {next.time !== '23.59' && ` jam ${next.time}`}.
            </>
          )
        ) : late ? (
          `${late} tugas sudah lewat waktunya, tapi masih diterima.`
        ) : (
          'Semua tugasmu sudah selesai.'
        )}
      </Head>
      {week}
      {started && (
        <Section title="Lanjut belajar" href="/materi" more="Semua materi">
          <div className="dinding em">
            <MaterialTile material={started} href={`/materi/${started.id}`} big />
            {others.map((m) => (
              <MaterialTile key={m.id} material={m} href={`/materi/${m.id}`} />
            ))}
          </div>
        </Section>
      )}
      <section className="dk">
        <div>
          <div className="kpl">
            <h2>Baru dinilai</h2>
            {grades[0] && (
              <Link className="lk" href={`/kelas/${grades[0].classId}/nilai`}>
                Semua nilai
              </Link>
            )}
          </div>
          {grades.slice(0, 3).map((g) => {
            const k = classes.find((x) => x.id === g.classId)!;
            return <GradeLine key={g.key} row={g} color={classColor(k)} fallback={k.subject} />;
          })}
          {!grades.length && <p className="p">Belum ada nilai. Nilai dan catatan dari gurumu muncul di sini.</p>}
        </div>
        <div>
          <div className="kpl">
            <h2>Kelas</h2>
            <Link className="lk" href="/kelas">
              Semua kelas
            </Link>
          </div>
          <div className="klm">
            {classes.slice(0, 6).map((k) => {
              const n = waiting.filter((x) => x.classId === k.id).length;
              return (
                <Link key={k.id} href={`/kelas/${k.id}`} style={tint(classColor(k))}>
                  <b>{k.subject}</b>
                  <small>{n ? `${n} ditunggu` : k.teacher.name}</small>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    </Page>
  );
};
