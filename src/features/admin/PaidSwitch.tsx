'use client';

import { FC } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from './Confirm';
import { dayClock } from './format';
import { Nothing, Switch, Table, TextButton, Two } from './ui';
import { useAdmin } from './useAdmin';

interface Change {
  id: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  from: boolean;
  to: boolean;
  reason: string;
  ip: string;
  atMs: number | null;
}
interface SwitchState {
  state: { enabled: boolean; updatedAtMs: number | null; updatedByName: string | null };
  history: Change[];
}
const KINDS = {
  token: {
    url: '/api/admin/token-paywall',
    label: 'Token berbayar',
    about: (on: boolean) => (on ? 'Setiap ujian memakai 1 token. Peserta tanpa saldo tidak bisa masuk.' : 'Ujian gratis, saldo token peserta tidak dipotong.'),
    ask: (on: boolean) => (on ? 'Mulai sekarang setiap peserta memakai 1 token untuk mengikuti ujian. Yang tidak punya saldo tidak bisa masuk.' : 'Mulai sekarang peserta mengikuti ujian tanpa token. Saldo yang ada tidak berubah.'),
    hint: 'Misalnya: mulai gelombang ujian berbayar',
  },
  qris: {
    url: '/api/admin/payment-settings',
    label: 'Pembayaran QRIS',
    about: (on: boolean) => (on ? 'Peserta bisa membeli token dan membayar lewat QRIS.' : 'Peserta tidak bisa membuat pesanan baru. Pesanan lama tetap bisa diperiksa.'),
    ask: (on: boolean) => (on ? 'Peserta bisa membuat pesanan token baru dan membayar lewat QRIS.' : 'Peserta tidak bisa membuat pesanan baru. Yang sudah dibuat tetap bisa dilaporkan dan kamu periksa.'),
    hint: 'Misalnya: penerimaan pembayaran ditutup sementara',
  },
} as const;

/** A switch that touches money: it always asks why, and keeps who changed it. */
export const PaidSwitch: FC<{ kind: keyof typeof KINDS }> = ({ kind }) => {
  const k = KINDS[kind];
  const { data, mutate } = useAuthSWR<SwitchState>(k.url, { refreshInterval: 0 });
  const { call, act } = useAdmin();
  const { open } = useSheet();
  const ask = useAsk();
  const on = data?.state.enabled ?? false;
  const flip = async () => {
    const reason = await ask({ title: `${on ? 'Matikan' : 'Nyalakan'} ${k.label.toLowerCase()}?`, body: k.ask(!on), yes: on ? 'Matikan' : 'Nyalakan', danger: on, reason: { label: 'Alasan', least: 5, placeholder: k.hint } });
    if (reason) await act(async () => mutate(await call<SwitchState>(k.url, { method: 'PUT', body: { enabled: !on, reason } }), { revalidate: false }), `${k.label} ${on ? 'dimatikan' : 'dinyalakan'}`);
  };
  const history = () =>
    open(
      <SheetFrame title={`Perubahan ${k.label.toLowerCase()}`}>
        <Table
          label="Perubahan"
          rows={data?.history ?? []}
          id={(h) => h.id}
          size={5}
          empty={<Nothing title="Belum pernah diubah" />}
          columns={[
            { key: 'apa', label: 'Menjadi', cell: (h) => <Two sub={h.reason}>{h.to ? 'Menyala' : 'Mati'}</Two>, wide: true },
            { key: 'siapa', label: 'Oleh', cell: (h) => <Two sub={h.ip || undefined}>{h.actorName || h.actorEmail || h.actorId}</Two> },
            { key: 'waktu', label: 'Waktu', align: 'right', sort: (h) => h.atMs, cell: (h) => dayClock(h.atMs) },
          ]}
        />
      </SheetFrame>,
      'lbr2'
    );
  return (
    <Switch
      label={k.label}
      on={on}
      disabled={!data}
      onChange={() => void flip()}
      about={
        <>
          {data ? k.about(on) : 'Memuat'}{' '}
          {!!data?.history.length && (
            <button type="button" className="lk" onClick={history}>
              Lihat riwayat
            </button>
          )}
        </>
      }
    />
  );
};
