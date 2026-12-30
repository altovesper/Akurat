'use client';

import { FC, useState } from 'react';
import Link from 'next/link';
import { MAX_ADJUSTMENT } from '@/lib/token-ledger';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox } from '@/features/classroom/ui/kit';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { count, dayClock } from '../format';
import { PaidSwitch } from '../PaidSwitch';
import { PersonPicker, type Participant } from '../PersonPicker';
import { Bar, Choice, Field, FormSheet, has, Loading, Nothing, Page, Part, Table, Trouble, Two } from '../ui';
import { Problem, useAdmin } from '../useAdmin';

interface Entry {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  type: string;
  createdAtMs: number | null;
}
interface Overview {
  summary: { outstanding: number; holders: number; participants: number; last30Days: { granted: number; deducted: number; net: number }; openOrders: number };
  ledger: Entry[];
}
const KIND: Record<string, string> = { purchase: 'Pembelian', exam_join: 'Ikut ujian', exam_refund: 'Dikembalikan', admin_adjustment: 'Diubah admin' };

export const AdjustSheet: FC<{ person?: Participant; onDone: () => void }> = ({ person, onDone }) => {
  const { call } = useAdmin();
  const { toast } = useSheet();
  const [who, setWho] = useState<Participant | null>(person ?? null);
  const [way, setWay] = useState<'add' | 'take'>('add');
  const [amount, setAmount] = useState('1');
  const [reason, setReason] = useState('');
  const n = Math.trunc(Number(amount));
  const now = who?.tokenBalance ?? 0;
  const next = now + (way === 'add' ? n : -n);
  const wrong = !(n >= 1 && n <= MAX_ADJUSTMENT) ? `Isi 1 sampai ${MAX_ADJUSTMENT} token.` : who && next < 0 ? `Saldonya hanya ${count(now)} token.` : '';
  return (
    <FormSheet
      title="Ubah saldo token"
      save={way === 'add' ? `Tambah ${n || 0} token` : `Kurangi ${n || 0} token`}
      disabled={!who || !!wrong || reason.trim().length < 5}
      onSave={async () => {
        if (!who) throw new Problem('Pilih pesertanya dulu.', 400);
        const { balance } = await call<{ balance: number }>(`/api/admin/exam-users/${who.id}/tokens`, { method: 'POST', body: { delta: way === 'add' ? n : -n, reason: reason.trim() } });
        toast(`Saldo ${who.displayName} sekarang ${count(balance)} token`);
        onDone();
      }}
    >
      <Field label="Peserta">{(id) => <PersonPicker id={id} value={who} onChange={setWho} />}</Field>
      <Field half label="Perubahan">
        {(id) => (
          <select id={id} value={way} onChange={(e) => setWay(e.target.value as 'add' | 'take')}>
            <option value="add">Tambah</option>
            <option value="take">Kurangi</option>
          </select>
        )}
      </Field>
      <Field half label="Jumlah token" hint={wrong ? <span className="no">{wrong}</span> : who ? `Saldo menjadi ${count(next)} token.` : undefined}>
        {(id) => <input id={id} type="number" min={1} max={MAX_ADJUSTMENT} value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <Field label="Alasan" hint="Terlihat oleh peserta dan tercatat di riwayat.">
        {(id) => <input id={id} type="text" maxLength={200} placeholder="Misalnya: bonus uji coba gelombang 2" value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
    </FormSheet>
  );
};

export const Tokens: FC = () => {
  const { data, error, mutate } = useAuthSWR<Overview>('/api/admin/tokens');
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const refresh = () => void mutate();
  const about = 'Satu token untuk satu ujian. Saldo peserta selalu dihitung dari riwayat di bawah.';
  if (!data)
    return (
      <Page title="Token" about={about}>
        {error ? <Trouble onRetry={refresh} /> : <Loading />}
      </Page>
    );
  const { summary: s, ledger } = data;
  const rows = ledger.filter((e) => (type === 'all' || e.type === type) && has(query, e.userName, e.userEmail, e.reason));
  return (
    <Page
      title="Token"
      about={about}
      actions={
        <button type="button" className="btn" onClick={() => open(<AdjustSheet onDone={refresh} />, 'sdg')}>
          Ubah saldo peserta
        </button>
      }
      facts={[
        { label: 'Dipegang peserta', value: count(s.outstanding), note: `${count(s.holders)} dari ${count(s.participants)} peserta punya token` },
        { label: 'Masuk, 30 hari', value: count(s.last30Days.granted) },
        { label: 'Terpakai, 30 hari', value: count(s.last30Days.deducted) },
      ]}
    >
      <Part title="Aturan">
        <PaidSwitch kind="token" />
        {s.openOrders > 0 && (
          <p className="a-gaptop">
            {count(s.openOrders)} pesanan token belum selesai.{' '}
            <Link className="lk" href="/admin/payments">
              Buka Pembayaran
            </Link>
          </p>
        )}
      </Part>
      <Part title="Riwayat">
        <Bar>
          <SearchBox value={query} onChange={setQuery} label="Cari peserta atau alasan" />
          <Choice label="Jenis" value={type} onChange={setType} options={[['all', 'Semua', ledger.length], ...Object.entries(KIND).map(([k, name]) => [k, name, ledger.filter((e) => e.type === k).length] as const)]} />
        </Bar>
        <Table
          key={type}
          label="Riwayat token"
          rows={rows}
          id={(e) => e.id}
          empty={<Nothing title={query || type !== 'all' ? 'Tidak ada yang cocok' : 'Belum ada pergerakan token'} />}
          columns={[
            { key: 'siapa', label: 'Peserta', wide: true, sort: (e) => e.userName, cell: (e) => <Two sub={e.userEmail}>{e.userName || 'Akun terhapus'}</Two> },
            { key: 'kenapa', label: 'Karena', cell: (e) => <Two sub={e.reason}>{KIND[e.type] ?? 'Lainnya'}</Two> },
            { key: 'ubah', label: 'Perubahan', align: 'right', sort: (e) => e.delta, cell: (e) => <b className={e.delta > 0 ? 'a-plus' : ''}>{e.delta > 0 ? `+${count(e.delta)}` : `\u2212${count(-e.delta)}`}</b> },
            { key: 'saldo', label: 'Saldo', align: 'right', extra: true, cell: (e) => count(e.balanceAfter) },
            { key: 'waktu', label: 'Waktu', align: 'right', extra: true, sort: (e) => e.createdAtMs, cell: (e) => dayClock(e.createdAtMs) },
          ]}
        />
      </Part>
    </Page>
  );
};
