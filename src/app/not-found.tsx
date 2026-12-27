import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusScene } from '@/components/landing/StatusScene';

export const metadata: Metadata = { title: 'Halaman tidak ditemukan, AKURAT' };

export default function NotFound() {
  return (
    <StatusScene code="404" lines={['Jalurnya ~putus~', 'di *sini.*']} text="Alamatnya mungkin salah ketik, atau halamannya sudah dipindah.">
      <div className="ak-row">
        <Link href="/" className="ak-btn">Ke halaman awal</Link>
        <Link href="/exam" className="ak-btn ak-btn-soft">Ke ujian</Link>
      </div>
      <nav className="ak-state-more" aria-label="Halaman lain">
        <p>Mungkin kamu mencari salah satu dari ini:</p>
        <Link href="/login">Masuk kelas</Link>
        <Link href="/verifikasi">Periksa nomor sertifikat</Link>
        <Link href="/#faq">Tanya jawab</Link>
      </nav>
    </StatusScene>
  );
}
