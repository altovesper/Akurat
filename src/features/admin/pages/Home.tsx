'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import type { Overview } from '@/server/insights';
import type { AttentionSummary } from '@/lib/admin-attention';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { useAuth } from '@/context/AuthContext';
import { useAttention } from '../AdminFrame';
import { DotDays, DotRows, type DaySeries } from '../charts';
import { ago, clock, count, day } from '../format';
import { actionWords, targetWords, waiting, type AuditLog } from '../words';
import { Icon, type IconName } from '@/features/classroom/ui/icons';
import { Choice, Loading, Nothing, Page, Pager, Part, Trouble, Two, type Figure } from '../ui';

const SERIES = [
  { key: 'school', label: 'Ujian sekolah', one: 'ujian sekolah', color: 'var(--sekolah)', tone: 'sekolah' },
  { key: 'exam', label: 'AKURAT Exam', one: 'sesi Exam', color: 'var(--exam)', tone: 'exam' },
  { key: 'people', label: 'Akun baru', one: 'akun baru', color: 'var(--akun)', tone: 'akun' },
] as const;
const PERIODS = [
  ['7', '7 hari'],
  ['30', '30 hari'],
  ['90', '90 hari'],
] as const;

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
function change(now: number, before: number, days: number): string {
  if (!before) return `${days} hari sebelumnya belum ada`;
  return `${now > before ? 'Naik' : now < before ? 'Turun' : 'Sama'} dari ${count(before)}`;
}
function greet(hour: number): string {
  return hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam';
}
const and = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} dan ${parts[parts.length - 1]}`);

const ICON: Record<string, [IconName, string]> = { payments: ['wallet', 'pay'], unpaid: ['wallet', 'pay'], anomalies: ['flag', 'exam'], verifications: ['identity', 'people'] };
const iconFor = (key: string, href: string): [IconName, string] =>
  ICON[key] ?? (/certificates/.test(href) ? ['award', 'award'] : /msat|ujian/.test(href) ? ['exam', 'exam'] : /schools|teachers|users/.test(href) ? ['school', 'people'] : ['info', 'else']);
const TODO_SIZE = 5;
const Todo: FC<{ data: Overview; attention?: AttentionSummary }> = ({ data, attention }) => {
  const [page, setPage] = useState(0);
  const urgent = (attention?.items ?? []).filter((i) => i.tone === 'urgent').map((i) => ({ key: i.key, count: i.count, href: i.href, ...waiting(i) }));
  const all = [...urgent, ...data.checks.map((c) => ({ ...c, title: c.title.replace(/^\d+ /, ''), verb: c.action }))];
  if (!all.length) return <Nothing title="Semua sudah beres">Pembayaran, verifikasi, dan sertifikat tidak ada yang menunggu.</Nothing>;
  const pages = Math.ceil(all.length / TODO_SIZE);
  const at = Math.min(page, pages - 1);
  return (
    <>
      <ul className="a-todo">
        {all.slice(at * TODO_SIZE, (at + 1) * TODO_SIZE).map((i) => {
          const [icon, tone] = iconFor(i.key, i.href);
          return (
            <li key={i.key}>
              <Link href={i.href}>
                <i className={`k-${tone}`}>
                  <Icon name={icon} />
                </i>
                <span>
                  <b>
                    <strong>{count(i.count)}</strong> {i.title.replace(/^./, (c) => c.toLowerCase())}
                  </b>
                  <small>{i.detail}</small>
                </span>
                <em>
                  {i.verb}
                  <Icon name="right" />
                </em>
              </Link>
            </li>
          );
        })}
      </ul>
      {pages > 1 && <Pager at={at} pages={pages} onGo={setPage} />}
    </>
  );
};

export const Home: FC = () => {
  const { profile } = useAuth();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data, error, mutate } = useAuthSWR<Overview>(`/api/admin/insights?scope=home&days=${days}`, { refreshInterval: 60_000, keepPreviousData: true });
  const attention = useAttention();
  const live = attention?.items.filter((i) => i.tone === 'live') ?? [];
  const first = (profile?.displayName ?? 'Admin').split(' ')[0];
  const hour = Number(new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date())) % 24;

  if (!data) return <Page title={`${greet(hour)}, ${first}.`}>{error ? <Trouble onRetry={() => void mutate()} /> : <Loading />}</Page>;
  const people = data.series.accounts.map((n, d) => n + data.series.participants[d]);
  const values = { school: data.series.school, exam: data.series.exam, people };
  const before = { school: data.before.school, exam: data.before.exam, people: data.before.accounts + data.before.participants };
  const series: DaySeries[] = SERIES.map((s) => ({ key: s.key, label: s.label, one: s.one, color: s.color, values: values[s.key] }));
  const today = SERIES.map((s) => [values[s.key][data.days - 1], s.one] as const).filter(([n]) => n > 0);
  const figures: Figure[] = SERIES.map((s) => ({ label: s.label, value: count(sum(values[s.key])), note: change(sum(values[s.key]), before[s.key], data.days), tone: s.tone }));
  const t = data.totals;
  return (
    <Page
      title={`${greet(hour)}, ${first}.`}
      facts={figures.map((f) => ({ ...f, label: `${f.label}, ${data.days} hari` }))}
      about={
        <>
          {today.length ? `Hari ini ada ${and(today.map(([n, one]) => `${count(n)} ${one}`))}. ` : 'Hari ini belum ada ujian atau akun baru. '}
          {live.map((l) => (
            <Link key={l.key} className="lk" href={l.href}>
              {l.count} {waiting(l).title}.
            </Link>
          ))}
        </>
      }
    >
      <div className="a-home">
        <div>
          <Part title="Yang terjadi" about="Satu titik adalah satu kejadian." end={<Choice label="Rentang waktu" value={days} onChange={(v) => setDays(v)} options={PERIODS} />}>
            <DotDays key={data.days} today={data.today ?? new Date().toISOString().slice(0, 10)} series={series} />
          </Part>
          <Part
            title="Isi AKURAT sekarang"
            end={
              <Link className="lk" href="/admin/users">
                Lihat semua akun
              </Link>
            }
          >
            <dl className="a-census">
              {(
                [
                  ['Siswa', t.students, '/admin/users?peran=student', 'class'],
                  ['Guru', t.teachers, '/admin/teachers', 'person'],
                  ['Peserta Exam', t.participants, '/admin/exam-users', 'identity'],
                  ['Sekolah', t.schools, '/admin/schools', 'school'],
                  ['Kelas', t.classes, '/admin/classes', 'pin'],
                  ['Soal sekolah', t.questions, '/admin/questions', 'question'],
                  ['Soal Exam', t.examQuestions, '/admin/msat/questions', 'exam'],
                  ['Materi', t.materials, '/admin/content', 'material'],
                ] as const
              ).map(([label, n, href, icon]) => (
                <Link key={label} href={href}>
                  <Icon name={icon} />
                  <dt>{label}</dt>
                  <dd>{count(n)}</dd>
                </Link>
              ))}
            </dl>
            <DotRows
              total={t.students + t.teachers + t.admins}
              items={[
                { label: 'Masuk minggu ini', value: t.week, color: 'var(--violet)' },
                { label: 'Dinonaktifkan', value: t.inactive, color: 'var(--red)' },
              ]}
            />
          </Part>
          <Recent />
        </div>
        <div>
          <Part title="Yang perlu dikerjakan">
            <Todo data={data} attention={attention} />
          </Part>
          <Part title="Jadwal terdekat">
            {data.upcoming.length ? (
              <ul className="a-next">
                {data.upcoming.map((u) => (
                  <li key={u.id}>
                    <Link href={u.kind === 'exam' ? `/admin/msat/${u.id}` : '/admin/ujian'}>
                      <Two sub={u.kind === 'exam' ? `AKURAT Exam, kode ${u.code}` : `Ujian sekolah, ${u.code}`}>{u.title}</Two>
                      <span>
                        {day(u.at)}
                        <small>{clock(u.at)} WIB</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Nothing
                title="Belum ada jadwal"
                action={
                  <Link className="btn l kc1" href="/admin/msat/create">
                    Buat ujian
                  </Link>
                }
              >
                Ujian yang dijadwalkan muncul di sini.
              </Nothing>
            )}
          </Part>
        </div>
      </div>
    </Page>
  );
};
const Recent: FC = () => {
  const { data } = useAuthSWR<{ logs: AuditLog[] }>('/api/admin/audit?limit=5', { refreshInterval: 60_000 });
  if (!data?.logs?.length) return null;
  return (
    <Part
      title="Aktivitas admin"
      end={
        <Link className="lk" href="/admin/logs">
          Semua catatan
        </Link>
      }
    >
      <ul className="a-news">
        {data.logs.slice(0, 5).map((l) => (
          <li key={l.id}>
            <div>
              {actionWords(l.action)}
              {targetWords(l) && `: ${targetWords(l)}`}
              <small>{ago(l.timestamp)}</small>
            </div>
          </li>
        ))}
      </ul>
    </Part>
  );
};
