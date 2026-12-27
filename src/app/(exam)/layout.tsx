'use client';

import { ReactNode, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, History, Award, CreditCard, Info, User, LogOut, Loader2 } from 'lucide-react';
import { ExamAuthProvider, useExamAuth } from '@/context/ExamAuthContext';
import { AdminPreviewBanner } from '@/components/admin/AdminPreviewBanner';
import { ExamAuthGuard } from '@/components/exam/ExamAuthGuard';
import { NotificationDropdown } from '@/components/layout/NotificationDropdown';
import { examSignOut } from '@/services/exam-auth';

// Sub pages keep their section highlighted: checkout and invoice belong to
// Token, a result page belongs to Riwayat.
function navActive(pathname: string, href: string): boolean {
  if (href === '/exam') return pathname === '/exam';
  if (href === '/exam/history' && pathname.startsWith('/exam/results/')) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

const navItems = [
  { label: 'Beranda', icon: Home, href: '/exam' },
  { label: 'Riwayat', icon: History, href: '/exam/history' },
  { label: 'Sertifikat', icon: Award, href: '/exam/certificates' },
  { label: 'Token', icon: CreditCard, href: '/exam/tokens' },
  { label: 'Info', icon: Info, href: '/exam/info' },
];

export default function ExamLayout({ children }: { children: ReactNode }) {
  return (
    <ExamAuthProvider>
      <ExamLayoutInner>{children}</ExamLayoutInner>
    </ExamAuthProvider>
  );
}

function ExamLayoutInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, examUser } = useExamAuth();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeAccountMenu = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', closeAccountMenu)  
    return () => document.removeEventListener('mousedown', closeAccountMenu);
  }, []);

  useEffect(() => {
    setAccountMenuOpen(false);
  }, [pathname]);

  const handleSignOut = async () => {
    if (signingOut) return;

    setSigningOut(true);
    try {
      await examSignOut();
      router.replace('/exam/login');
    } finally {
      setSigningOut(false);
      setAccountMenuOpen(false);
    }
  };

  // Login, register and the info page are public; everything else needs an Exam account.
  const isPublicPage =
    pathname.includes('/login') || pathname.includes('/register') || pathname === '/exam/info';
  const content = isPublicPage ? children : <ExamAuthGuard>{children}</ExamAuthGuard>;

  // Full-screen pages: active exam, break, login, register — no navbar/footer
  const isFullScreen =
    pathname.includes('/session/') ||
    pathname.includes('/break/') ||
    pathname.includes('/login') ||
    pathname.includes('/register');

  if (isFullScreen) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F7F5F2]">
        <main className="flex-1">{content}</main>
        <AdminPreviewBanner />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F5F2]">
      {/* Top bar */}
      <header className="sticky top-0 z-50 border-b border-[#ECE7DF] bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link href="/exam" className="flex items-center gap-2">
            <Image src="/icons/Akurat_Logo.svg" alt="AKURAT" width={24} height={24} />
            <span className="font-display text-sm font-extrabold tracking-tight text-[#0F172A]">
              AKURAT
            </span>
            <span className="rounded-md bg-[#FFEDD5] px-1.5 py-0.5 text-[11px] font-bold text-[#C2410C]">
              Exam
            </span>
          </Link>

          <nav className="hidden items-center gap-1 self-stretch sm:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = navActive(pathname, item.href);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex h-14 items-center gap-1.5 px-3 text-[13px] font-semibold transition-colors ${
                    isActive ? 'text-[#4F6EF7]' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  <Icon size={15} />
                  {item.label}
                  {isActive && <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-[#4F6EF7]" aria-hidden="true" />}
                </Link>
              );
            })}
          </nav>

          {/* User menu */}
          {user && (
            <div ref={accountMenuRef} className="relative flex items-center gap-2.5">
              <NotificationDropdown />
              <div className="hidden text-right sm:block">
                <p className="whitespace-nowrap text-xs font-semibold leading-tight text-[#0F172A]">
                  {examUser?.displayName ?? 'Peserta'}
                </p>
                <p className="text-[10px] text-[#9CA3AF]">
                  {examUser?.verificationStatus === 'verified' ? 'Terverifikasi' : 'Belum verifikasi'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((open) => !open)}
                className="rounded-full transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F6EF7] focus-visible:ring-offset-2"
                aria-label="Menu akun"
                aria-expanded={accountMenuOpen}
              >
                {examUser?.photoURL ? (
                  <img
                    src={examUser.photoURL}
                    alt={`Foto profil ${examUser.displayName}`}
                    className="h-10 w-10 rounded-full object-cover ring-1 ring-[#DCE5F2]"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EDF1FE] text-sm font-bold text-[#4F6EF7] ring-1 ring-[#DCE5F2]">
                    {examUser?.displayName?.charAt(0).toUpperCase() ?? <User size={17} />}
                  </div>
                )}
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 top-full mt-2 min-w-56 max-w-80 overflow-hidden rounded-xl border border-[#DCE5F2] bg-white py-1.5 shadow-lg">
                  <div className="border-b border-[#EEF2F7] px-4 py-2.5">
                    <p className="whitespace-nowrap text-xs font-semibold text-[#0F172A]">
                      {examUser?.displayName ?? 'Peserta'}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-[#9CA3AF]">
                      {examUser?.email ?? user.email}
                    </p>
                  </div>
                  <Link
                    href="/exam/profile"
                    className="flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F7F5F2] hover:text-[#0F172A]"
                  >
                    <User size={14} />
                    Profil
                  </Link>
                  <div className="border-t border-[#EEF2F7] pt-1">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      disabled={signingOut}
                      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      {signingOut ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />}
                      {signingOut ? 'Keluar...' : 'Keluar'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {!user && (
            <Link href="/exam/login"
              className="rounded-lg bg-[#4F6EF7] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#3D5BE0]">
              Masuk
            </Link>
          )}
        </div>
      </header>

      {/* Mobile nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-[#ECE7DF] bg-white sm:hidden">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-around px-2">
          {navItems.filter(i => i.label !== 'Info').map((item) => {
            const Icon = item.icon;
            const isActive = navActive(pathname, item.href);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
                  isActive ? 'text-[#4F6EF7]' : 'text-[#9CA3AF]'
                }`}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
          <Link href="/exam/profile"
            className={`flex flex-col items-center gap-0.5 text-[10px] font-semibold transition-colors ${
              pathname === '/exam/profile' ? 'text-[#4F6EF7]' : 'text-[#9CA3AF]'
            }`}>
            <User size={18} />
            Profil
          </Link>
        </div>
      </nav>

      {/* Content */}
      <main className="flex-1 pb-16 sm:pb-0">{content}</main>

      <AdminPreviewBanner />
    </div>
  );
}
