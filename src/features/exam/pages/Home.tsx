'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, FormEvent, ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { count, millis } from '@/features/admin/format';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { canFullscreen, enterFullscreen } from '@/features/classroom/exam/fullscreen';
import { Page } from '@/features/classroom/shell/Page';
import { clock, dayKey, dayNumber, shortDay, when, whenInside } from '@/features/classroom/time';
import { Icon, type IconName } from '@/features/classroom/ui/icons';
import { CodeInput, FaceBoard, Mark, NumberTile, Row, Section, codeClass, useNow, type CodeState } from '@/features/classroom/ui/kit';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { useLivePoll } from '@/hooks/useLivePoll';
import { firstName, identityState, isOpen, isoDay, missingFrom, useCall, useOpenExams, useParticipant, usePastExams, useWallet, Refusal, type OpenExam } from '../data';
import { Road, RoadKey, legsOf, roadWords, type Leg } from '../Road';

const HINT = 'Huruf besar atau kecil sama saja.';
interface Plan {
  id: string;
  title: string;
  totalStages: number;
  questionsPerStage: number;
  durationPerStage: number;
  breakDuration: number;
}
interface Preview {
  preview: true;
  exam: Plan;
  cost: number;
  balance: number | null;
  startsNow: boolean;
}
interface Joined {
  sessionId: string;
  status: string;
  resumed: boolean;
}

const Point: FC<{ icon: IconName; title: string; children: ReactNode }> = ({ icon, title, children }) => (
  <li>
    <Icon name={icon} />
    <div>
      <b>{title}</b>
      <p>{children}</p>
    </div>
  </li>
);

export const DeviceCheck: FC<{ brief?: boolean }> = ({ brief }) => {
  const { me } = useParticipant();
  const [online, setOnline] = useState(true);
  const [full, setFull] = useState(true);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine);
    read();
    setFull(canFullscreen());
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, []);
  const rows: Array<[string, string, boolean]> = [
    ['Peserta', me?.displayName || 'Belum ada nama', !!me?.displayName],
    ['Internet', online ? 'Tersambung' : 'Terputus. Sambungkan dulu.', online],
    ['Layar penuh', full ? 'Bisa dipakai' : 'Tidak didukung perangkat ini. Kamu tetap bisa ikut.', full],
  ];
  if (brief && rows.every(([, , ok]) => ok)) return null;
  return (
    <ul className="ceku" aria-live="polite">
      {rows
        .filter(([, , ok]) => !brief || !ok)
        .map(([label, value, ok]) => (
          <li key={label} className={ok ? '' : 'prg'}>
            <Icon name={ok ? 'check' : 'offline'} />
            <span>{label}</span>
            <em>{value}</em>
          </li>
        ))}
    </ul>
  );
};

/** What the participant agrees to, before a token is used and before the clock starts. */
const Entry: FC<{ found: Preview; code: string; onBack: () => void; onJoined: (joined: Joined) => void }> = ({ found, code, onBack, onJoined }) => {
  const { exam: e, cost, balance, startsNow } = found;
  const { call } = useCall();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => start.current?.focus({ preventScroll: true }), []);
  const join = async () => {
    setBusy(true);
    setProblem('');
    if (startsNow) await enterFullscreen(true);
    try {
      onJoined(await call<Joined>('/api/msat/join', { method: 'POST', body: { code } }));
    } catch (error) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      setProblem(error instanceof Refusal ? error.message : 'Belum bisa masuk. Coba lagi.');
      setBusy(false);
    }
  };
  return (
    <main id="main-content" className="penuhu">
      <div className="fokus br atr2">
        <section className="papan e-room" style={tint('biru')}>
          <Board spec={text(e.totalStages * e.questionsPerStage)} color="biru" cell={[13, 7.5]} carry />
          <p>soal</p>
        </section>
        <div className="isi">
          <div className="jejak">
            <button type="button" className="blk" onClick={onBack}>
              <Icon name="left" />
              Ganti kode
            </button>
          </div>
          <div className="tgh">
            <h1>{e.title}</h1>
            <dl className="tga">
              <div>
                <dd>{e.totalStages}</dd>
                <dt>tahap</dt>
              </div>
              <div>
                <dd>{e.questionsPerStage}</dd>
                <dt>soal tiap tahap</dt>
              </div>
              <div>
                <dd>{e.durationPerStage}</dd>
                <dt>menit tiap tahap</dt>
              </div>
            </dl>
            <ul className="prl">
              {cost > 0 && (
                <Point icon="coin" title={`Memakai ${cost} token`}>
                  Saldomu {count(balance ?? 0)}, sisa {count((balance ?? 0) - cost)} setelah masuk. Token yang sudah terpakai tidak kembali.
                </Point>
              )}
              <Point icon="screen" title="Ujian memenuhi layar">
                Pindah tab atau aplikasi dicatat. Lebih dari 3 kali, ujianmu dihentikan.
              </Point>
              <Point icon="lock" title="Tahap yang sudah dikirim tidak bisa dibuka lagi">
                {e.breakDuration > 0 ? `Di antara dua tahap ada istirahat ${e.breakDuration} menit.` : 'Tahap berikutnya langsung dimulai.'}
              </Point>
              <Point icon="clock" title="Waktu jalan terus sejak tahap dimulai">
                Jawabanmu tersimpan sendiri, juga saat internet putus.
              </Point>
            </ul>
            <DeviceCheck brief />
          </div>
          <div className="bwh">
            {problem && (
              <p className="slh" role="alert">
                {problem}
              </p>
            )}
            <button ref={start} type="button" className="btn bsr" disabled={busy} onClick={() => void join()}>
              {busy ? 'Menyiapkan' : startsNow ? 'Mulai ujian' : 'Masuk ruang tunggu'}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
};

/** Everyone starts together. The number of people in the room is the only thing that moves. */
const Waiting: FC<{ sessionId: string; title: string; onLeave: () => void }> = ({ sessionId, title, onLeave }) => {
  const { call } = useCall();
  const router = useRouter();
  const [people, setPeople] = useState(1);
  const [online, setOnline] = useState(true);
  const [full, setFull] = useState(false);
  const going = useRef(false);
  const look = useCallback(async () => {
    if (going.current) return;
    try {
      const s = await call<{ status: string; waitingCount: number; examStarted: boolean; exam: { title: string } | null }>(`/api/msat/sessions/${sessionId}`);
      setOnline(true);
      if (s.status === 'in_progress' || (s.status === 'waiting' && s.examStarted)) {
        going.current = true;
        router.push(`/exam/session/${sessionId}`);
      } else if (s.status !== 'waiting') onLeave();
      else setPeople(Math.max(1, s.waitingCount));
    } catch (error) {
      if (error instanceof Refusal && error.status === 404) onLeave();
      else setOnline(false);
    }
  }, [call, sessionId, router, onLeave]);
  useEffect(() => void look(), [look]);
  useLivePoll(look, 3000);
  useEffect(() => {
    const read = () => setFull(!!document.fullscreenElement);
    read();
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, []);
  return (
    <main id="main-content" className="penuhu">
      <div className="fokus br atr2">
        <section className="papan e-room" style={tint('biru')}>
          <Board spec={text(people)} color="biru" cell={[13, 7.5]} carry />
          <p role="status">{people === 1 ? 'Baru kamu di ruang tunggu' : `${people} orang di ruang tunggu, termasuk kamu`}</p>
        </section>
        <div className="isi">
          <div className="jejak">
            <button type="button" className="blk" onClick={onLeave}>
              <Icon name="left" />
              Beranda
            </button>
          </div>
          <div className="tgh">
            <h1>Kamu sudah di ruang tunggu.</h1>
            <p className="p">{title ? `${title} dimulai` : 'Ujiannya dimulai'} bersama-sama oleh pengawas. Biarkan halaman ini terbuka, soalnya muncul sendiri.</p>
            <DeviceCheck />
            {!online && (
              <p className="slh" role="alert">
                Internetmu terputus. Tempatmu tetap aman, halaman ini menyambung sendiri.
              </p>
            )}
          </div>
          <div className="bwh">
            {!full && canFullscreen() && (
              <button type="button" className="btn bsr" onClick={() => void enterFullscreen(true)}>
                Nyalakan layar penuh
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};

/** The participant card: who sits the exam, and what the exam room will check. */
const Card: FC<{ tokens: number | null }> = ({ tokens }) => {
  const { me } = useParticipant();
  if (!me) return null;
  const state = identityState(me);
  return (
    <Link href="/exam/profile" className="e-card" style={tint('biru')} aria-label={`Kartu peserta ${me.displayName}. ${state.say}. Buka data diri`}>
      <FaceBoard me={{ name: me.displayName || 'Peserta', photo: me.photoURL }} color="biru" />
      <span>
        <small>Kartu peserta</small>
        <b>{me.displayName || 'Belum ada nama'}</b>
        <em>{me.identityNumber ? `${me.identityType === 'Lainnya' ? 'Nomor' : me.identityType} ${me.identityNumber}` : 'Nomor identitas belum diisi'}</em>
        {me.institution && <em>{me.institution}</em>}
      </span>
      <span className="ft">
        <em>
          <Icon name={state.tone === 'ok' ? 'check' : state.tone === 'bad' ? 'warning' : 'clock'} />
          {state.say}
        </em>
        {tokens !== null && <em>{count(tokens)} token</em>}
      </span>
    </Link>
  );
};

const sample: Leg[] = [
  { node: 'stage1_medium', right: { knowing: 4, applying: 3, reasoning: 2 } },
  { node: 'stage2_tinggi', right: { knowing: 3, applying: 2, reasoning: 1 } },
  { node: 'stage3_medium_tinggi', right: { knowing: 4, applying: 3, reasoning: 2 } },
];

export const ExamHome: FC = () => {
  const router = useRouter();
  const { me } = useParticipant();
  const { toast } = useSheet();
  const { call } = useCall();
  const open = useOpenExams();
  const past = usePastExams();
  const wallet = useWallet();
  const [code, setCode] = useState('');
  const [state, setState] = useState<CodeState>('typing');
  const [hint, setHint] = useState(HINT);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Preview | null>(null);
  const [room, setRoom] = useState<{ id: string; title: string } | null>(null);
  const hintId = useId();
  useNow();
  useEffect(() => {
    const given = new URLSearchParams(window.location.search).get('kode');
    if (given)
      setCode(
        given
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 12)
      );
  }, []);

  const go = useCallback(
    (joined: Joined, title = '') => {
      const { sessionId: id, status } = joined;
      if (status === 'completed') return router.push(`/exam/results/${id}`);
      if (status === 'on_break') return router.push(`/exam/break/${id}`);
      if (status === 'in_progress') return router.push(`/exam/session/${id}`);
      setRoom({ id, title });
      window.scrollTo(0, 0);
    },
    [router]
  );
  const leave = useCallback(() => {
    setRoom(null);
    setFound(null);
    void open.mutate();
    void past.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const check = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await call<Preview | (Joined & { exam: Plan })>('/api/msat/join', { method: 'POST', body: { code, preview: true } });
      if ('preview' in result) {
        setState('ok');
        setFound(result);
        window.scrollTo(0, 0);
      } else {
        if (result.status === 'completed') toast('Ujian ini sudah kamu kerjakan. Ini hasilnya.');
        go(result, result.exam?.title);
      }
    } catch (error) {
      setState('wrong');
      setHint(error instanceof Refusal ? (error.status === 404 ? 'Kode itu tidak ditemukan. Cek lagi hurufnya, atau tanya penyelenggaramu.' : error.message) : 'Belum bisa memeriksa kodenya. Coba lagi.');
    }
    setBusy(false);
  };

  if (room) return <Waiting sessionId={room.id} title={room.title} onLeave={leave} />;
  if (found)
    return (
      <Entry
        found={found}
        code={code}
        onBack={() => {
          setFound(null);
          setCode('');
          setState('typing');
          setHint(HINT);
        }}
        onJoined={(joined) => go(joined, found.exam.title)}
      />
    );

  const exams = open.data?.exams ?? [];
  const running = exams.filter((e) => e.sessionId && ['waiting', 'in_progress', 'on_break'].includes(e.sessionStatus ?? ''));
  const coming = exams.filter((e) => !e.sessionId);
  const history = past.data?.history ?? [];
  const last = history.find((h) => h.resultsReleased && h.stageResponses.length);
  const held = history.filter((h) => !h.resultsReleased);
  const orders = (wallet.data?.orders ?? []).filter(isOpen);
  const missing = missingFrom(me);
  const w = wallet.data;
  const short = !!w?.paywallEnabled && w.tokenBalance < w.joinCost;
  const legs = last ? legsOf(last.stageResponses, last.stagePath) : sample;
  const facts = (e: OpenExam) => `${e.totalStages * e.questionsPerStage} soal, ${e.totalStages * e.durationPerStage + (e.totalStages - 1) * e.breakDuration} menit`;

  return (
    <Page title="AKURAT Exam" scene="examHome">
      <div className="ud uj7 e-home">
        <section>
          <h1>
            Masukkan <Mark color="#1e82ff">kode ujian.</Mark>
          </h1>
          <p className="p ujp">Halo {firstName(me?.displayName ?? '')}, kodenya kamu dapat dari penyelenggara ujian.</p>
          <form className={`kf ${codeClass(state)}`} onSubmit={check}>
            <CodeInput
              size={6}
              most={12}
              color="biru"
              value={code}
              state={state}
              onChange={(v) => {
                setCode(v);
                setState('typing');
                setHint(HINT);
              }}
              label="Kode ujian"
              hintId={hintId}
            />
            <p id={hintId} role="status">
              {hint}
            </p>
            <div className="br2 ujb">
              <button className="btn bsr" disabled={code.length < 4 || busy}>
                {busy ? 'Memeriksa' : 'Lanjut'}
              </button>
              <Link className="lk" href="/exam/info">
                <Icon name="info" />
                Cara kerja ujian
              </Link>
            </div>
          </form>
        </section>
        <aside>
          {running.map((e) => (
            <button key={e.id} type="button" className="ujc" style={tint('malam')} onClick={() => go({ sessionId: e.sessionId!, status: e.sessionStatus!, resumed: true }, e.title)}>
              <Board spec={text('Lanjut')} color="malam" cell={[6.5, 5]} />
              <span>
                <small>{e.sessionStatus === 'waiting' ? 'Kamu sudah di ruang tunggu' : e.sessionStatus === 'on_break' ? 'Kamu sedang istirahat' : 'Sedang kamu kerjakan'}</small>
                <b>{e.title}</b>
              </span>
            </button>
          ))}
          <Card tokens={w?.paywallEnabled ? w.tokenBalance : null} />
          {(missing.length > 0 || short || orders.length > 0 || held.length > 0) && (
            <div className="e-todo">
              {missing.length > 0 && (
                <Row
                  tile={
                    <NumberTile color="merah" look="md1">
                      <Icon name="identity" />
                    </NumberTile>
                  }
                  title="Lengkapi data dirimu"
                  sub={`Belum ada ${missing.length > 2 ? `${missing.length} isian` : missing.join(' dan ')}. Dipakai di sertifikat.`}
                  href="/exam/profile"
                />
              )}
              {short && !orders.length && (
                <Row
                  tile={
                    <NumberTile color="kuning" look="md1">
                      <Icon name="coin" />
                    </NumberTile>
                  }
                  title="Tokenmu belum cukup"
                  sub={`Satu ujian memakai ${w!.joinCost} token, saldomu ${w!.tokenBalance}.`}
                  href="/exam/tokens"
                />
              )}
              {orders.slice(0, 2).map((o) => (
                <Row
                  key={o.id}
                  tile={
                    <NumberTile color="kuning" look="md1">
                      <Icon name={o.hasProof || o.reportedAtMs ? 'clock' : 'wallet'} />
                    </NumberTile>
                  }
                  title={o.hasProof || o.reportedAtMs ? 'Pembayaranmu sedang dicek' : `Bayar pesanan ${o.quantity} token`}
                  sub={o.hasProof || o.reportedAtMs ? `Pesanan ${o.quantity} token. Kamu dikabari begitu selesai.` : 'Pindai QRIS, lalu kirim buktinya.'}
                  href={`/exam/tokens/checkout/${o.id}`}
                />
              ))}
              {held.slice(0, 1).map((h) => (
                <Row
                  key={h.sessionId}
                  tile={
                    <NumberTile color="biru" look="md1">
                      <Icon name="clock" />
                    </NumberTile>
                  }
                  title={h.examTitle}
                  sub="Sudah terkirim. Hasilnya belum dibuka penyelenggara."
                  href={`/exam/results/${h.sessionId}`}
                />
              ))}
            </div>
          )}
          <h2>Jadwal ujian</h2>
          {coming.slice(0, 4).map((e) => {
            const at = isoDay(e.scheduledAt);
            const opened = !at || millis(at)! <= Date.now();
            return at ? (
              <Row
                key={e.id}
                tile={
                  <NumberTile color="biru" look={opened ? '' : 'md1'} caption={shortDay(dayKey(at))}>
                    {dayNumber(dayKey(at))}
                  </NumberTile>
                }
                title={e.title}
                sub={facts(e)}
                end={opened ? (e.closesAt ? `Sampai ${clock(e.closesAt)}` : 'Sudah dibuka') : when(at)}
                onClick={() => toast(opened ? 'Ketik kodenya untuk masuk.' : `Dibuka ${whenInside(at)}. Siapkan kodenya.`)}
              />
            ) : (
              <Row
                key={e.id}
                tile={
                  <NumberTile color="biru" look="md1">
                    <Icon name="exam" />
                  </NumberTile>
                }
                title={e.title}
                sub={facts(e)}
                end="Sudah dibuka"
                onClick={() => toast('Ketik kodenya untuk masuk.')}
              />
            );
          })}
          {!coming.length && <p className="p">{open.isLoading ? 'Memuat jadwal' : 'Belum ada ujian yang dijadwalkan.'}</p>}
        </aside>
      </div>
      <Section title={last ? `Jalanmu di ${last.examTitle}` : 'Soalnya menyesuaikan kemampuanmu'} href={last ? `/exam/results/${last.sessionId}` : '/exam/info'} more={last ? 'Lihat hasilnya' : 'Coba sendiri jalurnya'}>
        <p className="p e-lead">
          {last
            ? `Skormu ${last.finalScore}, predikat ${last.predikat}. Titik berwarna adalah jawabanmu yang benar.`
            : 'Contoh satu peserta: benar 9 dari 12 di tahap pertama, lalu soalnya naik ke tingkat tinggi. Predikatnya ditentukan jalur yang dilewati.'}
        </p>
        <Road legs={legs} label={roadWords(legs)} />
        <RoadKey />
      </Section>
    </Page>
  );
};
