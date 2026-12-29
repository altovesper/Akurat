'use client';

import Link from 'next/link';
import { FC, FormEvent, Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Board, text } from '../board/Board';
import { reducedMotion } from '../board/engine';
import { tint } from '../board/palette';
import { refreshRoom, useAct, useRoom, useView } from '../data';
import { examUntil, phase } from '../lookup';
import { clock, dayInside, dayKey, dayLabel, whenInside } from '../time';
import type { Block, ChatMessage, Klass } from '../types';
import { Icon, type IconName } from '../ui/icons';
import { Avatar, Filter, classColor, materialColor, usePhone } from '../ui/kit';
import { Line, Media } from '../ui/rich';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { Writer } from '../ui/Writer';

/** A material, assignment or exam mentioned in the chat. Where it leads depends on who opens it. */
const Mention: FC<{ message: ChatMessage; teaching: boolean; color: string }> = ({ message: x, teaching, color }) => {
  const { materials, assignments, exams } = useRoom();
  const m = materials.find((y) => y.id === x.materialId);
  const a = assignments.find((y) => y.id === x.assignmentId);
  const e = exams.find((y) => y.id === x.examId);
  if (m)
    return (
      <Link className="obk" href={`/materi/${m.id}`} style={tint(materialColor(m))}>
        <Icon name="material" />
        <span>
          <b><Line>{m.title}</Line></b>
          <small>Materi, {m.minutes} menit</small>
        </span>
      </Link>
    );
  if (a)
    return (
      <Link className="obk" href={teaching ? `/teacher/nilai/${a.id}` : `/kelas/${a.classId}?tugas=${a.id}`} style={tint(color)}>
        <Icon name="task" />
        <span>
          <b><Line>{a.title}</Line></b>
          <small>Tugas{a.dueAt ? `, ${whenInside(a.dueAt)}` : ''}</small>
        </span>
      </Link>
    );
  if (e)
    return (
      <Link className="obk" href={teaching ? `/teacher/ujian/${e.id}` : '/ujian'} style={tint(color)}>
        <Icon name="exam" />
        <span>
          <b><Line>{e.title}</Line></b>
          <small>{phase(e) === 'open' ? examUntil(e) : phase(e) === 'soon' ? `Mulai ${whenInside(e.opensAt!)}` : 'Sudah ditutup'}</small>
        </span>
      </Link>
    );
  return null;
};

interface Action {
  icon: IconName;
  name: string;
  on?: boolean;
  run: () => void;
}
/** Buttons beside a message. A phone has no room for three, so they move into a sheet. */
const MessageActions: FC<{ who: string; title: ReactNode; actions: Array<Action | false> }> = ({ who, title, actions }) => {
  const phone = usePhone();
  const { open, close } = useSheet();
  const list = actions.filter((x): x is Action => !!x);
  if (phone && list.length > 1)
    return (
      <div className="oba">
        <button
          type="button"
          className="bul"
          aria-label={`Pilihan untuk pesan ${who}`}
          onClick={() =>
            open(
              <SheetFrame title="Pesan ini">
                <p className="obq">{title}</p>
                <div className="pla">
                  {list.map((x) => (
                    <button
                      key={x.name}
                      type="button"
                      onClick={() => {
                        close();
                        x.run();
                      }}>
                      <Icon name={x.icon} />
                      {x.name}
                    </button>
                  ))}
                </div>
              </SheetFrame>,
              'kcl',
            )
          }>
          <Icon name="more" />
        </button>
      </div>
    );
  return (
    <div className="oba">
      {list.map((x) => (
        <button key={x.name} type="button" className="bul" aria-pressed={x.on} aria-label={`${x.name}, ${who}`} onClick={x.run}>
          <Icon name={x.icon} />
        </button>
      ))}
    </div>
  );
};

export const ClassChat: FC<{ klass: Klass }> = ({ klass: k }) => {
  const room = useRoom();
  const teaching = usePathname().startsWith('/teacher');
  const phone = usePhone();
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const [size, setSize] = useState(60);
  const { data, error, mutate } = useView('chat', { classId: k.id, size }, 4000);
  const [shown, setShown] = useState<ChatMessage[] | null>(null);
  const [body, setBody] = useState('');
  const [media, setMedia] = useState<Block[]>([]);
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [mode, setMode] = useState<'chat' | 'announce'>('chat');
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const getField = useCallback(() => field.current, []);
  const atEnd = useRef(true);
  const color = classColor(k);

  useEffect(() => {
    if (data) setShown(data.messages);
  }, [data]);
  const count = shown?.length ?? 0;
  useLayoutEffect(() => {
    if (atEnd.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count]);
  // Opening the chat marks it as read, so the badge on the class goes away.
  useEffect(() => {
    if (count && k.unread) void refreshRoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const jump = (id: string) => {
    const node = document.getElementById(`m-${id}`);
    if (!node) return toast('Pesan itu sudah lama. Buka pesan sebelumnya dulu.');
    node.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    setLit(id);
    setTimeout(() => setLit(null), 1600);
  };
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (!body.trim() && !media.length) {
      field.current?.focus();
      return toast('Tulis pesannya dulu.');
    }
    atEnd.current = true;
    const sent = mode === 'announce' ? await act('chat.announce', { classId: k.id, body }, { refresh: false }) : await act('chat.send', { classId: k.id, body, media, replyTo: reply?.id }, { refresh: false });
    if (!sent) return;
    if (mode === 'announce') toast('Pengumuman terkirim dan disematkan. Semua siswa dikabari.');
    setBody('');
    setMedia([]);
    setReply(null);
    setMode('chat');
    await mutate();
    field.current?.focus({ preventScroll: true });
  };
  const change = async (work: Promise<unknown>, done: string) => {
    if (!(await work)) return;
    await mutate();
    toast(done);
  };
  const quote = (x: ChatMessage) => (
    <>
      <b>{x.senderId === room.me.id ? 'Kamu' : x.name}</b> {(x.body || 'Gambar').slice(0, 90)}
    </>
  );
  const messages = shown ?? [];
  const pinned = messages.filter((x) => x.pinned).reverse();
  const people = Array.from(new Map(messages.filter((x) => !x.teacher).map((x) => [x.senderId, x])).values());
  const faces = phone ? 7 : 11;

  return (
    <div className="obw" style={tint(color)}>
      <section className="obp" aria-label={`Obrolan ${k.subject}`}>
        <div
          className="obr"
          ref={log}
          tabIndex={0}
          role="log"
          onScroll={(e) => {
            const n = e.currentTarget;
            atEnd.current = n.scrollHeight - n.scrollTop - n.clientHeight < 80;
          }}>
          {data?.more && (
            <button type="button" className="lk obl0" onClick={() => setSize(size + 100)}>
              Pesan sebelumnya
            </button>
          )}
          {!shown && <p className="p">{error ? 'Obrolannya belum bisa dibuka. Aku coba lagi sebentar.' : 'Membuka obrolan'}</p>}
          {messages.map((x, i) => {
            const before = messages[i - 1];
            const newDay = !before || dayKey(before.at) !== dayKey(x.at);
            const same = !newDay && before.senderId === x.senderId && !x.replyTo && new Date(x.at).getTime() - new Date(before.at).getTime() < 10 * 60_000;
            const mine = x.senderId === room.me.id;
            const origin = x.replyTo ? messages.find((y) => y.id === x.replyTo) : undefined;
            return (
              <Fragment key={x.id}>
                {newDay && (
                  <p className="obd">
                    <span>{dayLabel(dayKey(x.at))}</span>
                  </p>
                )}
                <div id={`m-${x.id}`} className={`ob ${mine ? 's' : ''} ${x.teacher ? 'gr' : ''} ${same ? 'sb' : ''} ${lit === x.id ? 'sor' : ''}`}>
                  {!mine && (same ? <i className="ava ks" /> : <Avatar name={x.name} photo={x.photo} teacher={x.teacher} color={x.teacher ? color : undefined} />)}
                  <div className="obi">
                    {!same && (
                      <p className="obn">
                        <b>{mine ? 'Kamu' : x.name}</b>
                        {x.teacher && !mine && <span>Guru</span>}
                        <time dateTime={x.at}>{clock(x.at)}</time>
                      </p>
                    )}
                    <div className="obb">
                      {origin && (
                        <button type="button" className="obq" onClick={() => jump(origin.id)}>
                          {quote(origin)}
                        </button>
                      )}
                      {x.body && (
                        <p>
                          <Line>{x.body}</Line>
                        </p>
                      )}
                      <Media blocks={x.media} />
                      <Mention message={x} teaching={teaching} color={color} />
                    </div>
                  </div>
                  <MessageActions
                    who={`${x.name}, ${clock(x.at)}`}
                    title={quote(x)}
                    actions={[
                      !k.archived && {
                        icon: 'reply',
                        name: 'Balas',
                        run: () => {
                          setReply(x);
                          setMode('chat');
                          field.current?.focus();
                        },
                      },
                      teaching && {
                        icon: 'pin',
                        name: x.pinned ? 'Lepas sematan' : 'Sematkan',
                        on: x.pinned,
                        run: () => void change(act('chat.pin', { id: x.id }, { refresh: false }), x.pinned ? 'Sematannya dilepas.' : 'Disematkan. Semua siswa melihatnya.'),
                      },
                      (mine || teaching) && {
                        icon: 'trash',
                        name: 'Hapus',
                        run: () =>
                          open(
                            <Ask
                              title="Hapus pesan ini?"
                              confirm="Hapus pesan"
                              danger
                              onConfirm={async () => {
                                await change(act('chat.remove', { id: x.id }, { refresh: false }), 'Pesannya dihapus.');
                                close();
                              }}>
                              <p>Pesan hilang untuk semua orang di kelas ini.</p>
                              <p className="obq">{quote(x)}</p>
                            </Ask>,
                            'kcl',
                          ),
                      },
                    ]}
                  />
                </div>
              </Fragment>
            );
          })}
          {shown && !messages.length && (
            <div className="obz">
              <Board spec={text('Halo')} color={color} cell={[8, 6]} />
              <h3>Belum ada yang menulis di kelas ini.</h3>
              <p className="p">{teaching ? 'Sapa siswamu, atau tulis yang perlu mereka siapkan.' : 'Mulai dengan satu pertanyaan. Guru dan teman sekelasmu melihatnya.'}</p>
            </div>
          )}
        </div>
        {k.archived ? (
          <p className="p obt0">Kelas ini sudah selesai, jadi obrolannya hanya bisa dibaca.</p>
        ) : (
          <form className="obf" onSubmit={submit}>
            {reply && (
              <p className="obq bl">
                <span>{quote(reply)}</span>
                <button type="button" className="bul" aria-label="Batal membalas" onClick={() => setReply(null)}>
                  <Icon name="close" />
                </button>
              </p>
            )}
            {teaching && <Filter<'chat' | 'announce'> label="Jenis pesan" value={mode} onChange={setMode} options={[['chat', 'Pesan'], ['announce', 'Pengumuman']]} />}
            <div className="kirim">
              <textarea
                ref={field}
                rows={1}
                maxLength={4000}
                aria-label="Tulis pesan"
                placeholder={mode === 'announce' ? 'Tulis pengumuman, semua siswa dikabari' : `Tulis ke ${k.subject} ${k.name}`}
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
            {mode === 'chat' && <Writer tools={['formula', 'image', 'link']} media={media} onMedia={setMedia} field={getField} max={4} />}
          </form>
        )}
      </section>
      <aside className="oba2">
        {pinned.length > 0 && <h2>Disematkan {teaching ? 'olehmu' : 'guru'}</h2>}
        {pinned.slice(0, 4).map((x) => (
          <div key={x.id} className="obs">
            <button type="button" onClick={() => jump(x.id)}>
              <b>
                <Line>{x.body || 'Gambar'}</Line>
              </b>
              <small>
                {x.name}, {dayInside(dayKey(x.at))} {clock(x.at)}
              </small>
            </button>
            <Mention message={x} teaching={teaching} color={color} />
          </div>
        ))}
        <h2>Di kelas ini</h2>
        <div className="obm">
          <Avatar name={k.teacher.name} photo={k.teacher.photo} teacher color={color} />
          <span>
            <b>{k.teacher.name}</b>
            <small>Guru {k.subject}</small>
          </span>
        </div>
        {k.students ? (
          <>
            {people.length > 0 && (
              <div className="obt2">
                {people.slice(0, faces).map((x) => (
                  <span key={x.senderId} title={x.name}>
                    <Avatar name={x.name} photo={x.photo} />
                  </span>
                ))}
                {k.students > Math.min(faces, people.length) && <span className="obj">{k.students - Math.min(faces, people.length)}</span>}
              </div>
            )}
            <p className="p">{k.students} siswa bisa membaca obrolan ini.</p>
          </>
        ) : (
          <p className="p">Belum ada siswa yang bergabung.</p>
        )}
      </aside>
    </div>
  );
};
