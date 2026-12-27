'use client';

import { FC } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { LogOut, Settings, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { signOut } from '@/services/auth';
import { NotificationDropdown } from './NotificationDropdown';

const teacherNavLinks = [
  { href: '/teacher', label: 'Dashboard' },
  { href: '/teacher/kelas', label: 'Kelas' },
  { href: '/teacher/ujian', label: 'Ujian' },
  { href: '/teacher/bank-soal', label: 'Bank Soal' },
  { href: '/teacher/materials', label: 'Materi' },
];

export const TeacherNavbar: FC = () => {
  const pathname = usePathname();
  const { user, profile } = useAuth();

  return (
    <header className="sticky top-0 z-50 hidden h-16 border-b border-[#ECE7DF] bg-white md:block">
      <nav className="mx-auto flex h-full max-w-7xl items-center justify-between px-4">
        <Link href="/teacher" className="flex items-center gap-2.5">
          <Image
            src="/icons/Akurat_Logo_Text.svg"
            alt="AKURAT"
            width={140}
            height={53}
            className="h-10 w-auto object-contain"
          />
          <span className="rounded-full bg-[#ECFBF2] px-2.5 py-0.5 text-xs font-bold text-[#00873A]">
            Guru
          </span>
        </Link>

        {user && (
          <ul className="flex items-center gap-1 self-stretch">
            {teacherNavLinks.map((link) => {
              const isActive =
                link.href === '/teacher'
                  ? pathname === '/teacher'
                  : pathname.startsWith(link.href);
              return (
                <li key={link.href} className="h-full">
                  <Link
                    href={link.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative flex h-full items-center px-3 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'text-[#4F6EF7]'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {link.label}
                    {isActive && <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-[#4F6EF7]" aria-hidden="true" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {user && (
          <div className="flex items-center gap-3">
            <NotificationDropdown />
            <div className="group relative flex items-center gap-2.5">
              <div className="hidden text-right sm:block">
                <p className="whitespace-nowrap text-sm font-semibold leading-tight text-[#0F172A]">
                  {profile?.displayName ?? 'Guru'}
                </p>
                <p className="text-xs text-[#94A3B8]">
                  {profile?.role === 'admin' ? 'Admin' : 'Guru'}
                </p>
              </div>
              <button
                className="rounded-full transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                aria-label="Menu profil"
              >
                {profile?.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={`Foto profil ${profile.displayName}`}
                    className="h-10 w-10 rounded-full object-cover ring-1 ring-gray-200"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ECFBF2] text-sm font-bold text-[#00873A] ring-1 ring-[#ECE7DF]">
                    {profile?.displayName?.charAt(0).toUpperCase() || 'T'}
                  </div>
                )}
              </button>
              <div className="invisible absolute right-0 top-full mt-1 w-48 rounded-2xl border border-[#ECE7DF] bg-white py-1.5 opacity-0 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.18)] transition-all group-hover:visible group-hover:opacity-100">
                <Link
                  href="/profile"
                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <User size={16} />
                  Profil
                </Link>
                <Link
                  href="/settings"
                  className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <Settings size={16} />
                  Pengaturan
                </Link>
                <hr className="my-1 border-gray-100" />
                <button
                  onClick={() => signOut()}
                  className="flex w-full items-center gap-2 px-4 py-2 text-sm text-error hover:bg-gray-50"
                >
                  <LogOut size={16} />
                  Keluar
                </button>
              </div>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
};
