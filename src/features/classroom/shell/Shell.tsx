'use client';

import '../classroom.css';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FC, ReactNode, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { hasPasswordProvider, resendVerificationEmail, signOut } from '@/services/auth';
import { RoomProvider, useAct, useRoom } from '../data';
import { ago } from '../time';
import type { Notice } from '../types';
import { SheetFrame, SheetProvider, useSheet } from '../ui/Sheet';
import { Icon, type IconName } from '../ui/icons';
import { Avatar } from '../ui/kit';
import { Line } from '../ui/rich';
import { CreateMenu } from '../teacher/CreateMenu';

type Item = [href: string, label: string, icon: IconName];
const STUDENT: Item[] = [['/dashboard', 'Beranda', 'home'], ['/kelas', 'Kelas', 'class'], ['/materi', 'Materi', 'material'], ['/latihan', 'Latihan', 'practice'], ['/ujian', 'Ujian', 'exam']];
const TEACHER: Item[] = [['/teacher', 'Beranda', 'home'], ['/teacher/kelas', 'Kelas', 'class'], ['/teacher/materials', 'Materi', 'material'], ['/teacher/bank-soal', 'Soal', 'question'], ['/teacher/ujian', 'Ujian', 'exam']];
/** Reading, practice and exams fill the screen without the menu. */
const FOCUS = [/^\/materi\/[^/]+$/, /^\/latihan\/[^/]+\/[^/]+$/, /^\/ujian\/[^/]+\/session$/, /^\/onboarding$/];

/** Notices also reach the phone's own notification list while AKURAT is open in the background. */
function useDeviceNotices(notices: Notice[], on: boolean) {
  useEffect(() => {
    if (!on || !('Notification' in window)) return;
    const key = 'akurat:last-notice';
    const latest = notices[0];
    if (!latest) return;
    const seen = localStorage.getItem(key);
    localStorage.setItem(key, latest.at);
    if (!seen || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    for (const n of notices.filter((x) => !x.read && x.at > seen).slice(0, 3)) {
      const shown = new Notification(n.title, { body: n.body, tag: n.id, icon: '/icons/Akurat_Logo.svg' });
      shown.onclick = () => {
        window.focus();
        window.location.assign(n.link || '/dashboard');
      };
    }
  }, [notices, on]);
}

const Notices: FC = () => {
  const { notices, me } = useRoom();
  const { act } = useAct();
  const { close } = useSheet();
  const router = useRouter();
  const [size, setSize] = useState(8);
  return (
    <SheetFrame
      title="Pemberitahuan"
      footer={
        notices.some((n) => !n.read) && (
          <button type="button" className="btn l" onClick={() => void act('notices.read')}>
            Tandai semua sudah dibaca
          </button>
        )
      }>
      {notices.slice(0, size).map((n) => (
        <button
          key={n.id}
          type="button"
          className={`ntf ${n.read ? '' : 'br'}`}
          onClick={() => {
            if (!n.read) void act('notices.read', { id: n.id }, { quiet: true });
            close();
            if (n.link) router.push(n.link);
          }}>
          <b>
            <Line>{n.title}</Line>
          </b>
          <small>
            <Line>{n.body}</Line>
          </small>
          <small>{ago(n.at)}</small>
        </button>
      ))}
      {notices.length > size && (
        <button type="button" className="lk" onClick={() => setSize(size + 10)}>
          Tampilkan yang lebih lama
        </button>
      )}
      {!notices.length && <p className="p">Belum ada kabar. {me.role === 'student' ? 'Tugas baru, nilai, dan ujian' : 'Jawaban siswa dan hasil ujian'} akan muncul di sini.</p>}
    </SheetFrame>
  );
};

const AccountMenu: FC = () => {
  const { me, directUnread } = useRoom();
  const router = useRouter();
  const pathname = usePathname();
  const teaching = me.role === 'teacher' || pathname.startsWith('/teacher');
  const go = (href: string) => router.push(href);
  return (
    <SheetFrame title="Akun">
      <div className="prf">
        <Avatar name={me.name} photo={me.photo} teacher={teaching} />
        <div>
          <b>{me.name}</b>
          <small>{me.email}</small>
        </div>
      </div>
      <ul className="akm">
        <li>
          <button type="button" onClick={() => go('/profile')}>
            <Icon name="settings" />
            <span>
              <b>Profil dan pengaturan</b>
              <small>Foto, sekolah, pemberitahuan, kata sandi</small>
            </span>
          </button>
        </li>
        <li>
          <button type="button" onClick={() => go(teaching ? '/teacher/messages' : '/pesan')}>
            <Icon name="chat" />
            <span>
              <b>Pesan</b>
              <small>{directUnread ? `${directUnread} belum dibaca` : teaching ? 'Bicara langsung dengan satu siswa' : 'Bicara langsung dengan gurumu'}</small>
            </span>
          </button>
        </li>
        {me.role === 'admin' && (
          <li>
            <button type="button" onClick={() => go('/admin')}>
              <Icon name="shield" />
              <span>
                <b>Halaman admin</b>
                <small>Kembali ke pengaturan sekolah</small>
              </span>
            </button>
          </li>
        )}
        <li>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              router.replace('/login');
            }}>
            <Icon name="out" />
            <span>
              <b>Keluar</b>
              <small>Keluar dari akun di perangkat ini</small>
            </span>
          </button>
        </li>
      </ul>
    </SheetFrame>
  );
};

const VerifyEmail: FC = () => {
  const { user } = useAuth();
  const { toast } = useSheet();
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!user || hidden || user.emailVerified || !hasPasswordProvider(user)) return null;
  const run = (work: () => Promise<void>, failed: string) => async () => {
    setBusy(true);
    await work().catch(() => toast(failed));
    setBusy(false);
  };
  return (
    <div className="vrf" role="status">
      <p>Emailmu belum diverifikasi. Buka tautan yang kami kirim ke emailmu.</p>
      <button
        type="button"
        className="lk"
        disabled={busy}
        onClick={run(async () => {
          await resendVerificationEmail();
          toast('Tautannya dikirim. Cek kotak masuk dan folder spam.');
        }, 'Belum bisa mengirim email. Coba lagi sebentar.')}>
        Kirim ulang
      </button>
      <button
        type="button"
        className="lk"
        disabled={busy}
        onClick={run(async () => {
          await user.reload();
          if (user.emailVerified) setHidden(true);
          else toast('Belum terverifikasi. Buka dulu tautan di emailmu.');
        }, 'Belum bisa memeriksa. Coba lagi sebentar.')}>
        Sudah kubuka
      </button>
    </div>
  );
};

const Frame: FC<{ children: ReactNode }> = ({ children }) => {
  const room = useRoom();
  const pathname = usePathname();
  const { open } = useSheet();
  const { me, notices, directUnread } = room;
  const teaching = me.role === 'teacher' || pathname.startsWith('/teacher');
  useDeviceNotices(notices, me.preferences.notifications !== false);
  if (FOCUS.some((x) => x.test(pathname))) return <>{children}</>;
  const items = teaching ? TEACHER : STUDENT;
  const fresh = notices.filter((n) => !n.read).length;
  const current = (href: string) => (href === '/teacher' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`) || (href === '/teacher/kelas' && pathname.startsWith('/teacher/nilai')));
  return (
    <>
      <header className="nav">
        <Link className="logo" href={items[0][0]} aria-label="AKURAT, ke beranda">
          <AkuratLogo />
        </Link>
        <nav aria-label="Menu utama">
          {items.map(([href, label, icon]) => (
            <Link key={href} href={href} aria-current={current(href) ? 'page' : undefined}>
              <Icon name={icon} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="kn">
          {teaching && <CreateMenu />}
          <Link className="bul psn" href={teaching ? '/teacher/messages' : '/pesan'} aria-label={`Pesan${directUnread ? `, ${directUnread} belum dibaca` : ''}`}>
            <Icon name="chat" />
            {directUnread > 0 && <b>{Math.min(99, directUnread)}</b>}
          </Link>
          <button type="button" className="bul" onClick={() => open(<Notices />, 'atas')} aria-label={`Pemberitahuan${fresh ? `, ${fresh} baru` : ''}`}>
            <Icon name="bell" />
            {fresh > 0 && <b>{Math.min(99, fresh)}</b>}
          </button>
          <button type="button" className="aku" onClick={() => open(<AccountMenu />, 'atas')} aria-label={`Akun ${me.name}`}>
            <span>{me.name}</span>
            <Avatar name={me.name} photo={me.photo} teacher={teaching} />
          </button>
        </div>
      </header>
      {me.role === 'admin' && (
        <div className="vrf">
          <p>Kamu masuk sebagai admin dan sedang melihat halaman {teaching ? 'guru' : 'siswa'}.</p>
          <Link className="lk" href={teaching ? '/dashboard' : '/teacher'}>
            Lihat halaman {teaching ? 'siswa' : 'guru'}
          </Link>
          <Link className="lk" href="/admin">
            Kembali ke admin
          </Link>
        </div>
      )}
      {[items[0][0], '/profile'].includes(pathname) && <VerifyEmail />}
      {children}
    </>
  );
};

export const Shell: FC<{ children: ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  return (
    <div className={`room ${FOCUS.some((x) => x.test(pathname)) ? 'focus-mode' : ''}`}>
      <RoomProvider>
        <SheetProvider>
          <Frame>{children}</Frame>
        </SheetProvider>
      </RoomProvider>
    </div>
  );
};
