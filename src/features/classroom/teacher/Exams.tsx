'use client';

import Link from 'next/link';
import { FC, useEffect, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom } from '../data';
import { activeClasses, byId, phase } from '../lookup';
import { Page } from '../shell/Page';
import { clock, dayInside, dayKey, dayNumber, shortDate, shortDay, today, whenInside } from '../time';
import type { Exam, Klass } from '../types';
import { Ask, useSheet } from '../ui/Sheet';
import { Head, NumberTile, Row, classColor, useNow, usePages } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Line } from '../ui/rich';
import { Dots } from './Classes';
import { ClassSheet, CodeSheet, className } from './forms';

/** Seconds that run down on their own, so the page itself stays still. */
export const TimeLeft: FC<{ until: string }> = ({ until }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return <>{s >= 3600 ? `${Math.floor(s / 3600)} jam ${Math.floor((s % 3600) / 60)} menit lagi` : `${two(Math.floor(s / 60))}.${two(s % 60)} lagi`}</>;
};
export function useCloseExam() {
  const { act } = useAct();
  const { open, close, toast } = useSheet();
  return (e: Exam, students: number) =>
    open(
      <Ask
        title="Tutup ujian ini?"
        confirm="Tutup ujian"
        onConfirm={async () => {
          if (!(await act('exam.setStatus', { id: e.id, status: 'closed' }))) return;
          close();
          toast('Ujian ditutup.');
        }}
      >
        <p>
          {e.working ? `${e.working} siswa masih mengerjakan` : 'Tidak ada yang sedang mengerjakan'} dan {Math.max(0, students - e.finished - e.working)} belum masuk. Jawaban yang sudah tersimpan akan langsung dikirim, dan kodenya tidak bisa dipakai
          lagi.
        </p>
      </Ask>,
      'kcl'
    );
}

export const LiveExam: FC<{ exam: Exam; klass: Klass }> = ({ exam: e, klass: k }) => {
  const ask = useCloseExam();
  const { open } = useSheet();
  const code = e.code ?? '';
  const rest = Math.max(0, k.students - e.finished - e.working);
  return (
    <article className="lgs" style={tint(classColor(k))}>
      <div className="lg1">
        <div>
          <h2>
            <Line>{e.title}</Line>
          </h2>
          <p>
            {className(k)}
            {e.closesAt ? (
              <>
                , ditutup {dayKey(e.closesAt) === today() ? `jam ${clock(e.closesAt)}` : whenInside(e.closesAt)}. <TimeLeft until={e.closesAt} />
              </>
            ) : (
              ', dibuka sampai kamu tutup'
            )}
          </p>
        </div>
        <button
          type="button"
          className="kdb"
          onClick={() =>
            open(
              <CodeSheet title={e.title} code={code} color={classColor(k)}>
                Buka AKURAT, pilih Ujian, lalu ketik kode ini.
              </CodeSheet>,
              'lbr'
            )
          }
        >
          <strong>{code}</strong>
          <span className="sr">Tampilkan kode besar</span>
        </button>
      </div>
      <Dots done={e.finished} busy={e.working} total={k.students} label={`${e.finished} selesai, ${e.working} mengerjakan, ${rest} belum masuk`} />
      <p className="kttk">
        <span className="selesai">{e.finished} selesai</span>
        <span className="kerja">{e.working} mengerjakan</span>
        <span className="belum">{rest} belum masuk</span>
      </p>
      <div className="br2">
        <Link className="btn ptk" href={`/teacher/ujian/${e.id}`}>
          Lihat jawaban
        </Link>
        <button type="button" className="btn grs" onClick={() => ask(e, k.students)}>
          Tutup ujian
        </button>
      </div>
    </article>
  );
};

export const Planned: FC<{ exam: Exam; klass: Klass }> = ({ exam: e, klass: k }) => {
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const draft = e.status === 'draft';
  const day = e.opensAt ? dayKey(e.opensAt) : null;
  const start = async (now: boolean) => {
    if (!(await act('exam.setStatus', { id: e.id, status: 'active', now }))) return;
    toast(now ? `Dibuka. Kodenya ${e.code}.` : `Dijadwalkan ${e.opensAt ? whenInside(e.opensAt) : ''}. Siswa mendapat kabar.`);
  };
  const remove = () =>
    open(
      <Ask
        title="Hapus ujian ini?"
        confirm="Hapus ujian"
        danger
        onConfirm={async () => {
          if (!(await act('exam.remove', { id: e.id }))) return;
          close();
          toast('Ujian dihapus.');
        }}
      >
        <p>Belum ada siswa yang mengerjakan. Soal di bank soalmu tidak ikut terhapus.</p>
      </Ask>,
      'kcl'
    );
  return (
    <article className="kpr" style={tint(classColor(k))}>
      <NumberTile color={classColor(k)} look="md1" caption={day ? shortDay(day) : undefined}>
        {day ? dayNumber(day) : <Icon name="exam" />}
      </NumberTile>
      <div>
        <b>
          <Line>{e.title}</Line>
        </b>
        <small>
          {className(k)}, {e.minutes} menit, {e.questions ? `${e.questions} soal` : 'belum ada soal'}. {draft ? 'Masih draf.' : `Dibuka ${e.opensAt ? whenInside(e.opensAt) : ''}, kode ${e.code}.`}
        </small>
        <div className="br2">
          {e.questions > 0 && (
            <button type="button" className="btn kc1" disabled={busy} onClick={() => void start(true)}>
              Buka sekarang
            </button>
          )}
          {draft && e.questions > 0 && day && day >= today() && new Date(e.opensAt!).getTime() > Date.now() && (
            <button type="button" className="btn l kc1" disabled={busy} onClick={() => void start(false)}>
              Jadwalkan
            </button>
          )}
          <Link className="btn l kc1" href={`/teacher/ujian/buat?id=${e.id}`}>
            {e.questions ? 'Ubah' : 'Pilih soalnya'}
          </Link>
          <button type="button" className="btn l kc1" onClick={remove}>
            Hapus
          </button>
        </div>
      </div>
    </article>
  );
};

export const TeacherExams: FC = () => {
  const room = useRoom();
  const { open } = useSheet();
  useNow();
  const classes = byId(room.classes);
  const all = room.exams.filter((e) => classes.has(e.classId));
  // The busiest first, then the one opened last, whose code is still being handed out.
  const live = all.filter((e) => phase(e) === 'open').sort((a, b) => b.working - a.working || (b.opensAt ?? '').localeCompare(a.opensAt ?? ''));
  const planned = all.filter((e) => ['draft', 'soon'].includes(phase(e))).sort((a, b) => (a.opensAt ?? '9').localeCompare(b.opensAt ?? '9'));
  const over = all.filter((e) => phase(e) === 'over').sort((a, b) => (b.closesAt ?? b.opensAt ?? '').localeCompare(a.closesAt ?? a.opensAt ?? ''));
  const [running, livePager] = usePages(live, 2);
  const [rows, pager] = usePages(over);
  const [soon, soonPager] = usePages(planned, 4);
  const ready = activeClasses(room).length > 0;
  if (!all.length)
    return (
      <Page title="Ujian" scene="teacherExams">
        <Head title="Ujian" />
        <section className="ksg bsk2" style={tint('merah')}>
          <div className="ksp">
            <Board spec={text('10')} color="merah" cell={[10, 7]} />
          </div>
          <div>
            <h2>{ready ? 'Ujian pertamamu, sekitar lima menit.' : 'Ujian menunggu kelas pertamamu.'}</h2>
            <ol className="cra">
              <li>
                <b>Pilih soalnya</b>
                <span>Dari bank soal, atau buat di tempat.</span>
              </li>
              <li>
                <b>Atur pengamannya</b>
                <span>Layar penuh, batas keluar layar, dan kalkulator.</span>
              </li>
              <li>
                <b>Tulis kodenya di papan</b>
                <span>Nilai dan salah paham siswa muncul sendiri.</span>
              </li>
            </ol>
            {ready ? (
              <Link className="btn" href="/teacher/ujian/buat">
                Buat ujian
              </Link>
            ) : (
              <button type="button" className="btn" onClick={() => open(<ClassSheet />)}>
                Buat kelas dulu
              </button>
            )}
          </div>
        </section>
      </Page>
    );
  return (
    <Page title="Ujian" scene="teacherExams">
      <Head
        title="Ujian"
        action={
          <Link className="btn sbl" href="/teacher/ujian/buat">
            <Icon name="add" />
            Buat
          </Link>
        }
      />
      {live.length > 0 && (
        <section className="ujl">
          {running.map((e) => (
            <LiveExam key={e.id} exam={e} klass={classes.get(e.classId)!} />
          ))}
          {livePager}
        </section>
      )}
      <section className="dk">
        <div>
          <h2>Disiapkan</h2>
          {soon.map((e) => (
            <Planned key={e.id} exam={e} klass={classes.get(e.classId)!} />
          ))}
          {!planned.length && <p className="p">Tidak ada ujian yang sedang disiapkan.</p>}
          {soonPager}
        </div>
        <div>
          <h2>Sudah selesai</h2>
          {rows.map((e) => {
            const k = classes.get(e.classId)!;
            const at = e.closesAt ?? e.opensAt;
            return (
              <Row
                key={e.id}
                tile={
                  <NumberTile color={classColor(k)} look={e.average === null ? 'md1' : ''}>
                    {e.average ?? '-'}
                  </NumberTile>
                }
                title={e.title}
                sub={`${className(k)}${at ? `, ${dayKey(at) === today() ? dayInside(dayKey(at)) : shortDate(at)}` : ''}. ${!e.finished ? 'Tidak ada yang ikut' : e.released ? 'Hasil sudah dibuka' : 'Hasil belum dibuka'}`}
                href={`/teacher/ujian/${e.id}`}
              />
            );
          })}
          {!over.length && <p className="p">Belum ada.</p>}
          {pager}
        </div>
      </section>
    </Page>
  );
};
