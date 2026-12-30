'use client';

import { CSSProperties, FC, PointerEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Minus, Plus } from 'lucide-react';
import { MAX_TOKENS, tokenSaving, tokenTotal } from '@/lib/token-tariff';
import { Halo } from './dots/Halo';
import { coinGrid, coinShape } from './dots/road';
import { stage } from './dots/stage';
import { Title } from './Title';

const QUICK = [1, 5, 10, 25, 100];
const rupiah = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

/** A hundred coins; the ones you take turn gold and the price per exam drops. */
export const TokenPrice: FC = () => {
  const box = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(5);
  const live = useRef(count);
  live.current = count;
  useEffect(() => (box.current ? stage.register('harga', box.current, (w, h) => coinShape(w, h, () => live.current)) : undefined), []);

  const take = (n: number) => setCount(Math.min(MAX_TOKENS, Math.max(1, n)));
  const grab = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !(e.buttons & 1)) return;
    const b = e.currentTarget.getBoundingClientRect();
    take(coinGrid(b.width, b.height).upTo(e.clientX - b.left, e.clientY - b.top));
  };
  const saving = tokenSaving(count);
  return (
    <section id="harga" className="ak-price">
      <Halo tone="sun" turn={200} style={{ width: 'max(380px, 40vw)', right: '-12vw', top: '-4vw' }} />
      <div className="ak-price-text">
        <Title lines={['Belajarnya gratis.', 'Ujiannya pakai ~token.~']} />
        <p>Materi, latihan, dan kelas tidak dipungut biaya. Token dipakai untuk ikut ujian adaptif berbayar. Satu token, satu kali ujian, dan tidak ada masa hangusnya.</p>
        <div className="ak-buy">
          <div className="ak-count">
            <button type="button" onClick={() => take(count - 1)} disabled={count <= 1}><Minus size={22} aria-hidden="true" /><span className="sr-only">Kurangi satu token</span></button>
            <label>
              <input inputMode="numeric" value={count || ''} aria-label="Jumlah token, 1 sampai 100"
                onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); setCount(Math.min(MAX_TOKENS, n)); }} onBlur={() => take(count)} />
              token
            </label>
            <button type="button" onClick={() => take(count + 1)} disabled={count >= MAX_TOKENS}><Plus size={22} aria-hidden="true" /><span className="sr-only">Tambah satu token</span></button>
          </div>
          <div className="ak-total" aria-live="polite">
            <strong>{rupiah(tokenTotal(count))}</strong>
            <span>{count > 1 ? <>{rupiah(tokenTotal(count) / count)} per ujian, <b>hemat {saving}%</b></> : 'Makin banyak, makin murah per ujiannya'}</span>
          </div>
        </div>
        <Link href={`/exam/tokens?jumlah=${Math.max(1, count)}`} className="ak-btn">Beli token</Link>
        <p className="ak-small">Bayar lewat QRIS. Token masuk setelah pembayaran diperiksa, paling lama 1x24 jam. Butuh lebih dari 100 untuk sekolah? Tulis ke <a href="mailto:hello.akurat@gmail.com">hello.akurat@gmail.com</a>.</p>
      </div>
      <div className="ak-coins-side">
        <div className="ak-coins" ref={box} aria-hidden="true" onPointerDown={grab} onPointerMove={grab} />
        <input className="ak-slide" type="range" min={1} max={MAX_TOKENS} value={Math.max(1, count)} aria-label="Geser jumlah token" aria-valuetext={`${count} token, ${rupiah(tokenTotal(count))}`}
          style={{ '--p': (Math.max(1, count) - 1) / (MAX_TOKENS - 1) } as CSSProperties} onChange={(e) => setCount(Number(e.target.value))} />
        <div className="ak-quick" role="group" aria-label="Pilihan cepat">
          {QUICK.map((n) => <button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}
        </div>
      </div>
    </section>
  );
};
