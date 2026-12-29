'use client';

import Link from 'next/link';
import { FC, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { ActionError, refreshRoom, send, useRoom } from '../data';
import { isFilled } from '../scoring';
import { countdown } from '../time';
import type { Answer, ExamSheet } from '../types';
import { useSheet } from '../ui/Sheet';
import { Icon } from '../ui/icons';
import { Mark } from '../ui/kit';
import { QuestionView } from '../ui/question';
import { Line, prepareFormulas } from '../ui/rich';
import { Tools } from '../ui/Tools';
import { enterFullscreen } from './fullscreen';
import { takeSheet } from './sheet-store';

interface Local {
  answers: Record<string, Answer | null>;
  marked: Record<string, boolean>;
  crossed: Record<string, string[]>;
  /** Questions whose latest answer has not reached the server. */
  unsent: string[];
  at: number;
  textSize: 1 | 2 | 3;
  hideTime: boolean;
}
type End = 'sent' | 'time' | 'left';
type Gate = { reason: 'reload' } | { reason: 'tab' | 'screen'; seconds: number };
const storeKey = (attemptId: string) => `akurat:ujian:${attemptId}`;

export const ExamSession: FC<{ examId: string }> = ({ examId }) => {
  const { user } = useAuth();
  const [sheet, setSheet] = useState<ExamSheet | null>(null);
  const [fresh, setFresh] = useState(false);
  const [problem, setProblem] = useState<ActionError | null>(null);
  const load = useCallback(async () => {
    const kept = takeSheet(examId);
    if (kept) {
      setFresh(true);
      setSheet(kept);
      return;
    }
    try {
      setProblem(null);
      setSheet((await send(await user!.getIdToken(), 'exam.resume', { examId })) as ExamSheet);
    } catch (error) {
      setProblem(error instanceof ActionError ? error : new ActionError('Ujiannya belum bisa dibuka.', 500));
    }
  }, [examId, user]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);
  if (problem && problem.status !== 404) return <DataTrouble retry={load} />;
  if (problem)
    return (
      <Closing board="?" color="ungu" title="Ujian ini belum kamu mulai.">
        <p className="p">Masukkan kode dari gurumu dulu.</p>
        <Link className="btn" href="/ujian">
          Masukkan kode ujian
        </Link>
      </Closing>
    );
  if (!sheet) return <PageLoader />;
  return <Running key={sheet.attemptId} first={sheet} fresh={fresh} />;
};

const Closing: FC<{ board: string; color: string; title: ReactNode; children: ReactNode }> = ({ board, color, title, children }) => (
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
      <div />
    </main>
  </div>
);

const Running: FC<{ first: ExamSheet; fresh: boolean }> = ({ first, fresh }) => {
  const { user } = useAuth();
  const room = useRoom();
  const { toast } = useSheet();
  const [sheet, setSheet] = useState(first);
  const klass = room.classes.find((k) => k.id === room.exams.find((e) => e.id === sheet.examId)?.classId);
  const teacher = klass?.teacher.name ?? 'Gurumu';
  const adaptive = sheet.mode === 'adaptive';
  const guards = sheet.guards;
  const watched = !!guards.fullscreen || !!guards.maxLeaves;
  const [local, setLocal] = useState<Local>(() => {
    const base: Local = {
      answers: Object.fromEntries(first.questions.map((q) => [q.id, q.answer])),
      marked: Object.fromEntries(first.questions.map((q) => [q.id, q.marked])),
      crossed: {}, unsent: [], at: 0, textSize: 1, hideTime: false,
    };
    try {
      const kept = JSON.parse(localStorage.getItem(storeKey(first.attemptId)) || 'null') as Local | null;
      if (!kept) return base;
      // The server's answers win, except for those that never reached it.
      for (const id of kept.unsent) {
        base.answers[id] = kept.answers[id] ?? null;
        base.marked[id] = !!kept.marked[id];
      }
      return { ...base, crossed: kept.crossed, unsent: kept.unsent, at: Math.min(kept.at, Math.max(0, first.questions.length - 1)), textSize: kept.textSize, hideTime: kept.hideTime };
    } catch {
      return base;
    }
  });
  const [end, setEnd] = useState<End | null>(first.finished ? 'sent' : null);
  const [gate, setGate] = useState<Gate | null>(fresh || first.finished ? null : { reason: 'reload' });
  const [leaves, setLeaves] = useState(first.leaves);
  const [reviewing, setReviewing] = useState(false);
  const [tools, setTools] = useState(false);
  const [online, setOnline] = useState(true);
  const [saved, setSaved] = useState(first.leaves || !fresh ? 'Jawabanmu masih ada' : 'Belum ada jawaban');
  const [sending, setSending] = useState(false);
  const [pick, setPick] = useState<Answer | null>(null);
  const skew = useRef(new Date(first.now).getTime() - Date.now());
  const endsAt = new Date(sheet.endsAt).getTime();
  const [left, setLeft] = useState(() => Math.max(0, (endsAt - Date.now() - skew.current) / 1000));

  const call = useCallback(async <K extends Parameters<typeof send>[1]>(name: K, input: Record<string, unknown>) => send(await user!.getIdToken(), name, { attemptId: first.attemptId, ...input }), [user, first.attemptId]);
  const latest = useRef(local);
  latest.current = local;
  /** How long each question has been on screen, in milliseconds. */
  const spent = useRef<Record<string, number>>({});
  const showing = useRef<{ id: string; since: number } | null>(null);
  const spentOn = (id: string) => Math.round((spent.current[id] ?? 0) + (showing.current?.id === id ? Date.now() - showing.current.since : 0));
  const over = useRef(false);
  over.current = !!end;

  useEffect(prepareFormulas, []);
  useEffect(() => {
    if (!end) localStorage.setItem(storeKey(first.attemptId), JSON.stringify(local));
  }, [local, end, first.attemptId]);

  /* ---- saving ---- */
  const flushing = useRef<Promise<boolean> | null>(null);
  const flush = useCallback(async (): Promise<boolean> => {
    if (flushing.current) await flushing.current;
    const now = latest.current;
    if (!now.unsent.length) return true;
    const ids = now.unsent;
    const work = (async () => {
      try {
        await call('exam.save', { answers: ids.map((questionId) => ({ questionId, answer: now.answers[questionId] ?? null, marked: !!now.marked[questionId], spent: spentOn(questionId) })) });
        const same = (id: string) => JSON.stringify(latest.current.answers[id] ?? null) === JSON.stringify(now.answers[id] ?? null) && !!latest.current.marked[id] === !!now.marked[id];
        setLocal((l) => ({ ...l, unsent: l.unsent.filter((id) => !ids.includes(id) || !same(id)) }));
        const d = new Date();
        setSaved(`Tersimpan ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`);
        return true;
      } catch (error) {
        setSaved('Tersimpan di perangkat ini');
        return error instanceof ActionError && error.status === 409;
      }
    })();
    flushing.current = work;
    const ok = await work;
    flushing.current = null;
    return ok;
  }, [call]);
  const pending = local.unsent.length;
  useEffect(() => {
    if (!pending || end) return;
    const timer = setTimeout(() => void flush(), 700);
    return () => clearTimeout(timer);
  }, [pending, local.answers, local.marked, end, flush]);
  useEffect(() => {
    // A failed save tries again without waiting for the next answer.
    const timer = setInterval(() => latest.current.unsent.length && !over.current && void flush(), 8000);
    return () => clearInterval(timer);
  }, [flush]);

  /* ---- finishing ---- */
  const finish = useCallback(
    async (how: End) => {
      if (over.current && how !== 'left') return;
      setSending(true);
      try {
        if (how !== 'left') {
          await flush();
          await call('exam.submit', {});
        }
      } catch (error) {
        setSending(false);
        // Time is up on the server too, so nothing is lost when this message cannot get through.
        if (how === 'sent') {
          toast(error instanceof Error ? error.message : 'Belum terkirim. Coba lagi.');
          return;
        }
      }
      setSending(false);
      setEnd(how);
      setGate(null);
      setTools(false);
      localStorage.removeItem(storeKey(first.attemptId));
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
      window.scrollTo(0, 0);
      void refreshRoom();
    },
    [call, flush, first.attemptId, toast],
  );

  /* ---- clock ---- */
  const warned = useRef(left < 300);
  useEffect(() => {
    if (end) return;
    const timer = setInterval(() => {
      const seconds = (endsAt - Date.now() - skew.current) / 1000;
      setLeft(Math.max(0, seconds));
      if (seconds < 300 && !warned.current) {
        warned.current = true;
        toast('Tinggal 5 menit lagi.');
      }
      if (seconds <= 0) {
        clearInterval(timer);
        void finish('time');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [end, endsAt, finish, toast]);

  /* ---- staying on the exam screen ---- */
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const wasFull = useRef(typeof document !== 'undefined' && !!document.fullscreenElement);
  const report = useCallback(
    async (kind: 'left' | 'offline' | 'copy') => {
      try {
        const result = (await call('exam.event', { kind })) as { leaves: number; finished: boolean };
        if (kind !== 'left') return;
        setLeaves(result.leaves);
        if (result.finished) void finish('left');
      } catch {
        if (kind === 'left') setLeaves((n) => n + 1);
      }
    },
    [call, finish],
  );
  useEffect(() => {
    if (end || !watched) return;
    let since = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let told = false;
    const tell = () => {
      if (told) return;
      told = true;
      void report('left');
    };
    const visibility = () => {
      if (document.hidden) {
        if (gateRef.current) return;
        since = Date.now();
        told = false;
        // Reloading also hides the page for a moment. That is not leaving, so wait before counting.
        timer = setTimeout(tell, 1500);
        setGate({ reason: 'tab', seconds: 0 });
      } else if (since) {
        clearTimeout(timer);
        tell();
        setGate({ reason: 'tab', seconds: Math.max(1, Math.round((Date.now() - since) / 1000)) });
        since = 0;
      }
    };
    const screen = () => {
      if (document.fullscreenElement) {
        wasFull.current = true;
        return;
      }
      if (!guards.fullscreen || !wasFull.current || document.hidden || over.current) return;
      wasFull.current = false;
      if (gateRef.current) return;
      setGate({ reason: 'screen', seconds: 0 });
      void report('left');
    };
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('fullscreenchange', screen);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('fullscreenchange', screen);
    };
  }, [end, watched, guards.fullscreen, report]);
  useEffect(() => {
    if (end || !guards.blockCopy) return;
    const field = (e: Event) => (e.target as Element | null)?.closest?.('input, textarea');
    const stop = (e: Event) => {
      if (field(e)) return;
      e.preventDefault();
      if (e.type === 'dragstart') return;
      toast(e.type === 'contextmenu' ? 'Klik kanan mati selama ujian.' : 'Menyalin soal dimatikan selama ujian.');
      if (e.type === 'copy') void report('copy');
    };
    const keys = (e: KeyboardEvent) => {
      const [ctrl, k] = [e.ctrlKey || e.metaKey, e.key.toLowerCase()];
      if (k !== 'f12' && !(ctrl && ['p', 's', 'u'].includes(k)) && !(ctrl && e.shiftKey && ['i', 'j', 'c'].includes(k))) return;
      e.preventDefault();
      toast('Tombol itu mati selama ujian.');
    };
    const kinds = ['contextmenu', 'copy', 'cut', 'dragstart'];
    kinds.forEach((k) => document.addEventListener(k, stop));
    window.addEventListener('keydown', keys, true);
    return () => {
      kinds.forEach((k) => document.removeEventListener(k, stop));
      window.removeEventListener('keydown', keys, true);
    };
  }, [end, guards.blockCopy, report, toast]);
  useEffect(() => {
    setOnline(navigator.onLine);
    const change = () => {
      setOnline(navigator.onLine);
      if (over.current) return;
      if (navigator.onLine) void flush().then((ok) => ok && toast('Internet tersambung lagi. Semua jawabanmu sudah terkirim.'));
      else toast(adaptive ? 'Internet putus. Soal berikutnya muncul setelah tersambung lagi.' : 'Internet putus. Lanjutkan saja, jawabanmu disimpan di perangkat ini.');
    };
    window.addEventListener('online', change);
    window.addEventListener('offline', change);
    return () => {
      window.removeEventListener('online', change);
      window.removeEventListener('offline', change);
    };
  }, [flush, toast, adaptive]);

  /* ---- answering ---- */
  const questions = sheet.questions;
  const at = adaptive ? 0 : local.at;
  const q = questions[at];
  const visible = q && !end && !gate && !reviewing ? q.id : null;
  useEffect(() => {
    if (!visible) return;
    showing.current = { id: visible, since: Date.now() };
    return () => {
      spent.current[visible] = spentOn(visible);
      showing.current = null;
    };
  }, [visible]);
  const touch = (id: string, change: (l: Local) => Local) => setLocal((l) => ({ ...change(l), unsent: l.unsent.includes(id) ? l.unsent : [...l.unsent, id] }));
  const answerNow = useCallback(
    (answer: Answer | null) => {
      if (!q) return;
      if (adaptive) setPick(answer);
      else touch(q.id, (l) => ({ ...l, answers: { ...l.answers, [q.id]: answer } }));
    },
    [q, adaptive],
  );
  const goTo = (index: number) => {
    setLocal((l) => ({ ...l, at: Math.max(0, Math.min(questions.length - 1, index)) }));
    setReviewing(false);
    window.scrollTo(0, 0);
  };
  const sendStep = async (name: 'exam.save' | 'exam.sure', input: Record<string, unknown>) => {
    setSending(true);
    try {
      const next = (await call(name, input)) as ExamSheet;
      setSheet(next);
      setPick(null);
      window.scrollTo(0, 0);
      if (next.finished) await finish('sent');
      else if (!next.step) setReviewing(true);
    } catch (error) {
      if (error instanceof ActionError && error.status === 409) await finish('time');
      else toast(error instanceof Error ? error.message : 'Belum terkirim. Coba lagi.');
    }
    setSending(false);
  };
  const current = adaptive ? pick : q ? (local.answers[q.id] ?? null) : null;
  useEffect(() => {
    if (end || gate || tools || reviewing || !q || q.kind === 'short') return;
    const type = (e: KeyboardEvent) => {
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return;
      const o = q.options['abcdef'.indexOf(e.key.toLowerCase())];
      if (!o || local.crossed[q.id]?.includes(o.key)) return;
      if (q.kind !== 'multiple') return answerNow([o.key]);
      const next = current?.includes(o.key) ? current.filter((k) => k !== o.key) : [...(current ?? []), o.key].sort();
      answerNow(next.length ? next : null);
    };
    window.addEventListener('keydown', type);
    return () => window.removeEventListener('keydown', type);
  }, [end, gate, tools, reviewing, q, local.crossed, answerNow, current]);

  const empty = useMemo(() => questions.map((x, i) => (isFilled(local.answers[x.id]) ? -1 : i)).filter((i) => i >= 0), [questions, local.answers]);
  const answered = questions.length - empty.length;
  const stopwatch = countdown(left);
  const hidden = local.hideTime && left > 300;
  const timer = (
    <span className={`wk ${left < 300 ? 'hbs2' : ''}`} role="timer" hidden={hidden}>
      {stopwatch}
    </span>
  );

  if (end) {
    const label = end === 'left' ? 'Ujianmu dihentikan.' : end === 'time' ? <>Waktunya <Mark color="#1e82ff">habis.</Mark></> : <>Jawabanmu <Mark color="#1e82ff">terkirim.</Mark></>;
    return (
      <Closing board={adaptive || !questions.length ? 'Beres' : `${answered}/${questions.length}`} color="biru" title={label}>
        <p className="p">
          {end === 'left'
            ? `Kamu keluar layar ${leaves} kali, jadi jawaban yang ada langsung dikirim. Kalau ada alasannya, sampaikan ke ${teacher}.`
            : `${adaptive || !questions.length ? '' : `${answered} dari ${questions.length} soal dijawab. `}${teacher} akan membuka hasilnya, dan kamu dikabari di Beranda.`}
        </p>
        <div className="br2">
          <Link className="btn" href="/dashboard">
            Kembali ke beranda
          </Link>
          {end === 'left' && klass && (
            <Link className="btn l" href={`/pesan?dengan=${klass.teacher.id}`}>
              Tulis ke {teacher}
            </Link>
          )}
        </div>
      </Closing>
    );
  }
  if (gate) {
    const reload = gate.reason === 'reload';
    const max = guards.maxLeaves || 0;
    const rest = max - leaves;
    return (
      <div className="fokus br">
        <section className="papan" style={tint(reload ? 'ungu' : 'merah')}>
          <Board spec={text(reload ? (adaptive ? 'Lanjut' : at + 1) : Math.max(1, leaves))} color={reload ? 'ungu' : 'merah'} cell={[13, 7.5]} carry />
        </section>
        <main className="isi" id="main-content">
          <div className="jejak">{timer}</div>
          <div className="akhir" role="alert">
            <h1>{reload ? 'Ujianmu masih berjalan.' : gate.reason === 'tab' ? `Kamu pindah dari layar ujian${gate.seconds ? ` selama ${gate.seconds} detik` : ''}.` : 'Kamu keluar dari layar penuh.'}</h1>
            <p className="p">
              {reload
                ? 'Jawabanmu lengkap, dan ini tidak dihitung sebagai keluar layar.'
                : `${max ? (rest > 0 ? `Kamu masih punya ${rest} kesempatan. Setelah itu ujianmu terkirim dengan jawaban yang ada. ` : 'Ini kesempatan terakhir. Kalau terjadi sekali lagi, ujianmu terkirim dengan jawaban yang ada. ') : ''}${teacher} melihat catatan ini.`}
            </p>
            {!reload && max > 0 && max <= 10 && (
              <ol className="kes" aria-label={`Terpakai ${leaves} dari ${max} kesempatan`}>
                {Array.from({ length: max }, (_, i) => (
                  <li key={i} className={i < leaves ? 'x' : ''} />
                ))}
              </ol>
            )}
            <button
              type="button"
              className="btn bsr"
              onClick={async () => {
                wasFull.current = await enterFullscreen(!!guards.fullscreen);
                setGate(null);
              }}>
              {reload ? 'Lanjutkan ujian' : 'Kembali ke ujian'}
            </button>
          </div>
          <div />
        </main>
      </div>
    );
  }

  const step = sheet.step;
  const side = (
    <section className={`papan ujr ${tools ? 'pal' : ''}`} style={tint('malam')}>
      <div className="ujh">
        <b>
          <Line>{sheet.title}</Line>
        </b>
        <small>
          {room.me.name}, {sheet.className}
        </small>
      </div>
      {tools ? <Tools onClose={() => setTools(false)} /> : <Board spec={text(reviewing ? (adaptive ? 'Beres' : `${answered}/${questions.length}`) : adaptive ? (step?.topicNumber ?? 1) : at + 1)} color="malam" cell={[12, 6]} carry />}
      <div className="ujn">
        {adaptive ? (
          <p className="ujt2">{step ? `Topik ${step.topicNumber} dari ${step.topics}` : 'Semua topik selesai'}</p>
        ) : (
          <>
            <div className="nos">
              {questions.map((x, i) => {
                const [done, flag] = [isFilled(local.answers[x.id]), !!local.marked[x.id]];
                return (
                  <button key={x.id} type="button" className={`${done ? 'j' : ''} ${flag ? 'f' : ''}`} aria-current={!reviewing && i === at ? 'true' : undefined} aria-label={`Soal ${i + 1}, ${done ? 'sudah' : 'belum'} dijawab${flag ? ', ditandai' : ''}`} onClick={() => goTo(i)}>
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <ul className="lgd">
              <li className="j">Dijawab</li>
              <li className="f">Ditandai</li>
              <li>Belum</li>
            </ul>
          </>
        )}
      </div>
    </section>
  );
  const head = (
    <div className="jejak ujj">
      {timer}
      <button type="button" className="lk" onClick={() => setLocal((l) => ({ ...l, hideTime: !l.hideTime }))}>
        {local.hideTime ? 'Tampilkan waktu' : 'Sembunyikan'}
      </button>
      <small role="status">{adaptive ? '' : saved}</small>
      <div className="ujt">
        {guards.tools !== false && !reviewing && (
          <button type="button" className="lk" aria-expanded={tools} onClick={() => setTools(!tools)}>
            <Icon name="tool" />
            <span>{tools ? 'Tutup kalkulator' : 'Kalkulator'}</span>
          </button>
        )}
        <button type="button" className="bul" aria-label={`Ukuran tulisan, sekarang ${['biasa', 'besar', 'paling besar'][local.textSize - 1]}`} onClick={() => setLocal((l) => ({ ...l, textSize: ((l.textSize % 3) + 1) as Local['textSize'] }))}>
          <Icon name="text" />
        </button>
      </div>
    </div>
  );

  if (reviewing || (adaptive && !step)) {
    const flagged = questions.map((x, i) => (local.marked[x.id] ? i : -1)).filter((i) => i >= 0);
    return (
      <div className="fokus sl uj2">
        {side}
        <main className="isi" id="main-content">
          {head}
          <div className="tgh">
            <h1>Kirim sekarang?</h1>
            <div className="prs">
              {adaptive ? (
                <p>
                  <b>Semua topik sudah kamu kerjakan.</b>
                </p>
              ) : empty.length ? (
                <>
                  <p>
                    <b>{empty.length} soal belum dijawab.</b> Tekan nomornya untuk kembali.
                  </p>
                  <div className="nos bsn">
                    {empty.map((i) => (
                      <button key={i} type="button" aria-label={`Soal ${i + 1}, belum dijawab`} onClick={() => goTo(i)}>
                        {i + 1}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p>
                  <b>Semua soal sudah dijawab.</b>
                </p>
              )}
              {flagged.length > 0 && (
                <>
                  <p>Yang masih kamu tandai:</p>
                  <div className="nos bsn">
                    {flagged.map((i) => (
                      <button key={i} type="button" className={`${isFilled(local.answers[questions[i].id]) ? 'j' : ''} f`} aria-label={`Soal ${i + 1}, ditandai`} onClick={() => goTo(i)}>
                        {i + 1}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p className="p">Setelah dikirim, jawaban tidak bisa diubah lagi.</p>
            </div>
          </div>
          <div className="bwh">
            {!adaptive && (
              <button type="button" className="btn l" onClick={() => setReviewing(false)}>
                Kembali ke soal
              </button>
            )}
            <button type="button" className="btn" disabled={sending || !online} onClick={() => void finish('sent')}>
              {!online ? 'Menunggu internet' : sending ? 'Mengirim' : 'Kirim jawaban'}
            </button>
          </div>
        </main>
      </div>
    );
  }

  const crossed = q ? (local.crossed[q.id] ?? []) : [];
  const cross = (key: string) => {
    const gone = crossed.includes(key);
    setLocal((l) => ({ ...l, crossed: { ...l.crossed, [q.id]: gone ? crossed.filter((k) => k !== key) : [...crossed, key] } }));
    if (!gone && current?.includes(key)) {
      const rest = current.filter((k) => k !== key);
      answerNow(rest.length ? rest : null);
    }
  };
  return (
    <div className={`fokus sl uj2 ${tools ? 'al' : ''} ${online ? '' : 'luring'}`}>
      {side}
      <main className="isi" id="main-content">
        {head}
        {step?.stage === 'sure' ? (
          <div className="tgh">
            <h1 className="tny">Seberapa yakin kamu dengan jawaban di topik {step.topic}?</h1>
            <p className="p">Ini tidak mengubah nilaimu. Gurumu jadi tahu bagian mana yang perlu dibahas lagi.</p>
          </div>
        ) : (
          q && (
            <div className={`tgh z${local.textSize}`}>
              <div className="urt">
                {adaptive ? (
                  <span>
                    {step!.topic}, soal {step!.stage} dari 3
                  </span>
                ) : (
                  <>
                    <span>
                      Soal {at + 1} dari {questions.length}
                    </span>
                    <button type="button" className="tnd" aria-pressed={!!local.marked[q.id]} onClick={() => touch(q.id, (l) => ({ ...l, marked: { ...l.marked, [q.id]: !l.marked[q.id] } }))}>
                      <Icon name="flag" />
                      {local.marked[q.id] ? 'Ditandai' : 'Tandai untuk dicek lagi'}
                    </button>
                  </>
                )}
              </div>
              <QuestionView key={q.id} question={q} answer={current} onAnswer={answerNow} crossed={crossed} onCross={q.kind === 'short' ? undefined : cross} />
            </div>
          )
        )}
        <div className="bwh">
          {step?.stage === 'sure' ? (
            <>
              <button type="button" className="btn l" disabled={sending || !online} onClick={() => void sendStep('exam.sure', { sure: false })}>
                Masih ragu
              </button>
              <button type="button" className="btn" disabled={sending || !online} onClick={() => void sendStep('exam.sure', { sure: true })}>
                Aku yakin
              </button>
            </>
          ) : adaptive ? (
            <button type="button" className="btn" disabled={sending || !online || !isFilled(pick)} onClick={() => void sendStep('exam.save', { answers: [{ questionId: q.id, answer: pick, spent: spentOn(q.id) }] })}>
              {!online ? 'Menunggu internet' : sending ? 'Mengirim' : 'Kirim dan lanjut'}
            </button>
          ) : (
            <>
              <button type="button" className="btn l" disabled={!at} onClick={() => goTo(at - 1)}>
                Sebelumnya
              </button>
              {at < questions.length - 1 ? (
                <button type="button" className="btn" onClick={() => goTo(at + 1)}>
                  Berikutnya
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setTools(false);
                    setReviewing(true);
                    window.scrollTo(0, 0);
                  }}>
                  Periksa dan kirim
                </button>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
};
