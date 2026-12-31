'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChangeEvent, FC, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { dayClock, rupiah } from '@/features/admin/format';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { countdown } from '@/features/classroom/time';
import { Page } from '@/features/classroom/shell/Page';
import { Icon } from '@/features/classroom/ui/icons';
import { Back, Empty, Facts, useCopy } from '@/features/classroom/ui/kit';
import { Ask, SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { useLivePoll } from '@/hooks/useLivePoll';
import { PROOF_MAX_BYTES, VALIDATION_SLA } from '@/lib/payment-config';
import { QrisCard, useQrisCard } from '../QrisCard';
import { Refusal, useCall, useParticipant, type Order } from '../data';

interface FullOrder extends Order {
  baseAmount: number;
  uniqueCode: number;
  reviewedAtMs: number | null;
  proofUploadedAtMs: number | null;
  contactUrl: string;
}
interface Payee {
  name: string;
  merchantName: string;
  nmid: string;
  qrisImage: string;
  qris: string | null;
  adminEmail: string;
}
const STEPS = ['Bayar', 'Kirim bukti', 'Dicek admin', 'Token masuk'];

/** The digits that tell this payment apart are marked, because they must match exactly. */
const Amount: FC<{ total: number; unique: number }> = ({ total, unique }) => {
  const said = rupiah(total);
  const tail = String(unique).padStart(3, '0').slice(-3);
  const cut = said.endsWith(tail) ? said.length - tail.length : said.length;
  return (
    <strong className="e-sum">
      {said.slice(0, cut)}
      <mark>{said.slice(cut)}</mark>
    </strong>
  );
};
const QrisSheet: FC<{ name: string; src: string }> = ({ name, src }) => (
  <SheetFrame title={name}>
    <QrisCard className="e-qris" src={src} ready name={name} />
  </SheetFrame>
);

export const ExamCheckout: FC<{ id: string }> = ({ id }) => {
  const router = useRouter();
  const { user, refresh } = useParticipant();
  const { call, act } = useCall();
  const { open: show, toast } = useSheet();
  const copy = useCopy();
  const [order, setOrder] = useState<FullOrder | null>(null);
  const [payee, setPayee] = useState<Payee | null>(null);
  const [problem, setProblem] = useState('');
  const [proving, setProving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [wrong, setWrong] = useState('');
  const [sending, setSending] = useState(false);
  const [left, setLeft] = useState(0);
  const was = useRef('');
  const card = useQrisCard(payee);
  const load = useCallback(async () => {
    try {
      const d = await call<{ order: FullOrder; payee: Payee }>(`/api/exam/tokens/orders/${id}`);
      if (was.current && was.current !== 'paid' && d.order.status === 'paid') void refresh();
      was.current = d.order.status;
      setOrder(d.order);
      setPayee(d.payee);
      setProblem('');
    } catch (error) {
      setProblem(error instanceof Refusal && error.status === 404 ? 'none' : 'lost');
    }
  }, [call, id, refresh]);
  const uid = user?.uid;
  useEffect(() => {
    if (uid) void load();
  }, [uid, load]);
  useLivePoll(load, 8000, order?.status === 'pending' || order?.status === 'expired');
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const until = order?.status === 'pending' ? order.expiresAtMs : null;
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, (until - Date.now()) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);

  if (!order || !payee) {
    if (problem === 'lost') return <DataTrouble retry={load} />;
    if (problem)
      return (
        <Page title="Pesanan" scene="examToken">
          <Empty
            board={text('?')}
            color="kuning"
            title="Pesanan ini tidak ditemukan"
            action={
              <Link className="btn" href="/exam/tokens">
                Kembali ke token
              </Link>
            }
          >
            Mungkin tautannya keliru, atau pesanannya milik akun lain.
          </Empty>
        </Page>
      );
    return <PageLoader />;
  }

  const paid = order.status === 'paid';
  const ended = order.status === 'rejected' || order.status === 'cancelled';
  const checking = !paid && !ended && (!!order.reportedAtMs || order.hasProof);
  const at = paid ? 4 : checking && !proving ? 2 : proving || order.status === 'expired' ? 1 : 0;

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return setWrong('Pilih gambar JPG, PNG, atau WebP.');
    if (f.size > PROOF_MAX_BYTES) return setWrong('Gambarnya lebih besar dari 5 MB. Pilih yang lebih kecil.');
    setWrong('');
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const send = async () => {
    if (!file) return;
    setSending(true);
    await act(async () => {
      const form = new FormData();
      form.append('proof', file);
      const d = await call<{ order: FullOrder }>(`/api/exam/tokens/orders/${id}/proof`, { method: 'POST', form });
      setOrder(d.order);
      setFile(null);
      setPreview('');
      setProving(false);
      window.scrollTo(0, 0);
    }, 'Buktinya terkirim.');
    setSending(false);
  };
  const byEmail = () => {
    if (order.reportedAtMs) return;
    // The mail program opens either way; the admin can match it by the order code.
    call(`/api/exam/tokens/orders/${id}`, { method: 'POST', body: { action: 'report' } })
      .then(load)
      .catch(() => toast('Tulis kode pesananmu di emailnya, ya.'));
  };
  const cancel = () =>
    show(
      <Ask
        title={`Batalkan pesanan ${order.orderCode}?`}
        confirm="Batalkan pesanan"
        danger
        onConfirm={() =>
          act(async () => {
            await call(`/api/exam/tokens/orders/${id}`, { method: 'POST', body: { action: 'cancel' } });
            router.push('/exam/tokens');
          }, 'Pesanannya dibatalkan.')
        }
      >
        Kalau kamu sudah membayar, jangan dibatalkan. Kirim saja buktinya supaya tokennya bisa diproses.
      </Ask>,
      'kcl'
    );

  const side: ReactNode = (
    <aside>
      <h2>Pesananmu</h2>
      <Facts
        items={[
          ['Kode', order.orderCode],
          [`${order.quantity} token`, rupiah(order.baseAmount)],
          ['Kode unik', rupiah(order.uniqueCode)],
          ['Total', <b key="t">{rupiah(order.totalAmount)}</b>],
          ['Dibuat', dayClock(order.createdAtMs)],
          order.status === 'pending' && !checking && ['Bayar sebelum', dayClock(order.expiresAtMs)],
        ]}
      />
      <div className="e-help">
        <p className="p">
          Butuh bantuan? Tulis ke <a href={order.contactUrl}>{payee.adminEmail}</a>, sebutkan kode pesananmu.
        </p>
        {order.status === 'pending' && !order.reportedAtMs && !order.hasProof && (
          <button type="button" className="lk mr" onClick={cancel}>
            Batalkan pesanan
          </button>
        )}
      </div>
    </aside>
  );
  const steps = !ended && (
    <ol className="e-stages e-go" aria-label="Tahap pembayaran">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? 'x' : i === at ? 'n' : ''} aria-current={i === at ? 'step' : undefined}>
          {s}
        </li>
      ))}
    </ol>
  );

  let body: ReactNode;
  if (paid)
    body = (
      <>
        <div className="e-coin">
          <span style={tint('kuning')}>
            <Board spec={text(`+${order.quantity}`)} color="kuning" cell={[9, 6]} carry />
          </span>
          <div>
            <h1>{order.quantity} token sudah masuk.</h1>
            <p className="p">Pembayaranmu diterima {dayClock(order.reviewedAtMs)}.</p>
          </div>
        </div>
        {steps}
        <div className="br2">
          <Link className="btn" href="/exam">
            Masukkan kode ujian
          </Link>
          <Link className="btn l" href={`/exam/tokens/invoice/${order.id}`}>
            Lihat bukti pembelian
          </Link>
        </div>
      </>
    );
  else if (ended)
    body = (
      <>
        <h1>{order.status === 'rejected' ? 'Pembayaranmu ditolak.' : 'Pesanan ini dibatalkan.'}</h1>
        <p className="p">{order.status === 'rejected' ? `Admin belum bisa mencocokkan pembayaran ini. Kalau kamu yakin sudah membayar, tulis ke admin dan sebutkan kode ${order.orderCode}.` : 'Pesanan yang dibatalkan tidak bisa dibayar lagi.'}</p>
        {order.reviewNote && <p className="slh">Alasan admin: {order.reviewNote}</p>}
        <div className="br2">
          <Link className="btn" href="/exam/tokens">
            Buat pesanan baru
          </Link>
          <a className="btn l" href={order.contactUrl}>
            Tulis ke admin
          </a>
        </div>
      </>
    );
  else if (at === 2)
    body = (
      <>
        <h1>Pembayaranmu sedang dicek.</h1>
        <p className="p">Admin mencocokkannya dengan uang yang masuk. Begitu cocok, token langsung bertambah dan halaman ini berubah sendiri. Kamu boleh menutupnya.</p>
        {steps}
        <Facts
          items={[
            ['Perkiraan', VALIDATION_SLA.summary],
            ['Jam layanan', VALIDATION_SLA.hours.replace('Layanan validasi ', '')],
            ['Bukti', order.hasProof ? `Terkirim ${dayClock(order.proofUploadedAtMs)}` : 'Lewat email'],
          ]}
        />
        <div className="br2">
          <Link className="btn" href="/exam">
            Kembali ke beranda
          </Link>
          <button type="button" className="btn l" onClick={() => setProving(true)}>
            {order.hasProof ? 'Ganti bukti' : 'Unggah bukti juga'}
          </button>
        </div>
      </>
    );
  else if (at === 1)
    body = (
      <>
        <h1>Kirim bukti pembayaran.</h1>
        <p className="p">{order.status === 'expired' ? 'Batas waktunya sudah lewat. Kalau kamu telanjur membayar, kirim buktinya di sini supaya tetap diproses.' : 'Tangkapan layar yang memperlihatkan jumlah dan waktu pembayarannya.'}</p>
        {steps}
        <input className="sr" type="file" id="proof" accept="image/jpeg,image/png,image/webp" onChange={choose} />
        {preview && file ? (
          <figure className="e-proof">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Bukti yang akan dikirim" />
            <figcaption>
              <span>{file.name}</span>
              <label htmlFor="proof" className="lk">
                Ganti gambar
              </label>
            </figcaption>
          </figure>
        ) : (
          <label htmlFor="proof" className="e-drop">
            <Icon name="picture" />
            <b>Pilih gambar buktinya</b>
            <span>JPG, PNG, atau WebP, paling besar 5 MB</span>
          </label>
        )}
        {wrong && (
          <p className="slh" role="alert">
            {wrong}
          </p>
        )}
        <div className="br2">
          <button type="button" className="btn" disabled={!file || sending} onClick={() => void send()}>
            {sending ? 'Mengirim' : 'Kirim bukti'}
          </button>
          {(order.status === 'pending' || checking) && (
            <button type="button" className="btn l" onClick={() => setProving(false)}>
              {checking ? 'Batal' : 'Lihat QRIS lagi'}
            </button>
          )}
        </div>
        {!checking && (
          <p className="p e-fine">
            Tidak bisa mengunggah?{' '}
            <a href={order.contactUrl} onClick={byEmail}>
              Kirim lewat email
            </a>
            .
          </p>
        )}
      </>
    );
  else
    body = (
      <>
        <h1>Bayar dengan QRIS.</h1>
        {steps}
        <div className="e-pay">
          <button type="button" disabled={!card.ready} onClick={() => show(<QrisSheet name={payee.merchantName} src={card.src} />, 'sdg')} aria-label="Perbesar kode QRIS">
            <QrisCard src={card.src} ready={card.ready} name={payee.merchantName} amount={card.filled ? rupiah(order.totalAmount) : undefined} />
            <span>Perbesar</span>
          </button>
          <div>
            <p>{card.filled ? 'Jumlahnya sudah ada di dalam kode' : 'Bayar tepat sejumlah'}</p>
            <Amount total={order.totalAmount} unique={order.uniqueCode} />
            <p>
              <button type="button" className="lk" onClick={() => copy(String(order.totalAmount), 'Jumlahnya tersalin.')}>
                <Icon name="copy" />
                Salin jumlahnya
              </button>
            </p>
            <ol className="e-steps">
              <li>
                <b>Pindai atau unggah kodenya</b>
                Dari dompet digital atau mobile banking apa saja. Kalau membayar dari HP ini,{' '}
                <a href={card.src || undefined} download={`QRIS-${order.orderCode}.${card.filled ? 'png' : 'webp'}`}>
                  simpan kodenya
                </a>{' '}
                lalu pilih dari galeri.
              </li>
              <li>
                <b>{card.filled ? 'Pastikan jumlahnya sama' : 'Isi jumlahnya sampai angka terakhir'}</b>
                {card.filled ? `Aplikasimu langsung menampilkan ${rupiah(order.totalAmount)}. Kalau kosong atau berbeda, ketik jumlah itu.` : 'Angka yang ditandai adalah penanda pesananmu.'}
              </li>
              <li>
                <b>Cocokkan nama penerimanya</b>
                Harus {payee.merchantName}. Kalau berbeda, jangan dilanjutkan.
              </li>
            </ol>
            <div className="br2">
              <button
                type="button"
                className="btn bsr"
                onClick={() => {
                  setProving(true);
                  window.scrollTo(0, 0);
                }}
              >
                Aku sudah bayar
              </button>
              <span className="e-left" role="timer">
                Sisa waktu {countdown(left)}
              </span>
            </div>
          </div>
        </div>
      </>
    );
  return (
    <Page title="Bayar token" scene="examToken">
      <Back href="/exam/tokens">Token</Back>
      <div className="ud e-order">
        <section>{body}</section>
        {side}
      </div>
    </Page>
  );
};
