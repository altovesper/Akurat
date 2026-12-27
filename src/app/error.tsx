'use client';

import { useEffect, useState } from 'react';
import { StatusScene } from '@/components/landing/StatusScene';

/** Trying again puts the mark back together first, then renders the page once more. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [whole, setWhole] = useState(false);
  useEffect(() => { console.error(error); }, [error]);
  return (
    <StatusScene whole={whole} lines={['Ini ~berantakan,~', 'bukan *salahmu.*']} text="Halamannya gagal ditampilkan. Coba lagi, biasanya langsung beres.">
      <div className="ak-row">
        <button type="button" className="ak-btn" onClick={() => { setWhole(true); setTimeout(reset, 900); }}>Coba lagi</button>
        <a href="/" className="ak-btn ak-btn-soft">Ke halaman awal</a>
      </div>
      <p className="ak-small">
        Masih begini? Tulis ke <a href="mailto:hello.akurat@gmail.com">hello.akurat@gmail.com</a>{error.digest ? ` dan sebutkan kode ${error.digest}.` : '.'}
      </p>
    </StatusScene>
  );
}
