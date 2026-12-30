'use client';

import Link from 'next/link';
import { FC } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom } from '../data';
import { activeClasses, byId, phase, teacherAgenda } from '../lookup';
import { Page } from '../shell/Page';
import { Week } from '../shell/Week';
import { dayKey, today } from '../time';
import type { Exam } from '../types';
import { useSheet } from '../ui/Sheet';
import { Head, Mark, NumberTile, Row, Section, classColor, useNow, usePages } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Line } from '../ui/rich';
import { ClassCode, FirstClass, className, useMove, useTeacherTarget } from './forms';
import { ClassGrid } from './Classes';
import { useAdd } from './CreateMenu';
import { LiveExam, Planned } from './Exams';
import { GradingStack } from './Grading';

const STEPS = [
  ['Buat kelas', 'Cukup mata pelajaran dan nama kelasnya.'],
  ['Bagikan kodenya', 'Siswa mengetik kode itu dan langsung masuk.'],
  ['Isi minggunya', 'Tekan tanda tambah di hari yang kamu mau.'],
];
const Steps: FC<{ done: number }> = ({ done }) => (
  <ol className="lgk brt">
    {STEPS.map(([name, about], i) => (
      <li key={name} className={i < done ? 'ok' : i === done ? 'kini' : ''}>
        <i>{i < done ? <Icon name="check" /> : i + 1}</i>
        <b>{name}</b>
        <span>{about}</span>
      </li>
    ))}
  </ol>
);

const Unreleased: FC<{ exam: Exam; color: string; klass: string }> = ({ exam: e, color, klass }) => {
  const { act, busy } = useAct();
  const { toast } = useSheet();
  return (
    <article className="bkh" style={tint(color)}>
      <NumberTile color={color} caption="rata-rata">
        {e.average ?? '-'}
      </NumberTile>
      <div>
        <h3>
          <Line>{e.title}</Line>
        </h3>
        <p className="p">{klass}. Ujiannya sudah selesai, tapi siswa belum bisa melihat hasilnya.</p>
        <div className="br2">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={async () => {
              if (await act('exam.release', { id: e.id })) toast('Hasil dibuka. Siswa mendapat kabar.');
            }}
          >
            Buka hasilnya
          </button>
          <Link className="lk" href={`/teacher/ujian/${e.id}`}>
            Periksa dulu
          </Link>
        </div>
      </div>
    </article>
  );
};

interface ToSee {
  key: string;
  count: number | string;
  color: string;
  title: string;
  about: string;
  href: string;
}
/** What else waits for this teacher, beside the answer that is open for grading. */
const Beside: FC<{ live: Exam[]; unreleased: Exam[]; soon?: Exam; waiting: ToSee[] }> = ({ live, unreleased, soon, waiting }) => {
  const known = byId(useRoom().classes);
  const [running, livePager] = usePages(live, 1);
  const [ended, endedPager] = usePages(unreleased, live.length ? 1 : 2);
  const [rows, pager] = usePages(waiting, live.length || unreleased.length ? 2 : 3);
  return (
    <div className="ssp">
      {live.length > 0 && (
        <section>
          <h2>Sedang berlangsung</h2>
          {running.map((e) => (
            <LiveExam key={e.id} exam={e} klass={known.get(e.classId)!} />
          ))}
          {livePager}
        </section>
      )}
      {unreleased.length > 0 && (
        <section>
          <h2>Hasil belum dibuka</h2>
          {ended.map((e) => (
            <Unreleased key={e.id} exam={e} color={classColor(known.get(e.classId)!)} klass={className(known.get(e.classId)!)} />
          ))}
          {endedPager}
        </section>
      )}
      {waiting.length > 0 && (
        <section>
          <h2>Perlu kamu lihat</h2>
          {rows.map((x) => (
            <Row key={x.key} href={x.href} tile={<NumberTile color={x.color}>{x.count}</NumberTile>} title={x.title} sub={x.about} />
          ))}
          {pager}
        </section>
      )}
      {soon && !live.length && (
        <section>
          <h2>Ujian berikutnya</h2>
          <Planned exam={soon} klass={known.get(soon.classId)!} />
        </section>
      )}
    </div>
  );
};

export const TeacherHome: FC = () => {
  const room = useRoom();
  const add = useAdd();
  const move = useMove();
  const go = useTeacherTarget();
  useNow();
  const classes = activeClasses(room);
  const known = byId(classes);
  const first = room.me.name.split(' ')[0];
  if (!classes.length) {
    const ready: Array<[string, string, string, number, string]> = [
      ['/teacher/materials', 'Materi', 'Bisa dibagikan atau diubah dulu', room.materials.filter((m) => m.status === 'published').length, 'ungu'],
      ['/teacher/bank-soal', 'Soal', 'Lengkap dengan pembahasannya', room.topics.reduce((n, t) => n + t.practice.reduce((a, b) => a + b, 0), 0), 'merah'],
    ];
    return (
      <Page title="Beranda" scene="teacherHome">
        <FirstClass title={`Selamat datang, ${first}.`}>Mulai dari satu kelas. Yang lain bisa menyusul.</FirstClass>
        <Steps done={0} />
        <Section title="Sudah siap kamu pakai">
          <div className="spk">
            {ready.map(([href, name, about, count, color]) => (
              <Link key={href} className="spc" href={href} style={tint(color)}>
                <Board spec={text(count)} color={color} cell={[8, 6]} />
                <span>
                  <b>{name}</b>
                  <small>{about}</small>
                </span>
              </Link>
            ))}
          </div>
        </Section>
      </Page>
    );
  }
  const waiting = room.assignments.filter((a) => known.has(a.classId)).reduce((n, a) => n + a.submitted - a.graded, 0);
  const live = room.exams.filter((e) => known.has(e.classId) && phase(e) === 'open' && (e.closesAt || e.working || (e.opensAt && dayKey(e.opensAt) === today())));
  const unreleased = room.exams.filter((e) => known.has(e.classId) && phase(e) === 'over' && !e.released && e.finished > 0);
  const soon = room.exams.filter((e) => known.has(e.classId) && phase(e) === 'soon').sort((a, b) => (a.opensAt ?? '').localeCompare(b.opensAt ?? ''))[0];
  const toSee: ToSee[] = [
    ...room.assignments
      .filter((a) => known.has(a.classId) && a.submitted > a.graded)
      .map((a) => ({
        key: a.id,
        count: a.submitted - a.graded,
        color: classColor(known.get(a.classId)!),
        title: a.title,
        about: `${className(known.get(a.classId)!)}, ${a.submitted} dari ${known.get(a.classId)!.students} mengumpulkan`,
        href: `/teacher/nilai/${a.id}`,
      })),
    // Open without a closing time and nobody in it: easy to forget.
    ...room.exams
      .filter((e) => known.has(e.classId) && phase(e) === 'open' && !live.includes(e))
      .map((e) => ({ key: e.id, count: e.finished, color: classColor(known.get(e.classId)!), title: e.title, about: `${className(known.get(e.classId)!)}, ujian ini masih terbuka`, href: `/teacher/ujian/${e.id}` })),
  ];
  const beside = live.length + unreleased.length + toSee.length > 0 || !!soon;
  const lonely = classes.find((k) => !k.students);
  const agenda = teacherAgenda(room);
  const starting = classes.every((k) => !k.students);
  return (
    <Page title="Beranda" scene="teacherHome">
      <Head
        title={
          <>
            Halo, <Mark color="#1e82ff">{first}.</Mark>
          </>
        }
      >
        {starting
          ? 'Kelasmu sudah jadi. Sekarang tinggal mengajak siswanya.'
          : waiting
            ? `${waiting} jawaban siswa menunggu dinilai${live.length ? ', dan ada ujian yang sedang berlangsung' : ''}.`
            : live.length
              ? 'Ada ujian yang sedang berlangsung.'
              : 'Semua jawaban siswa sudah dinilai.'}
      </Head>
      {starting && lonely ? (
        <>
          <ClassCode klass={lonely} title={`Kode ${className(lonely)}`}>
            Siswa mengetiknya di halaman Kelas. Kamu akan melihat namanya begitu mereka masuk.
          </ClassCode>
          <Steps done={agenda.length ? 3 : 1} />
        </>
      ) : (
        <section className={`dk nli ${beside ? '' : 'st1'}`}>
          <div>
            <div className="kpl">
              <h2>Jawaban yang masuk</h2>
            </div>
            <GradingStack />
          </div>
          {beside && <Beside live={live} unreleased={unreleased} soon={soon} waiting={toSee} />}
        </section>
      )}
      <Week
        items={agenda}
        onOpen={go}
        onAdd={(day) => add({ day })}
        addLabel="Tambah kegiatan"
        onMove={(item, day) => void move(item.move!, day)}
        empty={() => (
          <div className="usl k1">
            <div>
              <h3>Belum ada kegiatan di minggu ini.</h3>
              <p>Tekan tanda tambah di hari yang kamu mau, lalu pilih tugas, ujian, latihan, materi, atau kegiatan. Yang sudah ada bisa digeser ke hari lain.</p>
            </div>
          </div>
        )}
      />
      <Section title="Kelas" href="/teacher/kelas" more="Semua kelas">
        <ClassGrid classes={classes.slice(0, 4)} />
      </Section>
    </Page>
  );
};
