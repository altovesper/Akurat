'use client';

import { useSearchParams } from 'next/navigation';
import { FC, useEffect, useRef, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useAsk } from '../Confirm';
import { ago, count, dayClock, rupiah } from '../format';
import { PaidSwitch } from '../PaidSwitch';
import { Bar, Choice, has, Loading, Nothing, Page, Part, State, Table, TextButton, Trouble, Two } from '../ui';
import { useAdmin } from '../useAdmin';

interface Order {
  id: string;
  orderCode: string;
  userName: string;
  userEmail: string;
  mailed: { created?: number; reported?: number } | null;
  quantity: number;
  baseAmount: number;
  uniqueCode: number;
  totalAmount: number;
  status: 'pending' | 'paid' | 'rejected' | 'cancelled' | 'expired';
  createdAtMs: number | null;
  expiresAtMs: number | null;
  reportedAtMs: number | null;
  hasProof?: boolean;
  reviewedAtMs: number | null;
  reviewedByName: string;
  reviewNote: string;
}
interface Overview {
  orders: Order[];
  summary: { awaitingReview: number; unpaid: number; paidAmount30d: number; paidTokens30d: number };
  payee: { name: string; nmid: string; email: string };
  alertEmail?: { configured: boolean; to: string[]; from: string };
}
type Look = 'review' | 'unpaid' | 'done' | 'all';
const isLook = (o: Order, k: Look) =>
  k === 'review' ? !!o.reportedAtMs && (o.status === 'pending' || o.status === 'expired') : k === 'unpaid' ? o.status === 'pending' && !o.reportedAtMs : k === 'done' ? ['paid', 'rejected', 'cancelled'].includes(o.status) : true;
const stateOf = (o: Order): [string, 'ok' | 'wait' | 'bad' | 'off'] =>
  o.status === 'paid'
    ? ['Lunas', 'ok']
    : o.status === 'rejected'
      ? ['Ditolak', 'bad']
      : o.status === 'cancelled'
        ? ['Dibatalkan', 'off']
        : o.reportedAtMs
          ? ['Perlu dicek', 'wait']
          : o.status === 'expired'
            ? ['Kedaluwarsa', 'off']
            : ['Belum dibayar', 'off'];

/** The last three digits belong to this order only, so they are what to look for in the bank statement. */
const Amount: FC<{ o: Order }> = ({ o }) => {
  const text = rupiah(o.totalAmount);
  return (
    <span className="a-amount">
      {text.slice(0, -3)}
      <b>{text.slice(-3)}</b>
    </span>
  );
};

const Proof: FC<{ order: Order }> = ({ order }) => {
  const { send } = useAdmin();
  const [file, setFile] = useState<{ url: string; image: boolean } | 'failed' | null>(null);
  useEffect(() => {
    let url = '';
    let gone = false;
    send(`/api/exam/tokens/orders/${order.id}/proof`)
      .then((r) => r.blob())
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setFile({ url, image: blob.type.startsWith('image/') });
      })
      .catch(() => !gone && setFile('failed'));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [order.id, send]);
  if (file === 'failed') return <p>Bukti belum bisa dimuat. Tutup lalu buka lagi pesanan ini.</p>;
  if (!file) return <Loading rows={2} />;
  return (
    <a className="a-proof" href={file.url} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private file served as a blob */}
      {file.image && <img src={file.url} alt={`Bukti bayar ${order.orderCode}`} />}
      <span className="lk">Buka ukuran penuh</span>
    </a>
  );
};

const OrderSheet: FC<{ order: Order; onDone: () => void }> = ({ order: o, onDone }) => {
  const { call, act } = useAdmin();
  const { close } = useSheet();
  const ask = useAsk();
  const copy = useCopy();
  const open = o.status === 'pending' || o.status === 'expired';
  const [label, tone] = stateOf(o);
  const decide = async (action: 'confirm' | 'reject', note: string, said: string) => {
    if (await act(() => call(`/api/admin/payments/${o.id}`, { method: 'POST', body: { action, note } }), said)) (close(), onDone());
  };
  const confirm = async () => {
    if (await ask({ title: `${rupiah(o.totalAmount)} sudah masuk?`, body: `${count(o.quantity)} token langsung ditambahkan ke ${o.userName || 'peserta'}. Ini tidak bisa dibatalkan dari sini.`, yes: 'Ya, tambahkan token' }))
      await decide('confirm', '', `${count(o.quantity)} token ditambahkan ke ${o.userName || 'peserta'}`);
  };
  const reject = async () => {
    const note = await ask({
      title: 'Tolak pesanan ini?',
      body: 'Peserta mendapat pemberitahuan beserta alasannya. Tidak ada token yang ditambahkan.',
      yes: 'Tolak pesanan',
      danger: true,
      reason: { label: 'Alasan, dibaca peserta', least: 5, placeholder: 'Misalnya: dana belum masuk sampai hari ini' },
    });
    if (note) await decide('reject', note, `Pesanan ${o.orderCode} ditolak`);
  };
  return (
    <SheetFrame
      title={`Pesanan ${o.orderCode}`}
      footer={
        open ? (
          <div className="br2">
            <button type="button" className="btn" onClick={() => void confirm()}>
              Uangnya sudah masuk
            </button>
            <TextButton danger onClick={() => void reject()}>
              Tolak
            </TextButton>
          </div>
        ) : undefined
      }
    >
      <p className="a-total">
        <Amount o={o} />
        <button type="button" className="lk" onClick={() => copy(String(o.totalAmount), 'Nominal disalin')}>
          Salin nominal
        </button>
      </p>
      <p className="p">Cari nominal persis ini di mutasi. Tiga angka terakhir, {String(o.totalAmount).slice(-3)}, hanya milik pesanan ini.</p>
      <dl className="a-facts a-gaptop">
        <dt>Peserta</dt>
        <dd>
          {o.userName || 'Akun terhapus'}, {o.userEmail}
        </dd>
        <dt>Isi</dt>
        <dd>{count(o.quantity)} token</dd>
        <dt>Dibuat</dt>
        <dd>{dayClock(o.createdAtMs)}</dd>
        <dt>Dilaporkan</dt>
        <dd>{o.reportedAtMs ? dayClock(o.reportedAtMs) : 'Belum'}</dd>
        {open && (
          <>
            <dt>Email ke admin</dt>
            <dd>{o.mailed?.reported || o.mailed?.created ? `Terkirim ${dayClock((o.mailed.reported ?? o.mailed.created) as number)}` : 'Belum terkirim'}</dd>
          </>
        )}
        <dt>Status</dt>
        <dd>
          <State tone={tone}>{label}</State>
          {o.status === 'expired' && o.reportedAtMs && ', sudah lewat batas waktu'}
        </dd>
        {o.reviewedAtMs && ['paid', 'rejected'].includes(o.status) && (
          <>
            <dt>Diperiksa</dt>
            <dd>
              {o.reviewedByName || 'Admin'}, {dayClock(o.reviewedAtMs)}
            </dd>
          </>
        )}
        {o.reviewNote && (
          <>
            <dt>Catatan</dt>
            <dd>{o.reviewNote}</dd>
          </>
        )}
      </dl>
      <h3 className="a-sub">Bukti bayar</h3>
      {o.hasProof ? <Proof order={o} /> : <p className="p">{o.reportedAtMs ? 'Tidak diunggah di aplikasi. Peserta mungkin mengirimnya lewat email.' : 'Belum ada.'}</p>}
    </SheetFrame>
  );
};

export const Payments: FC = () => {
  const { data, error, mutate } = useAuthSWR<Overview>('/api/admin/payments');
  const { call, act } = useAdmin();
  const { open } = useSheet();
  const [look, setLook] = useState<Look>('review');
  const [query, setQuery] = useState('');
  const refresh = () => void mutate();
  // The button in the email leads straight to its order.
  const asked = useSearchParams().get('order');
  const shown = useRef(false);
  useEffect(() => {
    const o = data?.orders.find((x) => x.id === asked);
    if (!o || shown.current) return;
    shown.current = true;
    open(<OrderSheet order={o} onDone={() => void mutate()} />, 'sdg');
  }, [data, asked, open, mutate]);
  if (!data) return <Page title="Pembayaran">{error ? <Trouble onRetry={refresh} /> : <Loading />}</Page>;
  const { summary: s, payee, alertEmail } = data;
  const rows = data.orders.filter((o) => isLook(o, look) && has(query, o.orderCode, o.userName, o.userEmail, String(o.totalAmount), rupiah(o.totalAmount)));
  const n = (k: Look) => data.orders.filter((o) => isLook(o, k)).length;
  return (
    <Page
      title="Pembayaran"
      about="Peserta membayar token lewat QRIS lalu melaporkannya. Cocokkan nominalnya dengan mutasi, lalu tambahkan tokennya di sini."
      facts={[
        { label: 'Perlu dicek', value: count(s.awaitingReview), tone: s.awaitingReview ? 'warn' : undefined, note: 'peserta sudah melapor' },
        { label: 'Belum dibayar', value: count(s.unpaid) },
        { label: 'Diterima, 30 hari', value: rupiah(s.paidAmount30d), note: `${count(s.paidTokens30d)} token terjual` },
      ]}
    >
      <Part title="Pesanan token">
        <Bar>
          <SearchBox value={query} onChange={setQuery} label="Cari kode, nama, atau nominal" />
          <Choice
            label="Status"
            value={look}
            onChange={(v) => setLook(v)}
            options={[
              ['review', 'Perlu dicek', n('review')],
              ['unpaid', 'Belum dibayar', n('unpaid')],
              ['done', 'Selesai', n('done')],
              ['all', 'Semua', data.orders.length],
            ]}
          />
        </Bar>
        <Table
          key={look}
          label="Pesanan token"
          rows={rows}
          id={(o) => o.id}
          onOpen={(o) => open(<OrderSheet order={o} onDone={refresh} />, 'sdg')}
          empty={
            <Nothing title={query ? 'Tidak ada pesanan yang cocok' : look === 'review' ? 'Tidak ada yang perlu dicek' : 'Belum ada pesanan di sini'}>
              {look === 'review' && !query && 'Pesanan muncul di sini setelah peserta melaporkan pembayarannya.'}
            </Nothing>
          }
          columns={[
            { key: 'nominal', label: 'Nominal di mutasi', sort: (o) => o.totalAmount, cell: (o) => <Amount o={o} /> },
            { key: 'siapa', label: 'Peserta', wide: true, sort: (o) => o.userName, cell: (o) => <Two sub={o.orderCode}>{o.userName || 'Akun terhapus'}</Two> },
            { key: 'token', label: 'Token', align: 'right', extra: true, sort: (o) => o.quantity, cell: (o) => count(o.quantity) },
            { key: 'bukti', label: 'Bukti', extra: true, cell: (o) => (o.hasProof ? 'Ada' : 'Tidak ada') },
            { key: 'status', label: 'Status', cell: (o) => <State tone={stateOf(o)[1]}>{stateOf(o)[0]}</State> },
            { key: 'waktu', label: look === 'review' ? 'Dilaporkan' : 'Dibuat', align: 'right', sort: (o) => (look === 'review' ? o.reportedAtMs : o.createdAtMs), cell: (o) => ago(look === 'review' ? o.reportedAtMs : o.createdAtMs) },
          ]}
        />
      </Part>
      <Part title="Penerimaan">
        <PaidSwitch kind="qris" />
        <dl className="a-facts a-gaptop">
          <dt>Penerima</dt>
          <dd>{payee.name}</dd>
          <dt>Bukti lewat email</dt>
          <dd>{payee.email}</dd>
          {alertEmail && (
            <>
              <dt>Pemberitahuan</dt>
              <dd>
                {alertEmail.configured ? (
                  <>
                    Pesanan baru dan laporan bayar langsung dikirim ke {alertEmail.to.join(' dan ')}.{' '}
                    <button type="button" className="lk" onClick={() => void act(() => call('/api/admin/payments/test-email', { method: 'POST' }), 'Email uji terkirim. Cek kotak masuk dan folder spam.')}>
                      Kirim email uji
                    </button>
                  </>
                ) : (
                  `Belum aktif. Setelah sandi aplikasi Gmail dipasang di server, pesanan baru langsung dikirim ke ${alertEmail.to.join(' dan ')}.`
                )}
              </dd>
            </>
          )}
        </dl>
      </Part>
    </Page>
  );
};
