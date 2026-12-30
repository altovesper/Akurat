'use client';

import { FC, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ExamInsights, SchoolInsights } from '@/server/insights';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { DotRows, DotScores, Scale, Spread, type Zone } from '../charts';
import { count, day, decimal } from '../format';
import { ItemQuality } from '../ItemQuality';
import { measurementError, reliabilityWords, spreadWords } from '../reading';
import { Loading, Nothing, Page, Part, Pick, Table, Trouble, Two, type Figure } from '../ui';

type Insights = SchoolInsights & Partial<Omit<ExamInsights, keyof SchoolInsights>>;

const SCOPES = {
  school: { href: '/admin/analytics', name: 'Ujian sekolah', people: 'siswa', color: 'var(--sekolah)', paper: 'pengerjaan' },
  exam: { href: '/admin/analytics/exam', name: 'AKURAT Exam', people: 'peserta', color: 'var(--exam)', paper: 'sesi' },
} as const;

export const ScopeTabs: FC = () => {
  const path = usePathname();
  return (
    <nav className="tab a-tabs" aria-label="Statistik">
      {Object.values(SCOPES).map((s) => (
        <Link key={s.href} href={s.href} aria-current={path === s.href ? 'page' : undefined}>
          {s.name}
        </Link>
      ))}
    </nav>
  );
};

/* ---------- three stages ---------- */

interface Knot {
  key: string;
  name: string;
  next?: Knot[];
}
const TREE: Knot = {
  key: 'medium',
  name: 'Tahap 1, soal sedang',
  next: [
    {
      key: 'medium>tinggi',
      name: 'Tahap 2, soal sulit',
      next: [
        { key: 'medium>tinggi>tinggi', name: 'Tahap 3, soal tersulit' },
        { key: 'medium>tinggi>medium', name: 'Tahap 3, soal sedang' },
      ],
    },
    {
      key: 'medium>rendah',
      name: 'Tahap 2, soal mudah',
      next: [
        { key: 'medium>rendah>medium', name: 'Tahap 3, soal sedang' },
        { key: 'medium>rendah>rendah', name: 'Tahap 3, soal termudah' },
      ],
    },
  ],
};
const Branch: FC<{ knot: Knot; path: Record<string, number>; each: number }> = ({ knot, path, each }) => {
  const n = path[knot.key] ?? 0;
  const passed = path[`${knot.key}>lulus`] ?? 0;
  return (
    <li>
      <div className="knot">
        <b>{knot.name}</b>
        <span className="dots" aria-hidden="true">
          {Array.from({ length: Math.ceil(n / each) }, (_, i) => (
            <i key={i} className={knot.next || i < Math.round(passed / each) ? '' : 'no'} />
          ))}
        </span>
        <small>
          {count(n)} sesi{!knot.next && n > 0 && `, ${count(passed)} lulus tahap ini`}
        </small>
      </div>
      {knot.next && (
        <ul>
          {knot.next.map((k) => (
            <Branch key={k.key} knot={k} path={path} each={each} />
          ))}
        </ul>
      )}
    </li>
  );
};
export const StageTree: FC<{ path: Record<string, number> }> = ({ path }) => {
  const each = Math.max(1, Math.ceil((path.medium ?? 0) / 180));
  return (
    <>
      <ul className="a-tree">
        <Branch knot={TREE} path={path} each={each} />
      </ul>
      <p className="p">Satu titik {each > 1 ? `${each} sesi` : 'satu sesi'}. Yang lulus sebuah tahap mendapat soal lebih sulit di tahap berikutnya. Di tahap 3, titik pucat belum lulus.</p>
    </>
  );
};

/* ---------- page ---------- */

const TRUST: Zone[] = [
  { to: 0.5, name: 'Rendah', tone: 'bad' },
  { to: 0.7, name: 'Cukup', tone: 'wait' },
  { to: 0.8, name: 'Baik', tone: 'ok' },
  { to: 1, name: 'Kuat', tone: 'best' },
];
const VARIETY: Zone[] = [
  { to: 10, name: 'Seragam', tone: 'wait' },
  { to: 20, name: 'Sedang', tone: 'ok' },
  { to: 40, name: 'Beragam', tone: 'best' },
];

const GRADES = [
  ['Istimewa', 'Lulus soal tersulit di tahap 3'],
  ['Unggul', 'Sampai di soal tersulit, atau lulus soal sedang dari jalur sulit'],
  ['Madya', 'Berakhir di soal sedang'],
  ['Semenjana', 'Lulus soal termudah, atau belum lulus soal sedang dari jalur mudah'],
  ['Terbatas', 'Belum lulus soal termudah'],
] as const;
const DOMAINS = [
  ['knowing', 'Knowing', 'Pemahaman konsep'],
  ['applying', 'Applying', 'Penerapan konsep'],
  ['reasoning', 'Reasoning', 'Penalaran konsep'],
] as const;

export const Statistics: FC<{ scope: keyof typeof SCOPES }> = ({ scope }) => {
  const words = SCOPES[scope];
  const [exam, setExam] = useState('');
  // An exam page links straight to its own numbers.
  useEffect(() => setExam(new URLSearchParams(window.location.search).get('ujian') ?? ''), []);
  const all = useAuthSWR<Insights>(`/api/admin/insights?scope=${scope}`, { refreshInterval: 0 });
  const one = useAuthSWR<Insights>(exam ? `/api/admin/insights?scope=${scope}&exam=${exam}` : null, { refreshInterval: 0 });
  const { data, error, mutate } = exam ? one : all;
  const chosen = all.data?.exams.find((e) => e.id === exam);
  const choose = (id: string) => {
    setExam(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const head = (
    <div className="a-panel a-pickline">
      <ScopeTabs />
      {!!all.data?.exams.length && <Pick label="Ujian" value={exam} onChange={setExam} options={[['', 'Semua ujian'], ...all.data.exams.map((e) => [e.id, `${e.title}, ${e.place}`] as const)]} />}
    </div>
  );
  const title = 'Statistik';
  const about = 'Sebaran nilai, keandalan ujian, dan mutu tiap soal, beserta artinya.';
  if (!data)
    return (
      <Page title={title} about={about}>
        {head}
        {error ? <Trouble onRetry={() => void mutate()} /> : <Loading rows={7} />}
      </Page>
    );
  const s = data.summary;
  const trust = reliabilityWords(data.kr20);
  const slip = s ? measurementError(s, data.kr20) : null;
  const done = data.status.completed ?? 0;
  const started = Object.values(data.status).reduce((a, b) => a + b, 0);
  const share = (done / Math.max(1, started)) * 100;
  const facts: Figure[] = s
    ? [
        { label: 'Rata-rata', value: decimal(s.mean), note: `Median ${decimal(s.median)}` },
        { label: 'Separuh di tengah', value: `${decimal(s.q1, 0)} sampai ${decimal(s.q3, 0)}`, note: `Terendah ${decimal(s.min, 0)}, tertinggi ${decimal(s.max, 0)}` },
        { label: 'Yang dinilai', value: count(s.n), note: words.people },
        { label: 'Selesai', value: `${decimal(share, 0)}%`, note: `${count(done)} dari ${count(started)} ${words.paper}` },
      ]
    : [];
  return (
    <Page title={title} about={about} facts={facts}>
      {head}
      {!s ? (
        <Nothing title="Belum ada nilai">Statistik muncul setelah ada {words.people} yang menyelesaikan ujian.</Nothing>
      ) : (
        <>
          <div className="a-side-by">
            <Part title={chosen ? chosen.title : `Sebaran nilai ${words.name === 'AKURAT Exam' ? 'AKURAT Exam' : 'ujian sekolah'}`} about={spreadWords(s, words.people)}>
              <DotScores scores={data.scores} summary={s} color={words.color} people={words.people} height={330} />
            </Part>
            <Part title="Bisa dipercaya?" className="a-trust">
              <div>
                <h3>Keandalan (KR-20)</h3>
                <b className="big">{data.kr20 === null ? 'Belum ada' : decimal(data.kr20, 2)}</b>
                {data.kr20 !== null && <Scale label="Keandalan" value={Math.max(0, data.kr20)} max={1} zones={TRUST} shown={decimal(data.kr20, 2)} />}
                <p>{trust.means}</p>
              </div>
              <div>
                <h3>Simpangan baku</h3>
                <b className="big">{decimal(s.sd)}</b>
                <Scale label="Simpangan baku" value={Math.min(40, s.sd)} max={40} zones={VARIETY} shown={decimal(s.sd)} />
                <p>{s.sd > 20 ? 'Kemampuannya beragam. Siapkan soal untuk lebih dari satu tingkat.' : s.sd > 10 ? 'Kemampuannya cukup berdekatan.' : 'Nilainya hampir seragam, jadi sulit membedakan siapa yang lebih paham.'}</p>
              </div>
              {slip !== null && (
                <div>
                  <h3>Galat pengukuran</h3>
                  <b className="big">{decimal(slip)}</b>
                  <p>
                    Nilai 60 sebenarnya bisa berarti {decimal(60 - slip, 0)} sampai {decimal(60 + slip, 0)}. Selisih di bawah {decimal(slip, 0)} poin belum tentu beda kemampuan.
                  </p>
                </div>
              )}
            </Part>
          </div>
          {scope === 'exam' && data.path && (
            <Part title="Jalur tiga tahap" about="Setiap peserta melewati tiga tahap. Soal tahap berikutnya mengikuti hasil tahap sebelumnya.">
              <StageTree path={data.path} />
            </Part>
          )}
          {scope === 'exam' && data.domains && data.grades && (
            <div className="a-two-col">
              <Part title="Cara berpikir" about="Persentase jawaban benar per jenis soal.">
                <DotRows total={100} unit="%" items={DOMAINS.map(([k, name, note]) => ({ label: name, value: data.domains![k] ?? 0, color: 'var(--exam)', note }))} />
              </Part>
              <Part title="Predikat" about="Ditentukan oleh jalur tahap, bukan oleh nilai angka.">
                <DotRows items={GRADES.map(([name, note]) => ({ label: name, value: data.grades![name] ?? 0, color: 'var(--exam)', note }))} />
              </Part>
            </div>
          )}
          <Part title="Mutu soal" about="Soal yang baik dijawab benar oleh 20 sampai 90 dari 100 orang, dan lebih sering dijawab benar oleh yang nilainya tinggi (daya beda 0,2 ke atas).">
            <ItemQuality key={exam} items={data.items} />
          </Part>
          {!exam && (
            <Part title="Per ujian" about="Garis tebal berisi separuh orang di tengah, garis hitam adalah median. Pilih ujian untuk melihat rinciannya.">
              <Table
                label="Ringkasan nilai per ujian"
                rows={data.exams}
                id={(e) => e.id}
                size={5}
                onOpen={(e) => choose(e.id)}
                empty={null}
                columns={[
                  { key: 'judul', label: 'Ujian', wide: true, sort: (e) => e.title, cell: (e) => <Two sub={[e.place, e.person].filter(Boolean).join(', ')}>{e.title}</Two> },
                  { key: 'sebar', label: 'Sebaran', cell: (e) => e.summary && <Spread summary={e.summary} color={words.color} /> },
                  { key: 'rata', label: 'Rata-rata', align: 'right', sort: (e) => e.summary?.mean ?? null, cell: (e) => e.summary && decimal(e.summary.mean) },
                  { key: 'sb', label: 'Simpangan', align: 'right', extra: true, sort: (e) => e.summary?.sd ?? null, cell: (e) => e.summary && decimal(e.summary.sd) },
                  { key: 'n', label: 'Orang', align: 'right', sort: (e) => e.summary?.n ?? null, cell: (e) => e.summary && count(e.summary.n) },
                  { key: 'hari', label: 'Tanggal', align: 'right', extra: true, sort: (e) => e.at, cell: (e) => day(e.at) },
                ]}
              />
            </Part>
          )}
        </>
      )}
    </Page>
  );
};
