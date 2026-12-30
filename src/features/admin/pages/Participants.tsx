'use client';

import { FC, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { Icon } from '@/features/classroom/ui/icons';
import { Avatar, SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { ago, count, day, decimal, millis } from '../format';
import { Bar, has, Loading, Nothing, Page, Pager, State, Switch, Table, TextButton, Tiles, Trouble } from '../ui';
import { useAdmin } from '../useAdmin';
import { AdjustSheet } from './Tokens';
import { Who } from './Users';

type Check = 'unverified' | 'pending' | 'verified' | 'rejected';
interface Person {
  id: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  gender: string;
  identityType: string;
  identityNumber: string;
  institution: string;
  birthPlace: string;
  birthDate: string;
  address: string;
  photoURL: string | null;
  verificationStatus: Check;
  verificationNotes: string;
  tokenBalance: number;
  isActive: boolean;
  createdAt: unknown;
  lastLoginAt?: unknown;
}
interface Attempt {
  id: string;
  examTitle?: string;
  status: string;
  finalScore?: number | null;
  score?: number | null;
  finalGrade?: string | null;
  createdAt: unknown;
}
const CHECK: Record<Check, [string, 'ok' | 'wait' | 'bad' | 'off']> = { pending: ['Menunggu diperiksa', 'wait'], unverified: ['Belum mengirim', 'off'], verified: ['Terverifikasi', 'ok'], rejected: ['Ditolak', 'bad'] };
const checkOf = (p: Person) => CHECK[p.verificationStatus] ?? CHECK.unverified;

function useVerify(done: () => void) {
  const { call, act } = useAdmin();
  const ask = useAsk();
  const patch = async (p: Person, body: Record<string, unknown>, said: string) => {
    const ok = await act(() => call(`/api/admin/exam-users/${p.id}`, { method: 'PATCH', body }), said);
    if (ok) done();
    return ok;
  };
  return {
    patch,
    accept: (p: Person) => patch(p, { verificationStatus: 'verified', verificationNotes: '' }, `Identitas ${p.displayName} diterima`),
    refuse: async (p: Person) => {
      const note = await ask({
        title: `Tolak identitas ${p.displayName}?`,
        body: 'Peserta mendapat pemberitahuan beserta alasannya, dan bisa memperbaiki datanya lalu mengirim lagi.',
        yes: 'Tolak',
        danger: true,
        reason: { label: 'Apa yang perlu diperbaiki?', least: 5, placeholder: 'Misalnya: nomor identitas tidak sesuai dengan nama' },
      });
      return note ? patch(p, { verificationStatus: 'rejected', verificationNotes: note }, 'Identitas ditolak') : false;
    },
  };
}

const PersonDetail: FC<{ person: Person; onDone: () => void }> = ({ person: p, onDone }) => {
  const { data } = useAuthSWR<{ examHistory: Attempt[] }>(`/api/admin/exam-users/${p.id}`, { refreshInterval: 0 });
  const { open, close } = useSheet();
  const verify = useVerify(onDone);
  const [active, setActive] = useState(p.isActive !== false);
  const [label, tone] = checkOf(p);
  const facts: Array<[string, string]> = [
    ['Identitas', [p.identityType, p.identityNumber].filter(Boolean).join(' ') || 'Belum diisi'],
    ['Institusi', p.institution || 'Belum diisi'],
    ['Lahir', [p.birthPlace, p.birthDate && day(p.birthDate)].filter(Boolean).join(', ') || 'Belum diisi'],
    ['Jenis kelamin', p.gender === 'L' ? 'Laki-laki' : p.gender === 'P' ? 'Perempuan' : 'Belum diisi'],
    ['Telepon', p.phoneNumber || 'Belum diisi'],
    ['Alamat', p.address || 'Belum diisi'],
    ['Mendaftar', day(p.createdAt)],
  ];
  return (
    <SheetFrame
      title={p.displayName || 'Tanpa nama'}
      footer={
        <div className="br2">
          {p.verificationStatus !== 'verified' && (
            <button type="button" className="btn" onClick={() => void verify.accept(p).then((ok) => ok && close())}>
              Terima identitas
            </button>
          )}
          <button type="button" className="btn l" onClick={() => open(<AdjustSheet person={p} onDone={onDone} />, 'sdg')}>
            Ubah saldo token
          </button>
          {p.verificationStatus !== 'rejected' && (
            <TextButton danger onClick={() => void verify.refuse(p).then((ok) => ok && close())}>
              {p.verificationStatus === 'verified' ? 'Batalkan verifikasi' : 'Tolak'}
            </TextButton>
          )}
        </div>
      }
    >
      <div className="a-person">
        <Avatar name={p.displayName || '?'} photo={p.photoURL} />
        <div>
          <b>{p.email}</b>
          <small>
            <State tone={tone}>{label}</State>
            {p.verificationNotes && `: ${p.verificationNotes}`}. Saldo {count(p.tokenBalance ?? 0)} token.
          </small>
        </div>
      </div>
      <dl className="a-facts">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <Switch
        label="Akun aktif"
        about={active ? 'Bisa masuk dan mengikuti ujian.' : 'Tidak bisa masuk. Hasil dan saldonya tetap tersimpan.'}
        on={active}
        onChange={(on) => {
          setActive(on);
          void verify.patch(p, { isActive: on }, on ? 'Akun diaktifkan' : 'Akun dinonaktifkan').then((ok) => !ok && setActive(!on));
        }}
      />
      <h3 className="a-sub">Ujian yang diikuti</h3>
      {!data ? (
        <Loading rows={2} />
      ) : !data.examHistory.length ? (
        <p className="p">Belum pernah mengikuti ujian.</p>
      ) : (
        <Table
          label="Ujian yang diikuti"
          rows={data.examHistory}
          id={(a) => a.id}
          size={5}
          empty={null}
          columns={[
            { key: 'ujian', label: 'Ujian', wide: true, cell: (a) => a.examTitle ?? 'AKURAT Exam' },
            { key: 'nilai', label: 'Nilai', align: 'right', cell: (a) => (a.status !== 'completed' ? (a.status === 'cancelled' ? 'Dibatalkan' : 'Berjalan') : decimal(a.finalScore ?? a.score ?? 0)) },
            { key: 'hari', label: 'Tanggal', align: 'right', sort: (a) => millis(a.createdAt), cell: (a) => day(a.createdAt) },
          ]}
        />
      )}
    </SheetFrame>
  );
};

/** The queue at the left, and at the right the card of whoever is being checked. */
const Desk: FC<{ people: Person[]; same: Person[]; verify: ReturnType<typeof useVerify>; onOpen: (p: Person) => void }> = ({ people, same, verify, onOpen }) => {
  const [chosen, setChosen] = useState(people[0].id);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const copy = useCopy();
  const i = Math.max(
    0,
    people.findIndex((p) => p.id === chosen)
  );
  const p = people[i];
  const pages = Math.ceil(people.length / 5);
  const at = Math.min(page, pages - 1);
  const twin = p.identityNumber ? same.find((x) => x.id !== p.id && x.identityNumber === p.identityNumber) : undefined;
  const digits = p.identityNumber.replace(/\D/g, '').length;
  const wanted = { KTP: 16, NISN: 10 }[p.identityType];
  const checks: Array<[boolean, string, string]> = [
    [Boolean(p.photoURL), 'Foto diri ada', 'Belum ada foto diri'],
    [!twin, 'Nomor belum dipakai peserta lain', `Nomor yang sama dipakai ${twin?.displayName ?? 'peserta lain'}`],
    [!wanted || digits === wanted, wanted ? `Nomor ${p.identityType} ${wanted} angka` : 'Jenis identitas diisi', `Nomor ${p.identityType} biasanya ${wanted} angka, ini ${digits}`],
    [Boolean(p.birthDate && p.institution), 'Tanggal lahir dan institusi terisi', 'Tanggal lahir atau institusi masih kosong'],
  ];
  /** Goes on to the next person once this one is decided. */
  const decide = async (work: (p: Person) => Promise<boolean>) => {
    const next = people[i + 1] ?? people[i - 1];
    setBusy(true);
    if ((await work(p)) && next) {
      setChosen(next.id);
      setPage(Math.floor(Math.min(i, people.length - 2) / 5));
    }
    setBusy(false);
  };
  return (
    <section className="a-panel p-desk">
      <div className="p-queue">
        <h2>Antrean</h2>
        <ol>
          {people.slice(at * 5, at * 5 + 5).map((x) => (
            <li key={x.id}>
              <button type="button" aria-pressed={x.id === p.id} onClick={() => setChosen(x.id)}>
                <Avatar name={x.displayName || '?'} photo={x.photoURL} />
                <span>
                  <b>{x.displayName}</b>
                  <small>{x.institution || x.email}</small>
                </span>
                <time>{ago(x.createdAt)}</time>
              </button>
            </li>
          ))}
        </ol>
        <Pager at={at} pages={pages} onGo={setPage}>
          {count(people.length)} menunggu
        </Pager>
      </div>
      <article className="p-case" aria-label={`Identitas ${p.displayName}`}>
        <div className="p-card">
          <header>
            <b>Kartu peserta</b>
            <span>
              {i + 1} dari {count(people.length)}
            </span>
          </header>
          <div className="p-face">{p.photoURL ? <img src={p.photoURL} alt={`Foto ${p.displayName}`} /> : <Avatar name={p.displayName || '?'} />}</div>
          <div className="p-who">
            <h3>{p.displayName}</h3>
            <p>{p.institution || 'Institusi belum diisi'}</p>
            <dl>
              <div>
                <dt>{p.identityType || 'Nomor identitas'}</dt>
                <dd className="num">
                  {p.identityNumber || 'Belum diisi'}{' '}
                  {p.identityNumber && (
                    <button type="button" className="lk" onClick={() => copy(p.identityNumber, 'Nomor disalin')}>
                      Salin
                    </button>
                  )}
                </dd>
              </div>
              <div>
                <dt>Lahir</dt>
                <dd>{[p.birthPlace, p.birthDate && day(p.birthDate)].filter(Boolean).join(', ') || 'Belum diisi'}</dd>
              </div>
              <div>
                <dt>Jenis kelamin</dt>
                <dd>{p.gender === 'L' ? 'Laki-laki' : p.gender === 'P' ? 'Perempuan' : 'Belum diisi'}</dd>
              </div>
              <div>
                <dt>Telepon</dt>
                <dd>{p.phoneNumber || 'Belum diisi'}</dd>
              </div>
              <div className="wide">
                <dt>Email</dt>
                <dd>{p.email}</dd>
              </div>
            </dl>
          </div>
        </div>
        <ul className="p-checks">
          {checks.map(([good, yes, no]) => (
            <li key={yes} className={good ? 'ok' : 'no'}>
              <Icon name={good ? 'check' : 'warning'} />
              {good ? yes : no}
            </li>
          ))}
        </ul>
        <div className="p-acts">
          <button type="button" className="btn" disabled={busy} onClick={() => void decide(verify.accept)}>
            Terima identitas
          </button>
          <button type="button" className="btn l" disabled={busy} onClick={() => void decide(verify.refuse)}>
            Tolak dan beri alasan
          </button>
          <TextButton onClick={() => onOpen(p)}>Riwayat dan token</TextButton>
        </div>
      </article>
    </section>
  );
};

export const Participants: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ users: Person[] }>('/api/admin/exam-users?limit=5000');
  const { open } = useSheet();
  const [look, setLook] = useState<Check | 'all' | null>(null);
  const [query, setQuery] = useState('');
  const refresh = () => void mutate();
  const verify = useVerify(refresh);
  const show = (u: Person) => open(<PersonDetail person={u} onDone={refresh} />, 'sdg');
  const users = data?.users ?? [];
  const n = (k: Check) => users.filter((u) => (u.verificationStatus ?? 'unverified') === k).length;
  // Opens on what waits, when something waits.
  const view = look ?? (n('pending') ? 'pending' : 'all');
  const rows = users.filter((u) => (view === 'all' || (u.verificationStatus ?? 'unverified') === view) && has(query, u.displayName, u.email, u.institution, u.identityNumber));
  return (
    <Page title="Peserta" about="Akun AKURAT Exam, terpisah dari akun sekolah. Periksa identitasnya supaya nama di sertifikat benar.">
      {!data ? (
        error ? (
          <Trouble onRetry={refresh} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <Tiles
            label="Verifikasi"
            value={view}
            onChange={(v) => (setLook(v), setQuery(''))}
            options={[
              { key: 'pending', name: 'Menunggu', n: n('pending'), icon: 'identity', note: 'Periksa satu per satu', tone: 'pay' },
              { key: 'verified', name: 'Terverifikasi', n: n('verified'), icon: 'shield', note: 'Nama di sertifikat benar', tone: 'award' },
              { key: 'rejected', name: 'Ditolak', n: n('rejected'), icon: 'ban', note: 'Diminta memperbaiki', tone: 'exam' },
              { key: 'unverified', name: 'Belum mengirim', n: n('unverified'), icon: 'clock', note: 'Data belum lengkap', tone: 'else' },
              { key: 'all', name: 'Semua', n: users.length, icon: 'class', note: 'Setiap peserta', tone: 'all' },
            ]}
          />
          <Bar>
            <SearchBox value={query} onChange={setQuery} label="Cari nama, email, institusi, nomor" />
          </Bar>
          {view === 'pending' ? (
            rows.length ? (
              <Desk key={query} people={rows} same={users} verify={verify} onOpen={show} />
            ) : (
              <Nothing title={query ? 'Tidak ada peserta yang cocok' : 'Semua identitas sudah diperiksa'}>{!query && 'Peserta yang baru mengirim identitas muncul di sini.'}</Nothing>
            )
          ) : (
            <Table
              key={view}
              label="Peserta AKURAT Exam"
              rows={rows}
              id={(u) => u.id}
              onOpen={show}
              empty={<Nothing title={query || view !== 'all' ? 'Tidak ada peserta yang cocok' : 'Belum ada peserta'}>{!query && view === 'all' && 'Peserta muncul di sini setelah mendaftar di AKURAT Exam.'}</Nothing>}
              columns={[
                { key: 'nama', label: 'Peserta', wide: true, sort: (u) => u.displayName, cell: (u) => <Who name={u.displayName} email={u.email} photo={u.photoURL} /> },
                { key: 'dari', label: 'Institusi', extra: true, sort: (u) => u.institution, cell: (u) => u.institution || 'Belum diisi' },
                { key: 'id', label: 'Identitas', extra: true, cell: (u) => [u.identityType, u.identityNumber].filter(Boolean).join(' ') || 'Belum diisi' },
                { key: 'cek', label: 'Verifikasi', sort: (u) => checkOf(u)[0], cell: (u) => (u.isActive === false ? <State tone="bad">Akun mati</State> : <State tone={checkOf(u)[1]}>{checkOf(u)[0]}</State>) },
                { key: 'token', label: 'Token', align: 'right', sort: (u) => u.tokenBalance, cell: (u) => count(u.tokenBalance ?? 0) },
                { key: 'daftar', label: 'Mendaftar', align: 'right', extra: true, sort: (u) => millis(u.createdAt), cell: (u) => ago(u.createdAt) },
              ]}
            />
          )}
        </>
      )}
    </Page>
  );
};
