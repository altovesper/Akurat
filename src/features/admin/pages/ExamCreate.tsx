'use client';

import { FC, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DOMAIN_NAME, DOMAINS, fillPicks, isFull, NEEDED, nodeName, NODES, nodesOf, noPicks, pickedOf, type Domain, type PathNode } from '@/lib/exam-path';
import { validateExamWindow } from '@/lib/exam-schedule-validation';
import type { ContentTaxonomy } from '@/types/taxonomy';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { PathMap, TwelveDots } from '../ExamPath';
import { count } from '../format';
import { plain } from '../ItemQuality';
import { TopicField } from '../TopicField';
import { Bar, Choice, Field, Loading, Nothing, Page, Part, Pick, Table, TextButton, Trouble, Two } from '../ui';
import { Problem, useAdmin } from '../useAdmin';
import { EXAM_BANK, topicName, type ExamQuestion } from './ExamBank';

// Without letters and digits that look alike when read aloud or copied from a board.
const SAFE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => SAFE[n % SAFE.length]).join('');

export const ExamCreate: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ questions: ExamQuestion[] }>(`${EXAM_BANK}?status=active&limit=5000`, { refreshInterval: 0, revalidateOnFocus: false });
  const { call } = useAdmin();
  const { toast } = useSheet();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [module, setModule] = useState('stoikiometri');
  const [code, setCode] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [rest, setRest] = useState('10');
  const [waitingRoom, setWaitingRoom] = useState(true);
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const [taxonomy, setTaxonomy] = useState<ContentTaxonomy>({});
  const [picks, setPicks] = useState(noPicks);
  const [node, setNode] = useState<PathNode>('stage1_medium');
  const [domain, setDomain] = useState<Domain>('knowing');
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => setCode(newCode()), []);
  // A question without a place in the lesson structure stays available for every subject.
  const all = useMemo(
    () => (data?.questions ?? []).filter((q) => (!taxonomy.subject || !q.taxonomy?.subject || q.taxonomy.subject.id === taxonomy.subject.id) && (!taxonomy.topic || !q.taxonomy?.topic || q.taxonomy.topic.id === taxonomy.topic.id)),
    [data, taxonomy]
  );
  const pool = useMemo(() => all.filter((q) => !topic || q.topic === topic), [all, topic]);
  const total = NODES.reduce((n, x) => n + pickedOf(picks, x), 0);
  useEffect(() => {
    if (!total) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [total]);
  const whereUsed = useMemo(() => new Map(NODES.flatMap((n) => DOMAINS.flatMap((d) => picks[n][d].map((id) => [id, n] as const)))), [picks]);
  const fill = (nodes: readonly PathNode[], from = picks) => {
    // The chosen topic first, then whatever still lacks from the other topics.
    const mine = fillPicks(from, pool, nodes);
    const next = topic ? fillPicks(mine, all, nodes) : mine;
    setPicks(next);
    const left = nodes.reduce((n, x) => n + 12 - pickedOf(next, x), 0);
    const others = nodes.reduce((n, x) => n + pickedOf(next, x) - pickedOf(mine, x), 0);
    toast(left ? `Bank soal masih kurang ${left} soal` : others ? `Terisi semua. ${others} soal diambil dari topik lain karena topik ini belum cukup.` : nodes.length > 1 ? 'Semua jalur terisi' : 'Jalur ini terisi');
  };
  const toggle = (q: ExamQuestion) =>
    setPicks((old) => {
      const now = old[node][domain];
      const next = now.includes(q.id) ? now.filter((x) => x !== q.id) : now.length < NEEDED ? [...now, q.id] : now;
      if (next === now) toast(`Sudah ${NEEDED} soal. Lepas satu dulu untuk menggantinya.`);
      return { ...old, [node]: { ...old[node], [domain]: next } };
    });
  const list = pool.filter((q) => q.cognitiveDomain === domain && nodesOf(q).includes(node));
  const ms = (v: string) => (v ? new Date(v).getTime() : null);
  const schedule = validateExamWindow(ms(opens), ms(closes));
  const number = (v: string, least: number, most: number) => v !== '' && Number(v) >= least && Number(v) <= most;
  const missing = [
    !title.trim() && 'judul',
    code.length < 4 && 'kode minimal 4 huruf',
    !number(minutes, 5, 240) && 'waktu tiap tahap 5 sampai 240 menit',
    !number(rest, 0, 60) && 'istirahat 0 sampai 60 menit',
    schedule && 'jadwal yang benar',
    total < 84 && `${84 - total} soal lagi`,
  ].filter((x): x is string => !!x);
  const save = async () => {
    setBusy(true);
    setProblem('');
    try {
      const made = await call<{ id: string }>('/api/admin/msat/create', {
        method: 'POST',
        body: {
          title: title.trim(),
          description: description.trim(),
          module,
          taxonomy,
          code,
          durationPerStage: Number(minutes),
          breakDuration: Number(rest),
          waitingRoom,
          scheduledAt: opens ? new Date(opens).toISOString() : null,
          closesAt: closes ? new Date(closes).toISOString() : null,
          stageQuestions: picks,
        },
      });
      toast('Ujian dibuat. Bagikan kodenya ke peserta.');
      router.push(`/admin/msat/${made.id}`);
    } catch (e) {
      setProblem(e instanceof Problem ? e.message : 'Belum tersimpan. Isianmu masih ada, coba lagi.');
      setBusy(false);
    }
  };
  return (
    <Page back={{ href: '/admin/msat', label: 'Pantauan langsung' }} title="Buat ujian" about="Tiga tahap, 12 soal tiap tahap. Jawaban peserta menentukan jalur yang ia tempuh, jadi ketujuh jalurnya perlu diisi.">
      <Part title="Keterangan ujian">
        <div className="a-form x-wide">
          <Field half label="Judul">
            {(id) => <input id={id} type="text" maxLength={160} placeholder="Misalnya Tryout Kimia Nasional 4" value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field half label="Kode untuk peserta" hint="Tanpa huruf dan angka yang mirip, supaya mudah disalin dari papan.">
            {(id) => (
              <span className="x-codefield">
                <input id={id} type="text" maxLength={12} autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
                <TextButton onClick={() => setCode(newCode())}>Acak lagi</TextButton>
              </span>
            )}
          </Field>
          <Field half label="Waktu tiap tahap, menit">
            {(id) => <input id={id} type="number" min={5} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} />}
          </Field>
          <Field half label="Istirahat antartahap, menit">
            {(id) => <input id={id} type="number" min={0} max={60} value={rest} onChange={(e) => setRest(e.target.value)} />}
          </Field>
          <Field half label="Dibuka" hint="Kosongkan kalau boleh masuk kapan saja.">
            {(id) => <input id={id} type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} />}
          </Field>
          <Field half label="Ditutup" hint={schedule ? <span className="no">{schedule}</span> : 'Kalau kosong, ujian ditutup otomatis 7 hari setelah dibuka.'}>
            {(id) => <input id={id} type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} />}
          </Field>
          <fieldset className="x-mode">
            <legend>Cara mulai</legend>
            {(
              [
                [true, 'Lewat ruang tunggu', 'Peserta menunggu, lalu kamu memulai semuanya bersamaan.'],
                [false, 'Langsung mulai', 'Peserta mengerjakan begitu memasukkan kode.'],
              ] as const
            ).map(([v, name, about]) => (
              <label key={name}>
                <input type="radio" name="mode" checked={waitingRoom === v} onChange={() => setWaitingRoom(v)} />
                <span>
                  <b>{name}</b>
                  <small>{about}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <details className="a-more">
            <summary>Keterangan tambahan</summary>
            <Field half label="Bab">
              {(id) => <input id={id} type="text" value={module} onChange={(e) => setModule(e.target.value)} />}
            </Field>
            <Field label="Penjelasan untuk peserta">{(id) => <textarea id={id} rows={3} maxLength={600} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
            <TopicField value={taxonomy} onChange={setTaxonomy} />
          </details>
        </div>
      </Part>
      <Part
        title="Soal tiap jalur"
        about="Satu titik satu soal. Soalnya diambil acak dari seluruh bank soal, dan kamu bisa mengganti yang kurang cocok."
        end={
          <div className="a-inline">
            <Pick label="Topik" value={topic} onChange={(v) => setTopic(v)} options={[['', 'Semua topik'], ...Array.from(new Set(all.map((q) => q.topic).filter(Boolean))).map((t) => [t, topicName(t)] as const)]} />
            <button type="button" className={`btn kc1 ${total === 84 ? 'l' : ''}`} disabled={!data} onClick={() => fill(NODES, total === 84 ? noPicks() : picks)}>
              {total === 84 ? 'Acak ulang semua' : 'Isi semua secara acak'}
            </button>
            {total > 0 && <TextButton onClick={() => setPicks(noPicks())}>Kosongkan</TextButton>}
          </div>
        }
      >
        {!data ? (
          error ? (
            <Trouble onRetry={() => void mutate()} />
          ) : (
            <Loading />
          )
        ) : (
          <>
            <PathMap
              picked={node}
              onPick={setNode}
              end={(n) => (isFull(picks, n) ? 'lengkap' : `${pickedOf(picks, n)}/12`)}
              cell={(n) => <TwelveDots filled={{ knowing: picks[n].knowing.length, applying: picks[n].applying.length, reasoning: picks[n].reasoning.length }} />}
            />
            <div className="x-picker">
              <Bar>
                <h3>{nodeName(node)}</h3>
                <Choice label="Domain kognitif" value={domain} onChange={(v) => setDomain(v)} options={DOMAINS.map((d) => [d, `${DOMAIN_NAME[d]} ${picks[node][d].length}/${NEEDED}`] as const)} />
                <TextButton onClick={() => fill([node], isFull(picks, node) ? { ...picks, [node]: noPicks()[node] } : picks)}>{isFull(picks, node) ? 'Acak ulang jalur ini' : 'Isi jalur ini secara acak'}</TextButton>
              </Bar>
              <Table
                key={node + domain + topic}
                label={`Soal ${DOMAIN_NAME[domain].toLowerCase()} untuk ${nodeName(node).toLowerCase()}`}
                rows={list}
                id={(q) => q.id}
                mark={(q) => (whereUsed.has(q.id) && whereUsed.get(q.id) !== node ? 'off' : undefined)}
                empty={
                  <Nothing
                    title="Belum ada soal untuk jalur ini"
                    action={
                      <Link className="btn l kc1" href="/admin/msat/questions">
                        Buka bank soal Exam
                      </Link>
                    }
                  >
                    {topic ? 'Coba pilih semua topik, atau tambahkan soalnya dulu.' : 'Tambahkan soalnya dulu di bank soal Exam.'}
                  </Nothing>
                }
                columns={[
                  {
                    key: 'soal',
                    label: 'Soal',
                    wide: true,
                    cell: (q) => {
                      const at = whereUsed.get(q.id);
                      const other = at && at !== node;
                      return (
                        <label className="x-check">
                          <input type="checkbox" checked={!!at && !other} disabled={!!other} onChange={() => toggle(q)} />
                          <Two sub={other ? `Sudah dipakai di ${nodeName(at).toLowerCase()}` : topicName(q.topic)}>{plain(q.stem)}</Two>
                        </label>
                      );
                    },
                  },
                  { key: 'kunci', label: 'Jawaban', cell: (q) => `${q.correctAnswer}. ${plain(q.options[q.correctAnswer] ?? '')}` },
                  { key: 'level', label: 'Level', extra: true, sort: (q) => q.cognitiveLevel, cell: (q) => q.cognitiveLevel },
                ]}
              />
            </div>
          </>
        )}
      </Part>
      <div className="x-ready">
        <p role="status">
          {problem ? (
            <span className="a-problem">{problem}</span>
          ) : missing.length ? (
            <>
              <b>{count(total)} dari 84 soal.</b> Masih perlu {missing.join(', ')}.
            </>
          ) : (
            <>
              <b>Siap dibuat.</b> Kode {code}, {minutes} menit tiap tahap, {waitingRoom ? 'lewat ruang tunggu' : 'langsung mulai'}.
            </>
          )}
        </p>
        <button type="button" className="btn" disabled={busy || missing.length > 0} onClick={() => void save()}>
          {busy ? 'Menyimpan' : 'Buat ujian'}
        </button>
      </div>
    </Page>
  );
};
