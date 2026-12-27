'use client';

import { FC, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { Halo } from './dots/Halo';
import { certificateShape } from './dots/shapes';
import { stage } from './dots/stage';
import { PREDIKAT, rankOf } from './route-demo';
import { Title } from './Title';

export const CertificateMake: FC<{ answers: boolean[] }> = ({ answers }) => {
  const box = useRef<HTMLDivElement>(null);
  const [name, setName] = useState('');
  const done = answers.length === 3;
  const live = useRef(done);
  live.current = done;
  useEffect(() => (box.current ? stage.register('sertifikat', box.current, (w, h) => certificateShape(w, h, live.current)) : undefined), []);
  useEffect(() => { stage.refresh('sertifikat', 'calm'); }, [done]);

  return (
    <section id="sertifikat" className="ak-cert">
      <Halo tone="lav" turn={20} style={{ width: 'max(480px, 58vw)', right: '-12vw', top: '4vw' }} />
      <Halo tone="rose" turn={-70} style={{ width: 'max(220px, 20vw)', left: '-6vw', bottom: '3vw' }} />
      <div className="ak-cert-text">
        <Title lines={['Kamu yang mengerjakan,', '~namamu~ yang tertulis.']} />
        <p>Tiga puluh enam soal bukan sedikit. Jadi hasilnya pantas dicetak, dibingkai, atau dikirim ke grup keluarga. Predikatnya ada lima, dari {PREDIKAT[0]} sampai {PREDIKAT[4]}.</p>
        <label>
          Mau ditulis atas nama siapa?
          <input value={name} maxLength={32} autoComplete="off" placeholder="Nama lengkapmu" onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="ak-small">Cuma untuk dilihat di sini, tidak kami simpan. Sertifikat aslinya terbit setelah hasil ujianmu disetujui, dan <Link href="/verifikasi">nomornya bisa diperiksa</Link> siapa saja.</p>
      </div>
      <div className="ak-paper" ref={box} data-done={done}>
        <div className="ak-paper-top"><AkuratLogo /><span>AKR-2026-00000</span></div>
        <p>Diberikan kepada</p>
        <p className="ak-paper-name" data-empty={!name.trim()}>{name.trim() || 'Namamu di sini'}</p>
        <p>yang telah menyelesaikan ujian adaptif Stoikiometri</p>
        <div className="ak-paper-rank">
          <span>dengan predikat</span>
          {done ? <strong>{PREDIKAT[rankOf(answers)]}</strong> : <a href="#ujian">Kerjakan tiga soalnya dulu</a>}
        </div>
        <small>Contoh tampilan, bukan sertifikat resmi</small>
      </div>
    </section>
  );
};
