'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FC, useEffect, useRef, useState } from 'react';
import { DataTrouble } from '@/components/ui/DataTrouble';
import { PageLoader } from '@/components/ui/PageLoader';
import { count, day, rupiah } from '@/features/admin/format';
import { Board, text } from '@/features/classroom/board/Board';
import { tint } from '@/features/classroom/board/palette';
import { Page } from '@/features/classroom/shell/Page';
import { Filter, NumberTile, Row, Section, useNow, usePages } from '@/features/classroom/ui/kit';
import { VALIDATION_SLA } from '@/lib/payment-config';
import { MAX_TOKENS, tokenSaving, tokenTotal } from '@/lib/token-tariff';
import { isOpen, useCall, useParticipant, useWallet, type Order } from '../data';

/** What an order is waiting for, in plain words. */
export function orderState(o: Order): string {
  if (o.status === 'paid') return 'Lunas';
  if (o.status === 'rejected') return 'Ditolak';
  if (o.status === 'cancelled') return 'Dibatalkan';
  if (o.hasProof || o.reportedAtMs) return 'Sedang dicek';
  return o.status === 'expired' ? 'Lewat batas' : 'Belum dibayar';
}
function timeLeft(until: number | null): string {
  const minutes = Math.round(((until ?? 0) - Date.now()) / 60_000);
  if (minutes <= 0) return 'batas waktunya lewat';
  return minutes < 60 ? `sisa ${minutes} menit` : `sisa ${Math.floor(minutes / 60)} jam ${minutes % 60} menit`;
}

export const ExamTokens: FC = () => {
  const router = useRouter();
  const { refresh } = useParticipant();
  const { call, act } = useCall();
  const { data, error, mutate } = useWallet();
  const [chosen, setChosen] = useState('');
  const [other, setOther] = useState(25);
  const [tab, setTab] = useState<'orders' | 'ledger'>('orders');
  const [buying, setBuying] = useState(false);
  useNow();
  const [orders, orderPager] = usePages(data?.orders ?? []);
  const [moves, movePager] = usePages(data?.ledger ?? []);
  const packs = data?.packages;
  useEffect(() => {
    // The price calculator on the front page passes its number along.
    const asked = Number(new URLSearchParams(window.location.search).get('jumlah'));
    if (!packs || !Number.isInteger(asked) || asked < 1 || asked > MAX_TOKENS) return;
    const same = packs.find((p) => p.quantity === asked);
    setChosen((now) => now || (same ? same.id : 'custom'));
    if (!same) setOther(asked);
  }, [packs]);
  const balance = data?.tokenBalance;
  const before = useRef(balance);
  useEffect(() => {
    if (before.current !== undefined && balance !== before.current) void refresh();
    before.current = balance;
  }, [balance, refresh]);
  if (!data) return error ? <DataTrouble retry={() => mutate()} /> : <PageLoader />;
  const { packages, joinCost, paywallEnabled, qrisEnabled } = data;
  const open = data.orders.filter(isOpen);
  const full = data.orders.filter((o) => o.status === 'pending').length >= data.maxOpenOrders;
  const custom = chosen === 'custom';
  const pack = custom ? { id: 'custom', quantity: other, price: tokenTotal(other) } : (packages.find((p) => p.id === chosen) ?? packages[1] ?? packages[0]);
  const take = (n: number) => {
    setChosen('custom');
    setOther(Math.min(MAX_TOKENS, Math.max(0, n)));
  };
  const dearest = Math.max(...packages.map((p) => p.price / p.quantity));
  const enough = Math.floor(data.tokenBalance / Math.max(1, joinCost));
  const buy = async () => {
    setBuying(true);
    const ok = await act(async () => {
      const { order } = await call<{ order: { id: string } }>('/api/exam/tokens', { method: 'POST', body: custom ? { quantity: other } : { packageId: pack.id } });
      router.push(`/exam/tokens/checkout/${order.id}`);
    });
    if (!ok) setBuying(false);
  };
  return (
    <Page title="Token ujian" scene="examToken">
      <div className="ud e-wallet">
        <section>
          <div className="e-coin">
            <span style={tint('kuning')}>
              <Board spec={text(count(data.tokenBalance))} color="kuning" cell={[9, 6]} carry />
            </span>
            <div>
              <h1>{data.tokenBalance ? `Kamu punya ${count(data.tokenBalance)} token.` : 'Tokenmu kosong.'}</h1>
              <p className="p">
                {!paywallEnabled
                  ? 'Ujian sedang gratis, jadi tokenmu belum terpakai.'
                  : enough
                    ? `Cukup untuk ${count(enough)} kali ujian. ${joinCost === 1 ? 'Satu token' : `${joinCost} token`} terpakai setiap kali kamu masuk ujian.`
                    : `Satu ujian memakai ${joinCost} token. Pilih jumlahnya di bawah untuk ikut.`}
              </p>
            </div>
          </div>
          {!qrisEnabled || !pack ? (
            <p className="vrf">
              <span>
                <b>Pembelian token sedang ditutup.</b> Untuk menambah token, tulis ke {data.payee.adminEmail}.
              </span>
            </p>
          ) : (
            <>
              <fieldset className="e-packs">
                <legend>Beli token</legend>
                {packages.map((p) => {
                  const each = p.price / p.quantity;
                  const saved = Math.round((1 - each / dearest) * 100);
                  return (
                    <label key={p.id}>
                      <input type="radio" name="paket" checked={p.id === pack.id} onChange={() => setChosen(p.id)} />
                      <b>{p.quantity} token</b>
                      <span>
                        {rupiah(each)} per token{saved > 0 ? `, hemat ${saved}%` : ''}
                      </span>
                      <em>{rupiah(p.price)}</em>
                    </label>
                  );
                })}
                <div className="e-any">
                  <label>
                    <input type="radio" name="paket" checked={custom} onChange={() => setChosen('custom')} />
                    <b>Jumlah lain</b>
                  </label>
                  <div className="e-step">
                    <button type="button" aria-label="Kurangi satu token" disabled={other <= 1} onClick={() => take(other - 1)}>
                      −
                    </button>
                    <input inputMode="numeric" aria-label={`Jumlah token, 1 sampai ${MAX_TOKENS}`} value={other || ''} onFocus={() => setChosen('custom')} onChange={(e) => take(Number(e.target.value.replace(/\D/g, '')))} onBlur={() => setOther((n) => Math.max(1, n))} />
                    <button type="button" aria-label="Tambah satu token" disabled={other >= MAX_TOKENS} onClick={() => take(other + 1)}>
                      +
                    </button>
                  </div>
                  <span aria-live="polite">
                    {rupiah(Math.round(tokenTotal(other || 1) / (other || 1)))} per token{tokenSaving(other) > 0 ? `, hemat ${tokenSaving(other)}%` : ''}
                  </span>
                  <em>{rupiah(tokenTotal(other || 1))}</em>
                </div>
              </fieldset>
              {full && (
                <p className="slh" role="status">
                  Kamu sudah punya {data.maxOpenOrders} pesanan yang belum dibayar. Bayar atau batalkan salah satunya dulu.
                </p>
              )}
              <div className="br2">
                <button type="button" className="btn bsr" disabled={full || buying || !pack.quantity} onClick={() => void buy()}>
                  {buying ? 'Menyiapkan pesanan' : pack.quantity ? `Beli ${pack.quantity} token, ${rupiah(pack.price)}` : 'Isi jumlah tokennya'}
                </button>
              </div>
              <p className="p e-fine">
                Dengan membeli, kamu menyetujui <Link href="/terms#pembelian-token">ketentuan pembelian dan pengembalian</Link>.
              </p>
            </>
          )}
        </section>
        <aside>
          {open.length > 0 && (
            <>
              <h2>Lanjutkan pembayaran</h2>
              {open.map((o) => {
                const checking = o.hasProof || !!o.reportedAtMs;
                return (
                  <Row
                    key={o.id}
                    tile={
                      <NumberTile color="kuning" look={checking ? 'md1' : ''}>
                        {o.quantity}
                      </NumberTile>
                    }
                    title={rupiah(o.totalAmount)}
                    sub={checking ? 'Buktinya sudah terkirim' : `Belum dibayar, ${timeLeft(o.expiresAtMs)}`}
                    end={checking ? 'Sedang dicek' : 'Bayar'}
                    strong={!checking}
                    href={`/exam/tokens/checkout/${o.id}`}
                  />
                );
              })}
            </>
          )}
          <h2 className={open.length ? 'jrk' : ''}>Cara belinya</h2>
          <ol className="e-steps">
            <li>
              <b>Pilih jumlahnya</b>
              Tiga angka terakhir totalnya kami buat berbeda di setiap pesanan, supaya pembayaranmu mudah dikenali.
            </li>
            <li>
              <b>Bayar dengan QRIS</b>
              Dari dompet digital atau mobile banking apa saja, lalu kirim tangkapan layar buktinya.
            </li>
            <li>
              <b>Token masuk</b>
              Setelah dicek admin, {VALIDATION_SLA.summary.toLowerCase()}. {VALIDATION_SLA.hours}.
            </li>
          </ol>
        </aside>
      </div>
      <Section
        title="Riwayat"
        end={
          <Filter
            label="Jenis riwayat"
            value={tab}
            onChange={(v) => setTab(v as typeof tab)}
            options={[
              ['orders', 'Pembelian'],
              ['ledger', 'Pemakaian token'],
            ]}
          />
        }
      >
        {tab === 'orders' ? (
          orders.length ? (
            <>
              <div className="e-scroll">
                <table className="e-tbl">
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th className="hp0">Pesanan</th>
                      <th className="hp0">Isi</th>
                      <th className="r">Total</th>
                      <th>Status</th>
                      <th>
                        <span className="sr">Tindakan</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id}>
                        <td>{day(o.createdAtMs)}</td>
                        <td className="hp0">{o.orderCode}</td>
                        <td className="hp0">{o.quantity} token</td>
                        <td className="r">{rupiah(o.totalAmount)}</td>
                        <td>
                          {orderState(o)}
                          {o.status === 'rejected' && o.reviewNote && <small>{o.reviewNote}</small>}
                        </td>
                        <td className="r">
                          {o.status === 'paid' ? (
                            <Link className="lk" href={`/exam/tokens/invoice/${o.id}`}>
                              Lihat bukti
                            </Link>
                          ) : (
                            <Link className="lk" href={`/exam/tokens/checkout/${o.id}`}>
                              {isOpen(o) && !o.hasProof && !o.reportedAtMs ? 'Bayar' : 'Lihat pesanan'}
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {orderPager}
            </>
          ) : (
            <p className="p">Belum ada pembelian. Pesananmu akan tercatat di sini.</p>
          )
        ) : moves.length ? (
          <>
            <div className="e-scroll">
              <table className="e-tbl">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Untuk apa</th>
                    <th className="r">Token</th>
                    <th className="r">Sisa</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((m) => (
                    <tr key={m.id}>
                      <td>{day(m.createdAtMs)}</td>
                      <td>{m.reason}</td>
                      <td className="r">
                        <b>{m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}</b>
                      </td>
                      <td className="r">{m.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {movePager}
          </>
        ) : (
          <p className="p">Belum ada token yang masuk atau terpakai.</p>
        )}
      </Section>
    </Page>
  );
};
