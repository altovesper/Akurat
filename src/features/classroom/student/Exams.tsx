'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom } from '../data';
import { activeClasses, attemptGrade, canTake, examUntil, finishedAttempts, percent, phase, runningAttempt } from '../lookup';
import { Page } from '../shell/Page';
import { clock, dayKey, dayNumber, shortDay, when, whenInside } from '../time';
import type { Exam, Klass } from '../types';
import { useSheet } from '../ui/Sheet';
import { Icon } from '../ui/icons';
import { CodeInput, Mark, NumberTile, Row, classColor, codeClass, useNow, usePages, type CodeState } from '../ui/kit';
import { Line } from '../ui/rich';
import { canFullscreen, enterFullscreen } from '../exam/fullscreen';
import { keepSheet } from '../exam/sheet-store';
import { ExamHowTo, useTarget } from './sheets';

const HINT = 'Enam huruf atau angka. Huruf besar atau kecil sama saja.';

const Checks: FC<{ exam: Exam; name: string }> = ({ exam, name }) => {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine);
    read();
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);
  const rows: Array<[string, string, boolean]> = [
    ['Peserta', name, true],
    ['Internet', online ? 'Tersambung' : 'Terputus. Sambungkan dulu.', online],
    ...(exam.guards.fullscreen ? [['Layar penuh', canFullscreen() ? 'Bisa dipakai' : 'Tidak didukung perangkat ini. Kamu tetap bisa ikut.', canFullscreen()] as [string, string, boolean]] : []),
  ];
  return (
    <ul className="ceku" aria-live="polite">
      {rows.map(([label, value, ok]) => (
        <li key={label} className={ok ? '' : 'prg'}>
          <Icon name={ok ? 'check' : 'offline'} />
          <span>{label}</span>
          <em>{value}</em>
        </li>
      ))}
    </ul>
  );
};

/** What the student agrees to, and whether the device is ready, before the clock starts. */
const Rules: FC<{ exam: Exam; klass: Klass; code: string; onBack: () => void }> = ({ exam: e, klass: k, code, onBack }) => {
  const { me } = useRoom();
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const router = useRouter();
  const running = !!runningAttempt(e);
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => start.current?.focus({ preventScroll: true }), []);
  const { fullscreen, maxLeaves } = e.guards;
  const adaptive = e.mode === 'adaptive';
  const begin = async () => {
    const full = await enterFullscreen(!!fullscreen);
    const sheet = await act('exam.start', { code });
    if (!sheet) {
      if (document.fullscreenElement) void document.exitFullscreen();
      return;
    }
    if (fullscreen && !full) toast('Layar penuh tidak tersedia di sini. Pindah tab tetap dicatat.');
    keepSheet(sheet);
    router.push(`/ujian/${e.id}/session`);
  };
  return (
    <div className="fokus br atr2">
      <section className="papan" style={tint(classColor(k))}>
        <Board spec={text(e.questions && !adaptive ? e.questions : k.subject)} color={classColor(k)} cell={[13, 7.5]} carry />
      </section>
      <div className="isi">
        <div className="jejak">
          <button type="button" className="blk" onClick={onBack}>
            <Icon name="left" />
            Ganti kode
          </button>
        </div>
        <div className="tgh">
          <h1>
            <Line>{e.title}</Line>
          </h1>
          <p className="p">
            {k.subject} {k.name}, {k.teacher.name}
          </p>
          <dl className="tga">
            <div>
              <dd>{adaptive ? e.topics.length || '1' : e.questions}</dd>
              <dt>{adaptive ? 'topik' : 'soal'}</dt>
            </div>
            <div>
              <dd>{e.minutes}</dd>
              <dt>menit</dt>
            </div>
            {e.closesAt && (
              <div>
                <dd>{clock(e.closesAt)}</dd>
                <dt>ditutup</dt>
              </div>
            )}
          </dl>
          <ul className="prl">
            {fullscreen && <Rule icon="screen" title="Ujian memenuhi layar" body="Tab dan aplikasi lain tertutup sampai kamu selesai." />}
            {maxLeaves ? <Rule icon="eye" title={`Keluar layar dihitung, paling banyak ${maxLeaves} kali`} body="Lebih dari itu, ujianmu langsung terkirim. Memuat ulang halaman tidak dihitung." /> : fullscreen ? <Rule icon="eye" title="Keluar layar dicatat" body="Gurumu melihat berapa kali kamu keluar dari layar ujian." /> : null}
            {adaptive && <Rule icon="speed" title="Soalnya mengikuti jawabanmu" body="Tiap topik punya tiga soal. Jawaban yang sudah dikirim tidak bisa diubah lagi." />}
            <Rule icon="clock" title="Waktu jalan terus sejak kamu mulai" body="Jawabanmu tersimpan sendiri, juga saat internet putus." />
            {e.maxAttempts !== 1 && <Rule icon="history" title={e.maxAttempts ? `Bisa dikerjakan ${e.maxAttempts} kali` : 'Bisa dikerjakan berulang kali'} body={`Kamu sudah mengerjakan ${finishedAttempts(e).length} kali. Yang dipakai hasil terakhir.`} />}
          </ul>
          <Checks exam={e} name={me.name} />
        </div>
        <div className="bwh">
          <button ref={start} type="button" className="btn bsr" disabled={busy} onClick={() => void begin()}>
            {busy ? 'Menyiapkan soal' : running ? 'Lanjutkan ujian' : 'Mulai ujian'}
          </button>
        </div>
      </div>
    </div>
  );
};
const Rule: FC<{ icon: 'screen' | 'eye' | 'clock' | 'speed' | 'history'; title: string; body: string }> = ({ icon, title, body }) => (
  <li>
    <Icon name={icon} />
    <div>
      <b>{title}</b>
      <p>{body}</p>
    </div>
  </li>
);

export const StudentExams: FC = () => {
  const room = useRoom();
  const go = useTarget();
  const router = useRouter();
  const { act, busy } = useAct();
  const { open, toast } = useSheet();
  const [code, setCode] = useState('');
  const [state, setState] = useState<CodeState>('typing');
  const [hint, setHint] = useState(HINT);
  const [found, setFound] = useState<string | null>(null);
  const hintId = useId();
  const form = useRef<HTMLFormElement>(null);
  useNow();
  const classes = new Map(activeClasses(room).map((k) => [k.id, k]));
  const exams = room.exams.filter((e) => classes.has(e.classId) || (finishedAttempts(e).length > 0 && room.classes.some((k) => k.id === e.classId)));
  const classOf = (e: Exam) => room.classes.find((k) => k.id === e.classId)!;

  // The explanation opens by itself once. The account remembers it, not the device.
  const seen = room.me.examIntroSeen;
  useEffect(() => {
    if (seen || room.me.role !== 'student') return;
    const timer = setTimeout(() => {
      open(<ExamHowTo />, 'sdg');
      void act('profile.examIntro', {}, { quiet: true });
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const type = (value: string) => {
    setCode(value);
    setState('typing');
    setHint(HINT);
  };
  const check = async (e: FormEvent) => {
    e.preventDefault();
    const result = await act('exam.find', { code });
    if (!result) return;
    if (result.state === 'ok') {
      setState('ok');
      setFound(result.examId);
      window.scrollTo(0, 0);
      return;
    }
    setState(result.state === 'used' ? 'known' : 'wrong');
    setHint(
      result.state === 'early'
        ? `Ujian ini baru dibuka ${whenInside(result.opensAt)}.`
        : {
            unknown: 'Kode itu tidak ditemukan. Cek lagi hurufnya, atau tanya gurumu.',
            outside: 'Ujian ini untuk kelas lain. Gabung dulu ke kelasnya lewat halaman Kelas.',
            closed: 'Ujian dengan kode itu sudah ditutup.',
            used: 'Ujian ini sudah kamu kirim. Hasilnya ada di daftar yang sudah kamu kerjakan.',
          }[result.state],
    );
  };

  const chosen = found ? exams.find((e) => e.id === found) : undefined;
  const current = exams.filter((e) => canTake(e));
  const coming = exams.filter((e) => phase(e) === 'soon').sort((a, b) => a.opensAt!.localeCompare(b.opensAt!));
  const done = exams.filter((e) => finishedAttempts(e).length > 0).sort((a, b) => (finishedAttempts(b).at(-1)!.finishedAt ?? '').localeCompare(finishedAttempts(a).at(-1)!.finishedAt ?? ''));
  const [rows, pager] = usePages(done);
  if (chosen)
    return (
      <Page title={chosen.title} scene="exam" className="penuhu">
        <Rules
          exam={chosen}
          klass={classOf(chosen)}
          code={code}
          onBack={() => {
            setFound(null);
            type('');
          }}
        />
      </Page>
    );
  return (
    <Page title="Ujian" scene="exam">
      <div className="ud uj7">
        <section>
          <h1>
            Masukkan <Mark>kode ujian.</Mark>
          </h1>
          <p className="p ujp">Gurumu menulisnya di papan saat ujian dibuka.</p>
          <form ref={form} className={`kf ${codeClass(state)}`} onSubmit={check}>
            <CodeInput size={6} value={code} state={state} onChange={type} label="Kode ujian" hintId={hintId} />
            <p id={hintId} role="status">
              {hint}
            </p>
            <div className="br2 ujb">
              <button className="btn bsr" disabled={code.length < 4 || busy}>
                {busy ? 'Memeriksa' : 'Lanjut'}
              </button>
              <button type="button" className="lk" onClick={() => open(<ExamHowTo />, 'sdg')}>
                <Icon name="info" />
                Cara kerja ujian
              </button>
            </div>
          </form>
        </section>
        <aside>
          {current.map((e) => {
            const [k, running] = [classOf(e), !!runningAttempt(e)];
            return (
              <button
                key={e.id}
                type="button"
                className="ujc"
                style={tint(classColor(k))}
                onClick={() => {
                  if (running) return router.push(`/ujian/${e.id}/session`);
                  form.current?.querySelector('input')?.focus();
                  toast('Ketik kode yang ditulis gurumu di papan.');
                }}>
                <Board spec={text(running ? 'Lanjut' : e.mode === 'fixed' && e.questions ? e.questions : k.subject)} color={classColor(k)} cell={[6.5, 5]} />
                <span>
                  <small>{running ? 'Sedang kamu kerjakan' : examUntil(e)}</small>
                  <b>
                    <Line>{e.title}</Line>
                  </b>
                  <small>
                    {k.subject}, {e.mode === 'fixed' && e.questions ? `${e.questions} soal, ` : ''}
                    {e.minutes} menit
                  </small>
                </span>
              </button>
            );
          })}
          {coming.length > 0 && <h2>Akan datang</h2>}
          {coming.map((e) => (
            <Row
              key={e.id}
              tile={
                <NumberTile color={classColor(classOf(e))} look="md1" caption={shortDay(dayKey(e.opensAt!))}>
                  {dayNumber(dayKey(e.opensAt!))}
                </NumberTile>
              }
              title={e.title}
              sub={`${classOf(e).subject}, ${e.minutes} menit`}
              end={when(e.opensAt!)}
              onClick={() => go({ sheet: 'exam', id: e.id })}
            />
          ))}
          {done.length > 0 ? (
            <>
              <h2>Sudah kamu kerjakan</h2>
              {rows.map((e) => {
                const g = e.released ? attemptGrade(e) : undefined;
                const at = finishedAttempts(e).at(-1)!.finishedAt;
                return (
                  <Row
                    key={e.id}
                    href={`/ujian/${e.id}`}
                    tile={
                      <NumberTile color={classColor(classOf(e))} look={g ? '' : 'md1'}>
                        {g ? percent(g) : <Icon name="check" />}
                      </NumberTile>
                    }
                    title={e.title}
                    sub={`${classOf(e).subject}${at ? `, ${whenInside(at, false)}` : ''}${g ? '' : '. Hasil belum dibuka'}`}
                  />
                );
              })}
              {pager}
            </>
          ) : (
            <>
              <h2>Nanti urutannya begini</h2>
              <ol className="cra">
                {[
                  ['Tunggu kodenya', 'Gurumu menulisnya di papan.'],
                  ['Cek perangkatmu', 'Internet dan layar penuh diperiksa sebelum mulai.'],
                  ['Kerjakan sampai selesai', 'Jawabanmu tersimpan sendiri.'],
                ].map(([b, s]) => (
                  <li key={b}>
                    <b>{b}</b>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {!classes.size && (
            <p className="p">
              Ujian datang dari kelas. <Link className="lk" href="/kelas">Masukkan kode kelasmu dulu</Link>
            </p>
          )}
        </aside>
      </div>
    </Page>
  );
};
