'use client';

import { FC, ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AkuratLogo, AkuratMark } from '@/components/brand/AkuratLogo';
import { useAuth } from '@/context/AuthContext';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import type { AttentionSummary } from '@/lib/admin-attention';
import { getActiveNavigationPath } from '@/lib/admin-navigation';
import { signOut } from '@/services/auth';
import { getNotifications, markAllAsRead, markAsRead, type Notification } from '@/services/notifications';
import { Icon, type IconName } from '@/features/classroom/ui/icons';
import { Avatar } from '@/features/classroom/ui/kit';
import { SheetFrame, SheetProvider, useSheet } from '@/features/classroom/ui/Sheet';
import { ConfirmProvider } from './Confirm';
import { Sign } from './charts';
import { ago, type Moment } from './format';
import { MENU, PAGES, type GroupId } from './menu';
import { has, Loading } from './ui';
import { waiting } from './words';
import '@/features/classroom/classroom.css';
import '@/features/classroom/reader/reader.css';
import './admin.css';
import './exam-office.css';

export const useAttention = () => useAuthSWR<AttentionSummary>('/api/admin/attention', { refreshInterval: 20_000 }).data;

const Count: FC<{ n?: number; live?: boolean }> = ({ n, live }) =>
  n ? (
    <em className={live ? 'live' : ''}>
      {n > 99 ? '99+' : n}
      <span className="sr">{live ? ' sedang berjalan' : ' perlu dikerjakan'}</span>
    </em>
  ) : null;

/* ---------- menu ---------- */

const THIN = 'akurat-admin-menu-tipis';
const OPEN = 'akurat-admin-groups';

const Side: FC<{ badges: AttentionSummary['badges']; onGo: () => void; thin: boolean }> = ({ badges, onGo, thin }) => {
  const [tip, setTip] = useState<{ text: string; y: number } | null>(null);
  /** Names an icon while the menu is folded. */
  const named = (text: string) => {
    if (!thin) return {};
    const show = (e: { currentTarget: HTMLElement }) => {
      const box = e.currentTarget.getBoundingClientRect();
      setTip({ text, y: box.top + box.height / 2 });
    };
    return { 'aria-label': text, onPointerEnter: show, onFocus: show, onPointerLeave: () => setTip(null), onBlur: () => setTip(null) };
  };
  useEffect(() => setTip(null), [thin]);
  const path = usePathname();
  const active =
    getActiveNavigationPath(
      path,
      PAGES.map((p) => p.href)
    ) ?? '/admin';
  const here = PAGES.find((p) => p.href === active)?.group.id ?? 'umum';
  const [open, setOpen] = useState<Set<GroupId>>(() => new Set([here]));
  // Groups open side by side and stay the way they were left; the page's own group always opens.
  useEffect(() => {
    let kept: GroupId[] = [];
    try {
      kept = JSON.parse(localStorage.getItem(OPEN) ?? '[]') as GroupId[];
    } catch {
      /* start with the page's own group */
    }
    setOpen((now) => new Set([...now, ...kept.filter((id) => MENU.some((g) => g.id === id)), here]));
  }, [here]);
  const toggle = (id: GroupId) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    localStorage.setItem(OPEN, JSON.stringify([...next]));
    setOpen(next);
  };
  const menu = useRef<HTMLElement>(null);
  // the page you are on stays in view, once its group has unfolded
  useEffect(() => {
    const wait = setTimeout(() => menu.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }), 280);
    return () => clearTimeout(wait);
  }, [active]);
  const { profile } = useAuth();
  const { open: show, close } = useSheet();

  const group = (g: (typeof MENU)[number]) => {
    const wide = thin || open.has(g.id);
    const urgent = g.items.reduce((sum, i) => sum + (badges[i.href]?.tone === 'urgent' ? badges[i.href].count : 0), 0);
    return (
      <section key={g.id} className={`m-${g.id} ${wide ? 'wide' : ''}`}>
        <button type="button" aria-expanded={wide} aria-controls={`menu-${g.id}`} disabled={thin} aria-label={thin ? g.title : undefined} onClick={() => toggle(g.id)}>
          <Sign lit={g.dots} />
          <b>{g.title}</b>
          {!wide && <Count n={urgent} />}
          <Icon name="down" />
        </button>
        <div id={`menu-${g.id}`} className="fold" {...(wide ? {} : ({ inert: '' } as object))}>
          <ul>
            {g.items.map((i) => (
              <li key={i.href}>
                <Link href={i.href} aria-current={i.href === active ? 'page' : undefined} onClick={onGo} {...named(i.label)}>
                  <Icon name={i.icon} />
                  <span>{i.label}</span>
                  <Count n={badges[i.href]?.count} live={badges[i.href]?.tone === 'live'} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  };
  const name = profile?.displayName || 'Admin';
  return (
    <>
      <Link href="/admin" className="a-logo" onClick={onGo} aria-label="AKURAT Admin, ke Ringkasan">
        {thin ? (
          <AkuratMark />
        ) : (
          <>
            <AkuratLogo />
            <span aria-hidden="true">Admin</span>
          </>
        )}
      </Link>
      <nav aria-label="Menu admin" ref={menu}>
        <div className="main">{MENU.slice(0, 3).map(group)}</div>
        <div className="last">{group(MENU[3])}</div>
      </nav>
      <button
        type="button"
        className="a-me"
        {...named(name)}
        onClick={() =>
          show(
            <SheetFrame title={name}>
              <p className="p">{profile?.email}</p>
              <h3>Lihat AKURAT sebagai</h3>
              <ul className="a-links">
                {[
                  ['/dashboard', 'Siswa', 'class'],
                  ['/teacher', 'Guru', 'person'],
                  ['/exam', 'Peserta AKURAT Exam', 'identity'],
                ].map(([href, label, icon]) => (
                  <li key={href}>
                    <Link href={href} onClick={close}>
                      <Icon name={icon as 'class'} />
                      <span>{label}</span>
                      <Icon name="right" />
                    </Link>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={() => void signOut()}>
                    <Icon name="out" />
                    <span>Keluar</span>
                  </button>
                </li>
              </ul>
            </SheetFrame>,
            'kcl'
          )
        }
      >
        <Avatar name={name} photo={profile?.photoURL} />
        <span>
          <b>{name}</b>
          <small>Lihat sebagai siswa, keluar</small>
        </span>
      </button>
      {tip && (
        <span className="a-tip" style={{ left: 88, top: tip.y }} aria-hidden="true">
          {tip.text}
        </span>
      )}
    </>
  );
};

/* ---------- finding things ---------- */

interface Hit {
  key: string;
  title: string;
  sub: string;
  href: string;
}
const Finder: FC = () => {
  const { close } = useSheet();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const wide = query.trim().length > 1;
  const { data: users } = useAuthSWR<{ users: Array<{ uid: string; displayName: string; email: string; role: string }> }>(wide ? '/api/admin/users' : null, { refreshInterval: 0 });
  const { data: exams } = useAuthSWR<{ exams: Array<{ id: string; title: string; code: string }> }>(wide ? '/api/admin/msat' : null, { refreshInterval: 0 });
  const hits = useMemo<Hit[]>(() => {
    const pages = PAGES.filter((p) => has(query, p.label, p.also, p.group.title)).map((p) => ({ key: p.href, title: p.label, sub: p.group.title, href: p.href }));
    if (!wide) return pages;
    const roles: Record<string, string> = { student: 'Siswa', teacher: 'Guru', admin: 'Admin' };
    return [
      ...pages.slice(0, 5),
      ...(exams?.exams ?? [])
        .filter((e) => has(query, e.title, e.code))
        .slice(0, 4)
        .map((e) => ({ key: e.id, title: e.title, sub: `AKURAT Exam, kode ${e.code}`, href: `/admin/msat/${e.id}` })),
      ...(users?.users ?? [])
        .filter((u) => has(query, u.displayName, u.email))
        .slice(0, 6)
        .map((u) => ({ key: u.uid, title: u.displayName, sub: `${roles[u.role] ?? 'Akun'}, ${u.email}`, href: `/admin/users?cari=${encodeURIComponent(u.uid)}` })),
    ];
  }, [query, wide, users, exams]);
  const now = Math.min(at, Math.max(0, hits.length - 1));
  const go = (hit?: Hit) => {
    if (!hit) return;
    close();
    router.push(hit.href);
  };
  return (
    <SheetFrame title="Cari di admin">
      <label className="cr a-find">
        <Icon name="search" />
        <input
          type="text"
          inputMode="search"
          autoFocus
          aria-label="Cari halaman, akun, atau ujian"
          placeholder="Halaman, nama, email, atau kode ujian"
          value={query}
          onChange={(e) => (setQuery(e.target.value), setAt(0))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') go(hits[now]);
            const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            const next = Math.max(0, Math.min(hits.length - 1, now + step));
            setAt(next);
            list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
          }}
        />
      </label>
      <ul className="a-hits" ref={list}>
        {hits.map((h, i) => (
          <li key={h.key}>
            <button type="button" className={i === now ? 'on' : ''} onPointerMove={() => setAt(i)} onClick={() => go(h)}>
              <b>{h.title}</b>
              <small>{h.sub}</small>
            </button>
          </li>
        ))}
        {!hits.length && <li className="p">Tidak ada yang cocok dengan &quot;{query}&quot;.</li>}
      </ul>
    </SheetFrame>
  );
};

/* ---------- bell ---------- */

type Topic = 'all' | 'pay' | 'exam' | 'people' | 'award' | 'else';
const TOPICS: Array<[Topic, string, IconName]> = [
  ['all', 'Semua', 'bell'],
  ['pay', 'Pembayaran', 'wallet'],
  ['exam', 'Ujian', 'exam'],
  ['people', 'Peserta', 'identity'],
  ['award', 'Sertifikat', 'award'],
  ['else', 'Lainnya', 'info'],
];
/** What a message is about follows from the page it leads to. */
const topicOf = (link?: string | null): Topic => (!link ? 'else' : /payments|tokens/.test(link) ? 'pay' : /certificates/.test(link) ? 'award' : /exam-users|users/.test(link) ? 'people' : /msat|ujian|exam/.test(link) ? 'exam' : 'else');
interface News {
  key: string;
  topic: Topic;
  title: string;
  body: string;
  href?: string | null;
  at?: Moment;
  fresh: boolean;
  /** Waits for the admin, so it cannot be marked as read. */
  todo?: boolean;
  note?: string;
}
const PER_PAGE = 5;

const Bell: FC<{ attention?: AttentionSummary; first: Notification[] }> = ({ attention, first }) => {
  const { close } = useSheet();
  const { user } = useAuth();
  const [notes, setNotes] = useState(first);
  const [topic, setTopic] = useState<Topic>('all');
  const [page, setPage] = useState(0);
  const news = useMemo<News[]>(
    () => [
      ...(attention?.items ?? []).map((i): News => ({ key: i.key, topic: topicOf(i.href), title: `${i.count} ${waiting(i).title}`, body: waiting(i).detail, href: i.href, fresh: i.tone === 'urgent', todo: true })),
      ...notes.map((n): News => ({ key: n.id, note: n.id, topic: topicOf(n.link), title: n.title, body: n.body, href: n.link, at: n.createdAt as unknown as Moment, fresh: !n.read })),
    ],
    [attention, notes]
  );
  const list = topic === 'all' ? news : news.filter((n) => n.topic === topic);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const at = Math.min(page, pages - 1);
  const read = () => {
    if (user) void markAllAsRead(user.uid);
    setNotes((all) => all.map((n) => ({ ...n, read: true })));
  };
  return (
    <SheetFrame
      title="Pemberitahuan"
      footer={
        <div className="a-bellfoot">
          <button type="button" className="a-txt" onClick={read} disabled={!notes.some((n) => !n.read)}>
            Tandai semua dibaca
          </button>
          <span>
            {at + 1} dari {pages}
          </span>
          <button type="button" className="a-ico" aria-label="Halaman sebelumnya" disabled={!at} onClick={() => setPage(at - 1)}>
            <Icon name="left" />
          </button>
          <button type="button" className="a-ico" aria-label="Halaman berikutnya" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
            <Icon name="right" />
          </button>
        </div>
      }
    >
      <div className="a-topics" role="group" aria-label="Kategori">
        {TOPICS.map(([key, name, icon]) => {
          const n = news.filter((x) => (key === 'all' || x.topic === key) && x.fresh).length;
          return (
            <button key={key} type="button" className={`k-${key}`} aria-pressed={topic === key} onClick={() => (setTopic(key), setPage(0))}>
              <Icon name={icon} />
              <span>{name}</span>
              <small>{n ? `${n} baru` : 'Tidak ada'}</small>
            </button>
          );
        })}
      </div>
      <ul className="a-bell">
        {list.slice(at * PER_PAGE, (at + 1) * PER_PAGE).map((n) => {
          const inside = (
            <>
              <i className={`k-${n.topic}`}>
                <Icon name={TOPICS.find(([k]) => k === n.topic)![2]} />
              </i>
              <span>
                <b>{n.title}</b>
                <small>{n.body}</small>
              </span>
              <em>{n.todo ? (n.fresh ? 'Perlu dikerjakan' : 'Berjalan') : ago(n.at)}</em>
            </>
          );
          return (
            <li key={n.key} className={n.fresh ? 'new' : ''}>
              {n.href ? (
                <Link href={n.href} onClick={() => (n.note && n.fresh && void markAsRead(n.note), close())}>
                  {inside}
                </Link>
              ) : (
                <div>{inside}</div>
              )}
            </li>
          );
        })}
        {!list.length && <li className="none">Tidak ada pemberitahuan tentang {TOPICS.find(([k]) => k === topic)![1].toLowerCase()}.</li>}
      </ul>
    </SheetFrame>
  );
};

/* ---------- frame ---------- */

const Inside: FC<{ children: ReactNode }> = ({ children }) => {
  const attention = useAttention();
  const { user } = useAuth();
  const { open } = useSheet();
  const [menu, setMenu] = useState(false);
  const [thin, setThin] = useState(false);
  useEffect(() => setThin(localStorage.getItem(THIN) === '1'), []);
  const fold = useCallback(
    () =>
      setThin((now) => {
        localStorage.setItem(THIN, now ? '0' : '1');
        return !now;
      }),
    []
  );
  const [notes, setNotes] = useState<Notification[]>([]);
  const path = usePathname();
  const uid = user?.uid;
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    if (!uid) return;
    const load = () => !document.hidden && getNotifications(uid).then(setNotes, () => undefined);
    void load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [uid]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        open(<Finder />, 'sdg');
      }
      if (e.key.toLowerCase() === 'b' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        fold();
      }
      if (e.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, fold]);
  const page = PAGES.find(
    (p) =>
      p.href ===
      getActiveNavigationPath(
        path,
        PAGES.map((x) => x.href)
      )
  );
  const unread = notes.filter((n) => !n.read).length + (attention?.actionCount ?? 0);
  return (
    <div className={`a-frame g-${page?.group.id ?? 'umum'} ${menu ? 'menu' : ''} ${thin ? 'thin' : ''}`}>
      <aside className="a-side" aria-label="Menu">
        <Side badges={attention?.badges ?? {}} onGo={() => setMenu(false)} thin={thin && !menu} />
      </aside>
      {menu && <button type="button" className="a-shade" aria-label="Tutup menu" onClick={() => setMenu(false)} />}
      <div className="a-body">
        <div className="a-top">
          <button type="button" className="bul a-burger" aria-label="Buka menu" aria-expanded={menu} onClick={() => setMenu(true)}>
            <Icon name="menu" />
          </button>
          <button type="button" className="a-ico a-fold" aria-label={thin ? 'Lebarkan menu' : 'Lipat menu'} title={`${thin ? 'Lebarkan' : 'Lipat'} menu (Ctrl B)`} aria-pressed={thin} onClick={fold}>
            <Icon name={thin ? 'unfold' : 'fold'} />
          </button>
          <span className="where">
            <span className="in">
              {page?.group.title}
              <Icon name="right" />
            </span>
            <b>{page?.label}</b>
          </span>
          <button type="button" className="a-search" onClick={() => open(<Finder />, 'sdg')}>
            <Icon name="search" />
            <span>Cari halaman, akun, atau ujian</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button type="button" className="bul" aria-label={unread ? `Pemberitahuan, ${unread} belum dilihat` : 'Pemberitahuan'} onClick={() => open(<Bell key={notes.length} attention={attention} first={notes} />, 'atas lonceng')}>
            <Icon name="bell" />
            {unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}
          </button>
        </div>
        <main className="isi a-main" id="main-content">
          <Suspense fallback={<Loading />}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
};

export const AdminFrame: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="room adm">
    <ConfirmProvider>
      <SheetProvider>
        <Inside>{children}</Inside>
      </SheetProvider>
    </ConfirmProvider>
  </div>
);
