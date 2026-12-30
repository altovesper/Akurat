'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { count, day, decimal, millis } from '../format';
import { Bar, has, Loading, Nothing, Page, State, Table, TextButton, Tiles, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';

type Status = 'pending_approval' | 'approved' | 'sent' | 'revoked';
interface Certificate {
  id: string;
  examTitle: string;
  score: number;
  predikat: string;
  certificateNo: string;
  status: Status;
  issuedAt: unknown;
  approvedAt: unknown;
  sentAt: unknown;
  revokedAt?: unknown;
  userName: string;
  userEmail: string;
}
const STATUS: Record<Status, [string, 'ok' | 'wait' | 'bad' | 'off']> = { pending_approval: ['Menunggu disetujui', 'wait'], approved: ['Disetujui', 'ok'], sent: ['Dikirim', 'ok'], revoked: ['Dicabut', 'bad'] };
type Action = 'approve' | 'send' | 'revoke' | 'restore';
const SAID: Record<Action, string> = { approve: 'Sertifikat disetujui', send: 'Peserta sudah diberi tahu', revoke: 'Sertifikat dicabut', restore: 'Sertifikat dipulihkan' };
/** The next step for each state. */
const NEXT: Partial<Record<Status, [Action, string]>> = { pending_approval: ['approve', 'Setujui'], approved: ['send', 'Kirim ke peserta'], revoked: ['restore', 'Pulihkan'] };

function useCertificate(done: () => void) {
  const { call, act } = useAdmin();
  const ask = useAsk();
  return async (c: Certificate, action: Action) => {
    if (action === 'send' && !(await ask({ title: `Kirim sertifikat ke ${c.userName}?`, body: 'Peserta mendapat pemberitahuan dan bisa langsung mengunduhnya.', yes: 'Kirim ke peserta' }))) return false;
    if (action === 'revoke' && !(await ask({ title: `Cabut sertifikat ${c.userName}?`, body: 'Peserta diberi tahu dan sertifikatnya tidak berlaku sampai kamu memulihkannya.', yes: 'Cabut sertifikat', danger: true }))) return false;
    const ok = await act(() => call('/api/admin/certificates', { method: 'PATCH', body: { certificateId: c.id, action } }), SAID[action]);
    if (ok) done();
    return ok;
  };
}

const Detail: FC<{ c: Certificate; onDone: () => void }> = ({ c, onDone }) => {
  const { close } = useSheet();
  const change = useCertificate(onDone);
  const copy = useCopy();
  const next = NEXT[c.status];
  const steps: Array<[string, unknown]> = [
    ['Dibuat', c.issuedAt],
    ['Disetujui', c.approvedAt],
    ['Dikirim', c.sentAt],
    ['Dicabut', c.revokedAt],
  ];
  return (
    <SheetFrame
      title={c.userName}
      footer={
        <div className="br2">
          {next && (
            <button type="button" className="btn" onClick={() => void change(c, next[0]).then((ok) => ok && close())}>
              {next[1]}
            </button>
          )}
          <Link className="btn l" href={`/exam/certificates/${c.id}`} target="_blank">
            Lihat sertifikat
          </Link>
          {c.status !== 'revoked' && (
            <TextButton danger onClick={() => void change(c, 'revoke').then((ok) => ok && close())}>
              Cabut
            </TextButton>
          )}
        </div>
      }
    >
      <dl className="a-facts">
        <dt>Nomor</dt>
        <dd>
          {c.certificateNo}{' '}
          <button type="button" className="lk" onClick={() => copy(c.certificateNo, 'Nomor disalin')}>
            Salin
          </button>
        </dd>
        <dt>Email</dt>
        <dd>{c.userEmail}</dd>
        <dt>Ujian</dt>
        <dd>{c.examTitle}</dd>
        <dt>Nilai</dt>
        <dd>
          {decimal(c.score)}, {c.predikat}
        </dd>
        <dt>Status</dt>
        <dd>
          <State tone={STATUS[c.status]?.[1]}>{STATUS[c.status]?.[0] ?? c.status}</State>
        </dd>
        {steps
          .filter(([, at]) => at)
          .map(([name, at]) => (
            <div key={name} className="contents">
              <dt>{name}</dt>
              <dd>{day(at)}</dd>
            </div>
          ))}
      </dl>
      <p className="p a-gaptop">Mengirim berarti memberi tahu peserta lewat aplikasi. Peserta mengunduh sertifikatnya sendiri.</p>
    </SheetFrame>
  );
};

export const Certificates: FC = () => {
  const { data, error, mutate } = useAuthSWR<{ certificates: Certificate[] }>('/api/admin/certificates?limit=5000');
  const { call, act } = useAdmin();
  const { open, toast } = useSheet();
  const ask = useAsk();
  const [look, setLook] = useState<Status | 'all' | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const refresh = () => void mutate();
  const change = useCertificate(refresh);
  const all = data?.certificates ?? [];
  const n = (s: Status) => all.filter((c) => c.status === s).length;
  const view = look ?? (n('pending_approval') ? 'pending_approval' : 'all');
  const rows = all.filter((c) => (view === 'all' || c.status === view) && has(query, c.userName, c.userEmail, c.examTitle, c.certificateNo));
  const make = async () => {
    let missing = 0;
    const known = await act(async () => {
      missing = (await call<{ missing: number }>('/api/admin/certificates', { method: 'POST', body: { count: true } })).missing;
    });
    if (!known) return;
    if (!missing) return toast('Semua peserta yang selesai sudah punya sertifikat');
    const sure = await ask({
      title: `Buat ${count(missing)} sertifikat sekarang?`,
      body: `${count(missing)} peserta sudah selesai tetapi belum punya sertifikat. Sertifikatnya dibuat untuk mereka semua, lalu menunggu persetujuanmu. Belum ada yang dikirim ke peserta.`,
      yes: `Ya, buat ${count(missing)} sertifikat`,
    });
    if (!sure) return;
    await act(async () => {
      const { generated } = await call<{ generated: number }>('/api/admin/certificates', { method: 'POST', body: {} });
      toast(`${count(generated)} sertifikat dibuat`);
      setLook('pending_approval');
      refresh();
    });
  };
  const many = view === 'pending_approval' ? 'approve' : view === 'approved' ? 'send' : null;
  const chosen = rows.filter((c) => picked.has(c.id));
  const runMany = async () => {
    if (!many || !(await ask({ title: many === 'approve' ? `Setujui ${count(chosen.length)} sertifikat?` : `Kirim ${count(chosen.length)} sertifikat?`, body: 'Setiap peserta mendapat pemberitahuan.', yes: many === 'approve' ? 'Setujui' : 'Kirim' })))
      return;
    let done = 0;
    await act(async () => {
      for (const c of chosen) {
        await call('/api/admin/certificates', { method: 'PATCH', body: { certificateId: c.id, action: many } });
        done++;
      }
    });
    if (done) toast(`${count(done)} sertifikat ${many === 'approve' ? 'disetujui' : 'dikirim'}`);
    setPicked(new Set());
    refresh();
  };
  return (
    <Page
      title="Sertifikat"
      about="Dibuat otomatis setelah peserta selesai, lalu menunggu persetujuanmu sebelum dikirim."
      actions={
        <button type="button" className="btn l" onClick={() => void make()}>
          Buat yang belum ada
        </button>
      }
    >
      {!data ? (
        error ? (
          <Trouble onRetry={refresh} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <Tiles
            label="Status sertifikat"
            value={view}
            onChange={(v) => (setLook(v), setPicked(new Set()))}
            options={[
              { key: 'pending_approval', name: 'Menunggu', n: n('pending_approval'), icon: 'clock', note: 'Periksa lalu setujui', tone: 'pay' },
              { key: 'approved', name: 'Disetujui', n: n('approved'), icon: 'check', note: 'Siap dikirim', tone: 'people' },
              { key: 'sent', name: 'Dikirim', n: n('sent'), icon: 'send', note: 'Sudah di peserta', tone: 'award' },
              { key: 'revoked', name: 'Dicabut', n: n('revoked'), icon: 'ban', note: 'Tidak berlaku', tone: 'else' },
              { key: 'all', name: 'Semua', n: all.length, icon: 'award', note: 'Setiap sertifikat', tone: 'all' },
            ]}
          />
          <Bar>
            <SearchBox value={query} onChange={setQuery} label="Cari nama, ujian, atau nomor" />
          </Bar>
          {chosen.length > 0 && many && (
            <div className="a-picked" role="region" aria-label="Sertifikat yang dipilih">
              <b>{count(chosen.length)} dipilih</b>
              <TextButton onClick={() => void runMany()}>{many === 'approve' ? 'Setujui' : 'Kirim ke peserta'}</TextButton>
              <TextButton onClick={() => setPicked(new Set())}>Batal pilih</TextButton>
            </div>
          )}
          <Table
            key={view}
            label="Sertifikat"
            rows={rows}
            id={(c) => c.id}
            first={{ key: 'tgl', down: true }}
            {...(many ? { picked, onPick: setPicked } : {})}
            onOpen={(c) => open(<Detail c={c} onDone={refresh} />, 'sdg')}
            empty={<Nothing title={query || view !== 'all' ? 'Tidak ada sertifikat yang cocok' : 'Belum ada sertifikat'} />}
            columns={[
              { key: 'nama', label: 'Peserta', wide: true, sort: (c) => c.userName, cell: (c) => <Two sub={c.examTitle}>{c.userName}</Two> },
              { key: 'nilai', label: 'Nilai', align: 'right', sort: (c) => c.score, cell: (c) => decimal(c.score) },
              { key: 'predikat', label: 'Predikat', sort: (c) => c.predikat, cell: (c) => <span className={`x-grade g-${c.predikat.toLowerCase()}`}>{c.predikat}</span> },
              { key: 'nomor', label: 'Nomor', extra: true, sort: (c) => c.certificateNo, cell: (c) => <span className="nw">{c.certificateNo}</span> },
              { key: 'status', label: 'Status', sort: (c) => c.status, cell: (c) => <State tone={STATUS[c.status]?.[1]}>{STATUS[c.status]?.[0] ?? c.status}</State> },
              { key: 'tgl', label: 'Dibuat', align: 'right', extra: true, sort: (c) => millis(c.issuedAt), cell: (c) => day(c.issuedAt) },
            ]}
            actions={(c) => (NEXT[c.status] ? <TextButton onClick={() => void change(c, NEXT[c.status]![0])}>{NEXT[c.status]![1].split(' ')[0]}</TextButton> : null)}
          />
        </>
      )}
    </Page>
  );
};
