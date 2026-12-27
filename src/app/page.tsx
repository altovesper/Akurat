import type { Metadata } from 'next';
import './landing.css';
import { akFonts } from '@/components/landing/fonts';
import { LandingFooter } from '@/components/landing/LandingFooter';
import { LandingNavbar } from '@/components/landing/LandingNavbar';
import { LandingStory } from '@/components/landing/LandingStory';
import { SignedInRedirect } from '@/components/landing/SignedInRedirect';

export const metadata: Metadata = {
  title: 'AKURAT, belajar dan ujian yang membaca pemahaman',
  description:
    'Materi, latihan, ruang kelas, dan ujian adaptif tiga tahap. AKURAT menunjukkan mana yang sudah dipahami dan mana yang cuma kebetulan benar.',
};

export default function LandingPage() {
  return (
    <div className={`ak ${akFonts}`}>
      <SignedInRedirect />
      <LandingNavbar />
      <main id="main-content">
        <LandingStory />
      </main>
      <LandingFooter />
    </div>
  );
}
