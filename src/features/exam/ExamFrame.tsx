'use client';

import '@/features/classroom/classroom.css';
import '@/features/classroom/reader/reader.css';
import '@/features/classroom/shell/shell.css';
import './exam.css';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FC, ReactNode, useCallback, useEffect, useState } from 'react';
import { AkuratLogo } from '@/components/brand/AkuratLogo';
import { ExamAuthGuard } from '@/components/exam/ExamAuthGuard';
import { useAuth } from '@/context/AuthContext';
import { ago, millis } from '@/features/admin/format';
import { Icon, type IconName } from '@/features/classroom/ui/icons';
import { Avatar, FaceBoard, usePages } from '@/features/classroom/ui/kit';
import { SheetFrame, SheetProvider, useSheet } from '@/features/classroom/ui/Sheet';
import { useLivePoll } from '@/hooks/useLivePoll';
import { examSignOut } from '@/services/exam-auth';
import { getNotifications, markAllAsRead, markAsRead, type Notification } from '@/services/notifications';
import { identityState, useParticipant } from './data';

const MENU: Array<[href: string, label: string, icon: IconName]> = [
  ['/exam', 'Beranda', 'home'],
  ['/exam/history', 'Hasil', 'history'],
  ['/exam/certificates', 'Sertifikat', 'award'],
  ['/exam/tokens', 'Token', 'coin'],
  ['/exam/info', 'Cara ujian', 'info'],
];
/** An order belongs to Token, a result to Hasil. */
const current = (path: string, href: string) => (href === '/exam' ? path === href : path === href || path.startsWith(`${href}/`) || (href === '/exam/history' && path.startsWith('/exam/results/')));

const Notices: FC<{ list: Notification[]; onRead: (id?: string) => void }> = ({ list, onRead }) => {
  const { close } = useSheet();
  const router = useRouter();
  const [rows, pager] = usePages(list, 5);
  const fresh = list.some((n) => !n.read);
  return (
    <SheetFrame
      title="Pemberitahuan"
      footer={
        (pager || fresh) && (
          <div className="ntk">
            {pager}
            {fresh && (
              <button
                type="button"
                className="lk"
                onClick={() => {
                  onRead();
                  close();
                }}
              >
                Tandai semua dibaca
              </button>
            )}
          </div>
        )
      }
    >
      {list.length ? (
        <ul className={`nts ${pager ? 'pnuh' : ''}`}>
          {rows.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className={n.read ? '' : 'br'}
                onClick={() => {
                  if (!n.read) onRead(n.id);
                  close();
                  if (n.link) router.push(n.link);
                }}
              >
                <b>{n.title}</b>
                <time>{ago(millis(n.createdAt as never))}</time>
                <span>{n.body}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p">Belum ada kabar. Pembayaran token, hasil ujian, dan sertifikat yang terbit akan muncul di sini.</p>
      )}
    </SheetFrame>
  );
};

const Bell: FC<{ uid: string }> = ({ uid }) => {
  const { open } = useSheet();
  const [list, setList] = useState<Notification[]>([]);
  const load = useCallback(() => getNotifications(uid).then(setList, () => undefined), [uid]);
  useEffect(() => void load(), [load]);
  useLivePoll(load, 60_000);
  const fresh = list.filter((n) => !n.read).length;
  const read = (id?: string) => {
    setList((all) => all.map((n) => (!id || n.id === id ? { ...n, read: true } : n)));
    void (id ? markAsRead(id) : markAllAsRead(uid)).catch(() => undefined);
  };
  return (
    <button type="button" className="bul" aria-label={`Pemberitahuan${fresh ? `, ${fresh} baru` : ''}`} onClick={() => open(<Notices list={list} onRead={read} />, 'atas')}>
      <Icon name="bell" />
      {fresh > 0 && <b>{Math.min(99, fresh)}</b>}
    </button>
  );
};

const AccountMenu: FC = () => {
  const { me, user } = useParticipant();
  const { profile } = useAuth();
  const { close } = useSheet();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const name = me?.displayName || 'Peserta';
  return (
    <div className="mna">
      <FaceBoard me={{ name, photo: me?.photoURL }} color="biru" />
      <h2 id="sheet-title" tabIndex={-1}>
        {name}
      </h2>
      <p>{me?.email ?? user?.email}</p>
      <ul>
        <li>
          <Link href="/exam/profile" onClick={close}>
            Data diri
            {identityState(me).tone === 'bad' && <span>Perlu dilengkapi</span>}
          </Link>
        </li>
        {profile?.role === 'admin' && (
          <li>
            <Link href="/admin" onClick={close}>
              Halaman admin
            </Link>
          </li>
        )}
        <li>
          <button
            type="button"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              try {
                await examSignOut();
                router.replace('/exam/login');
              } finally {
                setLeaving(false);
              }
            }}
          >
            {leaving ? 'Keluar' : 'Keluar dari akun'}
          </button>
        </li>
      </ul>
    </div>
  );
};

/** Nothing around the page: while an exam runs, between two stages, and when signing in. */
const ALONE = /\/(session|break)\/|\/(login|register)/;
/** Everyone may read how the exam works. */
const PUBLIC = /\/(login|register)|^\/exam\/info$/;

const Bar: FC = () => {
  const path = usePathname();
  const { open } = useSheet();
  const { user, me } = useParticipant();
  // The server never knows who is signed in, so the account waits for the first render in the browser.
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  const name = me?.displayName || 'Peserta';
  return (
    <header className="nav">
      <Link className="logo" href="/exam" aria-label="AKURAT Exam, ke beranda">
        <AkuratLogo exam />
      </Link>
      <nav aria-label="Menu utama">
        {MENU.map(([href, label, icon]) => (
          <Link key={href} href={href} aria-current={current(path, href) ? 'page' : undefined}>
            <Icon name={icon} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      <div className="kn">
        {here && user ? (
          <>
            <Bell uid={user.uid} />
            <button type="button" className="aku" onClick={() => open(<AccountMenu />, 'atas mnu')} aria-label={`Akun ${name}`}>
              <span>{name}</span>
              <Avatar name={name} photo={me?.photoURL} />
            </button>
          </>
        ) : (
          here && (
            <Link className="btn" href="/exam/login">
              Masuk
            </Link>
          )
        )}
      </div>
    </header>
  );
};

export const ExamFrame: FC<{ children: ReactNode }> = ({ children }) => {
  const path = usePathname();
  const { profile } = useAuth();
  const content = PUBLIC.test(path) ? children : <ExamAuthGuard>{children}</ExamAuthGuard>;
  if (/\/(login|register)/.test(path)) return <>{children}</>;
  const alone = ALONE.test(path);
  return (
    <div className={`room exm ${alone ? 'focus-mode' : ''}`}>
      <SheetProvider>
        {!alone && <Bar />}
        {!alone && profile?.role === 'admin' && (
          <div className="vrf">
            <p>Kamu masuk sebagai admin dan sedang melihat halaman peserta.</p>
            <Link className="lk" href="/admin">
              Kembali ke admin
            </Link>
          </div>
        )}
        {content}
      </SheetProvider>
    </div>
  );
};
