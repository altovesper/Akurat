'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FC, FormEvent, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Board, text } from '../board/Board';
import { tint } from '../board/palette';
import { refreshRoom, useAct, useRoom, useView } from '../data';
import { Page } from '../shell/Page';
import { ago, clock, dayKey, dayLabel } from '../time';
import type { Contact } from '../types';
import { Icon } from '../ui/icons';
import { Avatar, Empty, Head, SearchBox, usePages, usePhone, useRowsThatFit } from '../ui/kit';
import { Line } from '../ui/rich';
import { useSheet } from '../ui/Sheet';

const Thread: FC<{ contact: Contact; onBack: () => void }> = ({ contact: c, onBack }) => {
  const phone = usePhone();
  const { act, busy } = useAct();
  const { toast } = useSheet();
  const { data, error, mutate } = useView('direct', { with: c.id }, 4000);
  const [body, setBody] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const messages = data?.messages ?? [];
  useLayoutEffect(() => {
    if (atEnd.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length]);
  // Opening a conversation marks it as read, so the counts elsewhere go away.
  useEffect(() => {
    if (data && c.unread) void refreshRoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (!body.trim()) return toast('Tulis pesannya dulu.');
    atEnd.current = true;
    if (!(await act('direct.send', { to: c.id, body }, { refresh: false }))) return;
    setBody('');
    await mutate();
    void refreshRoom();
  };
  const seen = messages.length > 0 && messages.at(-1)!.mine && messages.at(-1)!.read;
  return (
    <section className="obp" aria-label={`Percakapan dengan ${c.name}`}>
      <header className="pst">
        <button type="button" className="bul" onClick={onBack} aria-label="Semua percakapan">
          <Icon name="left" />
        </button>
        <Avatar name={c.name} photo={c.photo} teacher={c.role !== 'student'} />
        <div>
          <h2>{c.name}</h2>
          <small>{c.classes.join(', ') || 'Tidak lagi sekelas denganmu'}</small>
        </div>
      </header>
      <div
        className="obr"
        ref={log}
        tabIndex={0}
        role="log"
        onScroll={(e) => {
          const n = e.currentTarget;
          atEnd.current = n.scrollHeight - n.scrollTop - n.clientHeight < 80;
        }}>
        {!data && <p className="p">{error ? 'Percakapannya belum bisa dibuka. Aku coba lagi sebentar.' : 'Membuka percakapan'}</p>}
        {messages.map((x, i) => {
          const before = messages[i - 1];
          const newDay = !before || dayKey(before.at) !== dayKey(x.at);
          const same = !newDay && before.mine === x.mine && new Date(x.at).getTime() - new Date(before.at).getTime() < 10 * 60_000;
          return (
            <Fragment key={x.id}>
              {newDay && (
                <p className="obd">
                  <span>{dayLabel(dayKey(x.at))}</span>
                </p>
              )}
              <div className={`ob ${x.mine ? 's' : ''} ${same ? 'sb' : ''}`}>
                <div className="obi">
                  {!same && (
                    <p className="obn">
                      <b>{x.mine ? 'Kamu' : c.name}</b>
                      <time dateTime={x.at}>{clock(x.at)}</time>
                    </p>
                  )}
                  <div className="obb">
                    <p>
                      <Line>{x.body}</Line>
                    </p>
                  </div>
                </div>
              </div>
            </Fragment>
          );
        })}
        {seen && <p className="p pbc">Sudah dibaca</p>}
        {data && !messages.length && (
          <div className="obz">
            <Board spec={text('Halo')} color="biru" cell={[8, 6]} />
            <h3>Belum ada pesan dengan {c.name}.</h3>
            <p className="p">Hanya kalian berdua yang bisa membacanya.</p>
          </div>
        )}
      </div>
      <form className="obf" onSubmit={submit}>
        <div className="kirim">
          <textarea
            rows={1}
            maxLength={4000}
            aria-label={`Tulis pesan ke ${c.name}`}
            placeholder={`Tulis ke ${c.name}`}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !phone && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <button className="btn" disabled={busy} aria-label="Kirim">
            <Icon name="send" />
            <span>Kirim</span>
          </button>
        </div>
      </form>
    </section>
  );
};

/** Private messages between one teacher and one student. */
export const DirectMessages: FC<{ base: string }> = ({ base }) => {
  const { me } = useRoom();
  const router = useRouter();
  const phone = usePhone();
  const chosen = useSearchParams().get('dengan');
  const { data, error } = useView('contacts', {}, 8000);
  const [query, setQuery] = useState('');
  const contacts = data?.contacts ?? [];
  const q = query.toLowerCase().trim();
  const found = contacts.filter((c) => !q || `${c.name} ${c.classes.join(' ')}`.toLowerCase().includes(q));
  const [list, room] = useRowsThatFit(76);
  const [rows, pager] = usePages(found, room);
  const student = me.role === 'student' || base === '/pesan';
  const active = contacts.find((c) => c.id === chosen) ?? (phone || chosen ? undefined : (contacts.find((c) => c.at) ?? (contacts.length === 1 ? contacts[0] : undefined)));
  const unread = contacts.reduce((n, c) => n + c.unread, 0);
  return (
    <Page title="Pesan" scene="messages" className={`psn1 ${active ? 'psb' : ''}`}>
      <Head title="Pesan" end={contacts.length > 5 && <SearchBox value={query} onChange={setQuery} label={student ? 'Cari guru' : 'Cari siswa atau kelas'} />}>
        {unread ? `${unread} pesan belum kamu baca.` : student ? 'Tanya gurumu langsung, tanpa terlihat teman sekelas.' : 'Bicara langsung dengan satu siswa, tanpa terlihat teman sekelasnya.'}
      </Head>
      {!data ? (
        <p className="p" role="status">
          {error ? 'Pesannya belum bisa dibuka. Aku coba lagi sebentar.' : 'Membuka pesan'}
        </p>
      ) : !contacts.length ? (
        <Empty board={text('Halo')} color="biru" title={student ? 'Belum ada guru yang bisa kamu hubungi.' : 'Belum ada siswa yang bisa kamu hubungi.'}>
          {student ? 'Setelah bergabung ke kelas, gurunya muncul di sini.' : 'Siswa yang masuk ke kelasmu muncul di sini.'}
        </Empty>
      ) : (
        <div className="obw psw" style={tint('biru')}>
          <nav className="psl" aria-label="Percakapan">
            <div ref={list}>
            {rows.map((c) => (
              <button key={c.id} type="button" className={c.unread ? 'br' : ''} aria-current={active?.id === c.id ? 'true' : undefined} onClick={() => router.push(`${base}?dengan=${c.id}`, { scroll: false })}>
                <Avatar name={c.name} photo={c.photo} teacher={c.role !== 'student'} />
                <span>
                  <b>{c.name}</b>
                  <small>{c.last ? `${c.lastMine ? 'Kamu: ' : ''}${c.last}` : c.classes.join(', ')}</small>
                </span>
                <em>
                  {c.at && ago(c.at)}
                  {c.unread > 0 && <b aria-label={`${c.unread} belum dibaca`}>{c.unread}</b>}
                </em>
              </button>
            ))}
            {!rows.length && <p className="p">Tidak ada yang cocok dengan “{query}”.</p>}
            </div>
            {pager}
          </nav>
          {active ? (
            <Thread key={active.id} contact={active} onBack={() => router.push(base)} />
          ) : (
            <section className="obp psk">
              <Board spec={text('Halo')} color="biru" cell={[9, 6]} />
              <p className="p">{chosen ? 'Orang ini tidak ada di kelasmu.' : `Pilih ${student ? 'guru' : 'siswa'} di samping untuk mulai menulis.`}</p>
            </section>
          )}
        </div>
      )}
    </Page>
  );
};
