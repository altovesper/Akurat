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
import { Head, Mark, NumberTile, Section, classColor, useNow } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Line } from '../ui/rich';
import { ClassCode, FirstClass, className, useMove, useTeacherTarget } from './forms';
import { ClassGrid } from './Classes';
import { useAdd } from './CreateMenu';
import { LiveExam } from './Exams';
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
            }}>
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
        }>
        {starting ? 'Kelasmu sudah jadi. Sekarang tinggal mengajak siswanya.' : waiting ? `${waiting} jawaban siswa menunggu dinilai${live.length ? ', dan ada ujian yang sedang berlangsung' : ''}.` : live.length ? 'Ada ujian yang sedang berlangsung.' : 'Semua jawaban siswa sudah dinilai.'}
      </Head>
      {starting && lonely ? (
        <>
          <ClassCode klass={lonely} title={`Kode ${className(lonely)}`}>
            Siswa mengetiknya di halaman Kelas. Kamu akan melihat namanya begitu mereka masuk.
          </ClassCode>
          <Steps done={agenda.length ? 3 : 1} />
        </>
      ) : (
        <section className={`dk nli ${live.length || unreleased.length ? '' : 'st1'}`}>
          <div>
            <div className="kpl">
              <h2>Jawaban yang masuk</h2>
            </div>
            <GradingStack />
          </div>
          {(live.length > 0 || unreleased.length > 0) && (
            <div className="ssp">
              {live.length > 0 && (
                <div className="kpl">
                  <h2>Sedang berlangsung</h2>
                </div>
              )}
              {live.slice(0, 2).map((e) => (
                <LiveExam key={e.id} exam={e} klass={known.get(e.classId)!} />
              ))}
              {unreleased.slice(0, 3).map((e) => (
                <Unreleased key={e.id} exam={e} color={classColor(known.get(e.classId)!)} klass={className(known.get(e.classId)!)} />
              ))}
            </div>
          )}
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
