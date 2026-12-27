'use client';

import { DotMark } from '@/components/brand/DotMark';

/** Last resort when the root layout itself fails, so it carries its own styles. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="id">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'start', gap: 20, padding: 28, fontFamily: 'Nunito, system-ui, sans-serif', color: '#150c3a', background: '#fff' }}>
        <style>{'@font-face{font-family:Nunito;src:url(/fonts/nunito-latin.woff2) format("woff2");font-weight:200 1000}.dot-mark{position:relative;display:block;width:120px}.dot-mark svg+svg{position:absolute;inset:0;clip-path:inset(62% 0 0)}.dot-mark svg:first-child *{fill:#d6d0e6}b{font-weight:900;color:#fec41f;text-shadow:.008em .012em 0 #c47f00,.018em .026em 0 #c47f00,.028em .04em 0 #c47f00,.038em .054em 0 #c47f00}'}</style>
        <DotMark />
        <h1 style={{ margin: 0, fontSize: 'clamp(34px, 6vw, 64px)', lineHeight: 1.02, letterSpacing: '-.045em', fontWeight: 900 }}>AKURAT <b>gagal</b> dibuka.</h1>
        <p style={{ margin: 0, maxWidth: '32em', fontSize: 18, lineHeight: 1.5, color: '#575073' }}>Muat ulang halamannya, biasanya langsung beres. Yang sudah tersimpan tetap aman. Kalau masih begini, tulis ke hello.akurat@gmail.com.</p>
        <button type="button" onClick={() => { reset(); window.location.reload(); }} style={{ minHeight: 54, padding: '10px 26px', border: 0, borderRadius: 14, background: '#5b2be0', color: '#fff', font: '600 18px system-ui, sans-serif', cursor: 'pointer' }}>Muat ulang</button>
      </body>
    </html>
  );
}
