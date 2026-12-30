'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { clock } from '@/features/admin/format';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { canFullscreen, enterFullscreen } from '@/features/classroom/exam/fullscreen';
import { countdown } from '@/features/classroom/time';
import { Icon } from '@/features/classroom/ui/icons';
import { MAX_TAB_VIOLATIONS } from '@/lib/msat-session';
import { Refusal, useCall, useParticipant } from '../data';
import { ExamQuestion, LETTERS, type Served } from '../ExamQuestion';
import { TOOL_NAME, Tools, type Tool } from '../Tools';

interface Standing {
  status: string;
  currentStage: number;
  violations: number;
  terminated: boolean;
  exam: { title: string; totalStages: number } | null;
}
interface Draft {
  answers: Record<string, string>;
  timeSpent: Record<string, number>;
  savedAtMs: number;
}
interface Paper {
  questions: Served[];
  serverNow: number;
  endsAt: number;
  draft: Draft | null;
}
interface Start {
  standing: Standing;
  questions: Served[];
  answers: Record<string, string>;
  spent: Record<string, number>;
  /** On this device's clock. */
  endsAt: number;
  /** Came back to a stage that was already running. */
  back: boolean;
}
interface Copy {
  answers: Record<string, string>;
  timeSpent: Record<string, number>;
  savedAt: number;
  stage: number;
}
const storeKey = (id: string) => `msat_exam_${id}`;
const keptCopy = (id: string): Copy | null => {
  try {
    return JSON.parse(localStorage.getItem(storeKey(id)) || 'null') as Copy | null;
  } catch {
    return null;
  }
};
const forget = (id: string) => {
  try {
    localStorage.removeItem(storeKey(id));
  } catch {
    /* nothing was kept */
  }
};
const only = <T,>(from: Record<string, T> | undefined, ids: Set<string>, fits: (v: T) => boolean) => Object.fromEntries(Object.entries(from ?? {}).filter(([k, v]) => ids.has(k) && fits(v))) as Record<string, T>;

export const ExamSession: FC<{ id: string }> = ({ id }) => {
  const router = useRouter();
  const { user } = useParticipant();
  const { call } = useCall();
  const [start, setStart] = useState<Start | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [lost, setLost] = useState(false);

  const elsewhere = useCallback(
    (status: unknown) => {
      if (status === 'completed') router.replace(`/exam/results/${id}`);
      else if (status === 'on_break') router.replace(`/exam/break/${id}`);
      else if (status === 'in_progress') return false;
      else router.replace('/exam');
      return true;
    },
    [router, id]
  );
  const load = useCallback(async () => {
    setLost(false);
    setProblem(null);
    try {
      const standing = await call<Standing>(`/api/msat/sessions/${id}`);
      if (standing.terminated) return void router.replace(`/exam/results/${id}`);
      if (elsewhere(standing.status)) return;
      const paper = await call<Paper>(`/api/msat/sessions/${id}/questions`);
      const ids = new Set(paper.questions.map((q) => q.id));
      // The newest of the two: what the server has, or what this device kept.
      const kept = keptCopy(id);
      const mine = kept && kept.stage === standing.currentStage ? kept : null;
      const local = mine && mine.savedAt > (paper.draft?.savedAtMs ?? 0) ? mine : null;
      setStart({
        standing,
        questions: paper.questions,
        answers: only(local?.answers ?? paper.draft?.answers, ids, (v) => (LETTERS as readonly string[]).includes(v)),
        spent: only(local?.timeSpent ?? paper.draft?.timeSpent, ids, (v: number) => Number.isFinite(v)),
        endsAt: Date.now() + (paper.endsAt - paper.serverNow),
        back: !!(mine || paper.draft),
      });
    } catch (error) {
      if (!(error instanceof Refusal) || error.status === 0 || error.status >= 500) return setLost(true);
      if (error.status === 404 || error.status === 403) return void router.replace('/exam');
      if (error.body.status && elsewhere(error.body.status)) return;
      setProblem(error.message);
    }
  }, [call, id, router, elsewhere]);
  const uid = user?.uid;
  useEffect(() => {
    if (uid) void load();
  }, [uid, load]);

  if (lost) return <DataTrouble retry={load} />;
  if (problem)
    return (
      <Closing board="?" color="biru" title="Soalnya belum bisa dibuka.">
        <p className="p">{problem}</p>
        <div className="br2">
          <button type="button" className="btn" onClick={() => void load()}>
            Coba lagi
          </button>
          <Link className="btn l" href="/exam">
            Kembali ke beranda
          </Link>
        </div>
      </Closing>
    );
  return start ? <Running id={id} start={start} /> : <PageLoader />;
};

export const Closing: FC<{ board: string; color: string; title: ReactNode; children: ReactNode; end?: ReactNode }> = ({ board, color, title, children, end }) => (
  <div className="fokus br">
    <section className="papan" style={tint(color)}>
      <Board spec={text(board)} color={color} cell={[13, 7.5]} carry />
    </section>
    <main className="isi" id="main-content">
      <div />
      <div className="akhir">
        <h1>{title}</h1>
        {children}
      </div>
      <div className="bwh">{end}</div>
    </main>
  </div>
);

/** `tab`: went to another window. `screen`: left full screen. `begin`: full screen is still off. */
type Gate = { reason: 'begin' | 'screen' } | { reason: 'tab'; seconds: number };

const Running: FC<{ id: string; start: Start }> = ({ id, start }) => {
  const { standing, questions, endsAt } = start;
  const router = useRouter();
  const { me } = useParticipant();
  const { call } = useCall();
  const stage = standing.currentStage;
  const stages = standing.exam?.totalStages ?? 3;

  const [answers, setAnswers] = useState(start.answers);
  const [at, setAt] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [size, setSize] = useState(1);
  const [online, setOnline] = useState(true);
  const [saved, setSaved] = useState(start.back ? 'Jawabanmu masih ada' : '');
  const [left, setLeft] = useState(() => Math.max(0, (endsAt - Date.now()) / 1000));
  const [gate, setGate] = useState<Gate | null>(() => (canFullscreen() && !document.fullscreenElement ? { reason: 'begin' } : null));
  const [times, setTimes] = useState(standing.violations);
  const [stopped, setStopped] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState('');

  /* ---- time on each question ---- */
  const q = questions[at];
  const visible = q && !stopped ? q.id : null;
  const spent = useRef<Record<string, number>>(start.spent);
  const showing = useRef<{ id: string; since: number } | null>(null);
  const spentNow = useCallback(() => {
    const now = showing.current;
    const all = { ...spent.current };
    if (now) all[now.id] = (all[now.id] ?? 0) + Date.now() - now.since;
    return all;
  }, []);
  useEffect(() => {
    if (!visible) return;
    showing.current = { id: visible, since: Date.now() };
    return () => {
      spent.current = spentNow();
      showing.current = null;
    };
  }, [visible, spentNow]);

  /* ---- keeping the answers: on this device at once, on the server a moment later ---- */
  const now = useRef(answers);
  now.current = answers;
  const over = useRef(false);
  const dirty = useRef(false);
  const keep = useCallback(() => {
    if (over.current) return;
    try {
      localStorage.setItem(storeKey(id), JSON.stringify({ answers: now.current, timeSpent: spentNow(), savedAt: Date.now(), stage } satisfies Copy));
    } catch {
      /* storage is full or blocked; the server copy remains */
    }
  }, [id, stage, spentNow]);
  const saving = useRef(false);
  const handing = useRef(false);
  const push = useCallback(async () => {
    if (!dirty.current || saving.current || handing.current || over.current) return;
    saving.current = true;
    dirty.current = false;
    try {
      await call(`/api/msat/sessions/${id}/progress`, { method: 'PUT', body: { answers: now.current, timeSpent: spentNow() } });
      setSaved(`Tersimpan ${clock(Date.now())}`);
    } catch {
      dirty.current = true;
      setSaved('Tersimpan di perangkat ini');
    }
    saving.current = false;
  }, [call, id, spentNow]);
  useEffect(() => {
    if (answers === start.answers) return;
    keep();
    dirty.current = true;
    setSaved('Menyimpan');
    const timer = setTimeout(() => void push(), 1500);
    return () => clearTimeout(timer);
  }, [answers, keep, push, start]);
  useEffect(() => {
    // Reading time is worth keeping too, and a failed save tries again by itself.
    const timer = setInterval(() => {
      keep();
      void push();
    }, 8000);
    window.addEventListener('pagehide', keep);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', keep);
    };
  }, [keep, push]);

  /* ---- handing in the stage ---- */
  const quit = useCallback(
    (to: 'results' | 'break') => {
      over.current = true;
      forget(id);
      if (to === 'results' && document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
      router.replace(`/exam/${to}/${id}`);
    },
    [id, router]
  );
  const handIn = useCallback(async () => {
    if (handing.current || over.current) return;
    handing.current = true;
    setSending(true);
    setFailure('');
    const time = spentNow();
    try {
      const result = await call<{ completed?: boolean; break?: { active: boolean } }>(`/api/msat/sessions/${id}/submit-stage`, {
        method: 'POST',
        body: { answers: questions.map((x) => ({ questionId: x.id, selectedAnswer: now.current[x.id] ?? null, timeSpentMs: Math.round(time[x.id] ?? 0) })) },
      });
      if (result.completed) {
        // The results page finishes the paper again when this call gets lost.
        await call(`/api/msat/sessions/${id}/complete`, { method: 'POST' }).catch(() => undefined);
        return quit('results');
      }
      if (result.break?.active) return quit('break');
      forget(id);
      window.location.reload();
      return;
    } catch (error) {
      if (error instanceof Refusal && error.status === 409 && error.body.status === 'completed') return quit('results');
      if (error instanceof Refusal && error.status === 409 && error.body.status === 'on_break') return quit('break');
      setFailure(error instanceof Refusal && error.status ? error.message : 'Internetmu terputus. Jawabanmu aman di perangkat ini, dan dikirim lagi begitu tersambung.');
    }
    handing.current = false;
    setSending(false);
  }, [call, id, questions, quit, spentNow]);

  /* ---- clock ---- */
  const ended = left <= 0;
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, (endsAt - Date.now()) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [endsAt]);
  useEffect(() => {
    if (!ended || stopped) return;
    void handIn();
    const timer = setInterval(() => void handIn(), 8000);
    return () => clearInterval(timer);
  }, [ended, stopped, handIn]);

  /* ---- staying on the exam screen ---- */
  const gateNow = useRef(gate);
  gateNow.current = gate;
  const report = useCallback(async () => {
    try {
      const r = await call<{ violations: number; terminated: boolean }>(`/api/msat/sessions/${id}/violation`, { method: 'POST' });
      setTimes(r.violations);
      if (r.terminated) {
        over.current = true;
        setStopped(true);
        forget(id);
      }
    } catch {
      setTimes((n) => n + 1);
    }
  }, [call, id]);
  useEffect(() => {
    let since = 0;
    let unloading = false;
    const visibility = () => {
      if (over.current || unloading) return;
      if (document.hidden) {
        since = Date.now();
        void report();
      } else if (since) {
        setGate({ reason: 'tab', seconds: Math.max(1, Math.round((Date.now() - since) / 1000)) });
        since = 0;
      }
    };
    // Reloading hides the page too, and that is not leaving the exam.
    const unload = () => (unloading = true);
    const shown = () => (unloading = false);
    const screen = () => {
      if (document.fullscreenElement || over.current || document.hidden || gateNow.current) return;
      setGate({ reason: 'screen' });
    };
    const stay = () => window.history.pushState(null, '', window.location.href);
    const leaving = (e: BeforeUnloadEvent) => {
      if (over.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    stay();
    window.addEventListener('pagehide', unload);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('fullscreenchange', screen);
    window.addEventListener('popstate', stay);
    window.addEventListener('beforeunload', leaving);
    return () => {
      window.removeEventListener('pagehide', unload);
      window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('fullscreenchange', screen);
      window.removeEventListener('popstate', stay);
      window.removeEventListener('beforeunload', leaving);
    };
  }, [report]);
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(e.key)) || (e.ctrlKey && e.key === 'u')) e.preventDefault();
    };
    const change = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void push();
    };
    setOnline(navigator.onLine);
    document.addEventListener('contextmenu', stop);
    document.addEventListener('keydown', keys);
    window.addEventListener('online', change);
    window.addEventListener('offline', change);
    return () => {
      document.removeEventListener('contextmenu', stop);
      document.removeEventListener('keydown', keys);
      window.removeEventListener('online', change);
      window.removeEventListener('offline', change);
    };
  }, [push]);
  useEffect(() => {
    if (!stopped) return;
    const timer = setTimeout(() => quit('results'), 3000);
    return () => clearTimeout(timer);
  }, [stopped, quit]);

  /* ---- answering ---- */
  const goTo = (i: number) => {
    setAt(Math.max(0, Math.min(questions.length - 1, i)));
    setReviewing(false);
    window.scrollTo(0, 0);
  };
  const empty = useMemo(() => questions.map((x, i) => (answers[x.id] ? -1 : i)).filter((i) => i >= 0), [questions, answers]);
  const done = questions.length - empty.length;
  const timer = (
    <span className={`wk ${left < 300 ? 'hbs2' : ''}`} role="timer">
      {countdown(left)}
    </span>
  );

  if (stopped)
    return (
      <Closing board={String(times)} color="merah" title="Ujianmu dihentikan.">
        <p className="p" role="alert">
          Kamu pindah dari layar ujian {times} kali, lebih dari {MAX_TAB_VIOLATIONS} kali yang diperbolehkan. Jawaban yang ada sudah dikirim, dan pengawas akan meninjaunya.
        </p>
        <button type="button" className="btn" onClick={() => quit('results')}>
          Lanjut
        </button>
      </Closing>
    );
  if (ended)
    return (
      <Closing board="0" color="biru" title="Waktu tahap ini habis.">
        <p className="p" role="status">
          {failure || `Jawabanmu, ${done} dari ${questions.length} soal, sedang dikirim.`}
        </p>
        {failure && (
          <button type="button" className="btn" disabled={sending} onClick={() => void handIn()}>
            {sending ? 'Mengirim' : 'Kirim lagi'}
          </button>
        )}
      </Closing>
    );
  if (gate) {
    const away = gate.reason === 'tab';
    const rest = MAX_TAB_VIOLATIONS - times;
    return (
      <div className="fokus br">
        <section className="papan" style={tint(away ? 'merah' : 'biru')}>
          <Board spec={text(away ? Math.max(1, times) : stage)} color={away ? 'merah' : 'biru'} cell={[13, 7.5]} carry />
        </section>
        <main className="isi" id="main-content">
          <div className="jejak">{timer}</div>
          <div className="akhir" role="alert">
            <h1>{away ? `Kamu pindah dari layar ujian selama ${gate.seconds} detik.` : gate.reason === 'screen' ? 'Kamu keluar dari layar penuh.' : start.back ? 'Ujianmu masih berjalan.' : `Tahap ${stage} dari ${stages}.`}</h1>
            <p className="p">
              {away
                ? rest > 0
                  ? `Kamu masih punya ${rest} kesempatan. Setelah itu ujianmu dihentikan dengan jawaban yang ada.`
                  : 'Ini kesempatan terakhir. Kalau terjadi sekali lagi, ujianmu dihentikan dengan jawaban yang ada.'
                : `${gate.reason === 'screen' ? 'Ini tidak dihitung sebagai pindah layar. ' : start.back ? 'Jawabanmu lengkap. ' : ''}${questions.length} soal dikerjakan di layar penuh, dan waktunya sudah berjalan.`}
            </p>
            {away && (
              <ol className="kes" aria-label={`Terpakai ${times} dari ${MAX_TAB_VIOLATIONS} kesempatan`}>
                {Array.from({ length: MAX_TAB_VIOLATIONS }, (_, i) => (
                  <li key={i} className={i < times ? 'x' : ''} />
                ))}
              </ol>
            )}
            <button
              type="button"
              className="btn bsr"
              onClick={async () => {
                await enterFullscreen(true);
                setGate(null);
              }}
            >
              {away || start.back || gate.reason === 'screen' ? 'Kembali ke ujian' : 'Mulai mengerjakan'}
            </button>
          </div>
          <div />
        </main>
      </div>
    );
  }

  const side = reviewing ? null : tool;
  // Everything answered goes straight in. Only an unfinished stage is asked about.
  const finish = () => {
    if (!empty.length) return void handIn();
    setReviewing(true);
    window.scrollTo(0, 0);
  };
  return (
    <div className={`fokus sl uj2 ${side ? 'al' : ''} ${side === 'periodic' ? 'e-wide' : ''} ${online ? '' : 'luring'}`}>
      <section className={`papan ujr ${side ? 'pal' : ''}`} style={tint('malam')}>
        <div className="ujh">
          <b>{standing.exam?.title ?? 'AKURAT Exam'}</b>
          <small>
            Tahap {stage} dari {stages}, {me?.displayName}
          </small>
        </div>
        {side ? <Tools tool={side} onClose={() => setTool(null)} /> : <Board spec={text(reviewing ? `${done}/${questions.length}` : at + 1)} color="malam" cell={[12, 6]} carry />}
        <div className="ujn">
          <div className="nos">
            {questions.map((x, i) => (
              <button key={x.id} type="button" className={answers[x.id] ? 'j' : ''} aria-current={!reviewing && i === at ? 'true' : undefined} aria-label={`Soal ${i + 1}, ${answers[x.id] ? 'sudah' : 'belum'} dijawab`} onClick={() => goTo(i)}>
                {i + 1}
              </button>
            ))}
          </div>
          <ul className="lgd">
            <li className="j">Dijawab</li>
            <li>Belum</li>
          </ul>
        </div>
      </section>
      <main className="isi" id="main-content">
        <div className="jejak ujj">
          {timer}
          <small role="status">{online ? saved : 'Internet putus, tersimpan di perangkat ini'}</small>
          <div className="ujt">
            {!reviewing &&
              (['calculator', 'periodic'] as const).map((name) => (
                <button key={name} type="button" className="lk" aria-pressed={tool === name} aria-label={TOOL_NAME[name]} onClick={() => setTool(tool === name ? null : name)}>
                  <Icon name={name === 'calculator' ? 'tool' : 'table'} />
                  <span>{TOOL_NAME[name]}</span>
                </button>
              ))}
            <button type="button" className="bul" aria-label={`Ukuran tulisan, sekarang ${['biasa', 'besar', 'paling besar'][size - 1]}`} onClick={() => setSize((size % 3) + 1)}>
              <Icon name="text" />
            </button>
          </div>
        </div>
        {reviewing ? (
          <>
            <div className="tgh">
              <h1>Kumpulkan jawaban tahap {stage}?</h1>
              <div className="prs">
                <p>
                  Kamu sudah menjawab {done} dari {questions.length} soal. <b>Masih ada {empty.length} yang belum dijawab.</b> Tekan nomornya untuk kembali.
                </p>
                <div className="nos bsn">
                  {empty.map((i) => (
                    <button key={i} type="button" aria-label={`Soal ${i + 1}, belum dijawab`} onClick={() => goTo(i)}>
                      {i + 1}
                    </button>
                  ))}
                </div>
                <p className="p">{stage < stages ? 'Setelah dikirim, soal tahap ini tidak bisa dibuka lagi. Kamu lanjut ke tahap berikutnya.' : 'Ini tahap terakhir. Setelah dikirim, ujianmu selesai.'}</p>
                {failure && (
                  <p className="slh" role="alert">
                    {failure}
                  </p>
                )}
              </div>
            </div>
            <div className="bwh">
              <button type="button" className="btn l" disabled={sending} onClick={() => setReviewing(false)}>
                Kembali ke soal
              </button>
              <button type="button" className="btn" disabled={sending || !online} onClick={() => void handIn()}>
                {!online ? 'Menunggu internet' : sending ? 'Mengirim' : 'Kumpulkan'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={`tgh z${size}`}>
              <div className="urt">
                <span>
                  Soal {at + 1} dari {questions.length}
                </span>
              </div>
              <ExamQuestion key={q.id} question={q} answer={answers[q.id]} onAnswer={(key) => setAnswers((all) => ({ ...all, [q.id]: key }))} />
              {failure && (
                <p className="slh" role="alert">
                  {failure}
                </p>
              )}
            </div>
            <div className="bwh">
              <button type="button" className="btn l" disabled={!at} onClick={() => goTo(at - 1)}>
                Sebelumnya
              </button>
              {at < questions.length - 1 ? (
                <button type="button" className="btn" onClick={() => goTo(at + 1)}>
                  Berikutnya
                </button>
              ) : (
                <button type="button" className="btn" disabled={sending || !online} onClick={finish}>
                  {!online ? 'Menunggu internet' : sending ? 'Mengirim' : 'Kumpulkan jawaban'}
                </button>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
