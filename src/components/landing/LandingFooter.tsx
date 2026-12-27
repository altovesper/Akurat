import { FC } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import '@/app/landing.css';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { akFonts } from './fonts';

const GROUPS = [
  { title: 'Belajar', links: [['/#materi', 'Materi'], ['/#kelas', 'Kelas'], ['/#guru', 'Untuk guru'], ['/#harga', 'Harga token'], ['/login', 'Masuk kelas']] },
  { title: 'Ujian', links: [['/#ujian', 'Coba ujian adaptif'], ['/#alur', 'Alur ujian'], ['/exam/login', 'Masuk ujian'], ['/verifikasi', 'Periksa sertifikat']] },
  { title: 'AKURAT', links: [['/about', 'Tentang'], ['/#faq', 'Tanya jawab'], ['/privacy', 'Privasi'], ['/terms', 'Ketentuan'], ['mailto:hello.akurat@gmail.com', 'hello.akurat@gmail.com']] },
];

export const LandingFooter: FC = () => (
  <footer className={`ak-foot ${akFonts}`}>
    <div className="ak-foot-in">
      <div>
        <AkuratLogo />
        <p>Belajar dan ujian kimia yang mencari tahu apa yang benar-benar kamu pahami.</p>
      </div>
      {GROUPS.map((g) => (
        <nav key={g.title} aria-label={g.title}>
          <h2>{g.title}</h2>
          {g.links.map(([href, label]) => (href.startsWith('mailto') ? <a key={href} href={href}>{label}</a> : <Link key={href} href={href}>{label}</Link>))}
        </nav>
      ))}
      <div className="ak-foot-end">
        <p>© 2026 AKURAT</p>
        <a href="https://scripta.web.id" target="_blank" rel="noopener">
          <Image src="/scripta.png" alt="" width={30} height={34} /> Proyek SCRIPTA
        </a>
      </div>
    </div>
  </footer>
);
