'use client';

import Link from 'next/link';
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Board } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { activeClasses } from '../lookup';
import { SectionBody, sectionNames } from '../reader/Section';
import { usePagesOf, useSwipe } from '../reader/pages';
import { Page } from '../shell/Page';
import type { Material, MaterialDetail } from '../types';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { Filter, Head, MaterialTile, SearchBox, coverOf, materialColor, saveFile, usePages } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Shelves } from '../ui/Shelves';
import { Line } from '../ui/rich';
import { shelves } from '../student/Materials';
import { materialFile, readMaterials } from './files';
import { ClassPicker } from './forms';
import { materialsHome } from './MaterialForm';

export const TeacherMaterials: FC = () => {
  const room = useRoom();
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState('');
  const mine = new Set(activeClasses(room).flatMap((k) => k.materialIds));
  const { names, of } = shelves(room.materials);
  const q = query.trim().toLowerCase();
  const found = room.materials.filter((m) => (!shelf || of(m) === shelf) && (!q || `${m.title} ${m.topic} ${m.module} ${m.subject}`.toLowerCase().includes(q))).sort((a, b) => Number(b.status === 'draft') - Number(a.status === 'draft'));
  const drafts = room.materials.filter((m) => m.status === 'draft').length;
  const used = (m: Material) => activeClasses(room).filter((k) => k.materialIds.includes(m.id)).length;
  const published = room.materials.length - drafts;
  return (
    <Page title="Materi" scene="teacherMaterials">
      <Head
        title="Materi"
        action={
          <Link className="btn sbl" href="/teacher/materials/tulis">
            <Icon name="add" />
            <span>Buat</span>
          </Link>
        }
        end={
          <>
            <button type="button" className="lk imp" onClick={() => open(<MaterialFiles />, 'sdg')}>
              <Icon name="upload" />
              Impor dari berkas
            </button>
            <SearchBox value={query} onChange={setQuery} label="Cari materi" />
          </>
        }
      >
        {mine.size ? `${published} materi terbit${drafts ? `, ${drafts} masih draf` : ''}.` : `${published} materi siap pakai. Bagikan langsung, atau ubah dulu sesuai caramu mengajar.`}
      </Head>
      {names.length > 1 && <Filter value={shelf} onChange={setShelf} options={[['', 'Semua'], ...names.map((n) => [n, n] as const)]} />}
      <Shelves
        key={shelf}
        groups={names.length > 1 ? names.map((n): [string, Material[]] => [n, found.filter((m) => of(m) === n)]).filter(([, items]) => items.length) : found.length ? [['', found]] : []}
        about={(items) => `${items.length} materi`}
        onMore={shelf || q || names.length < 2 ? undefined : setShelf}
        tile={(m) => (
          <MaterialTile
            material={m}
            fill={m.status === 'draft' ? 0 : 1}
            caption={m.status === 'draft' ? 'Draf, belum terlihat siswa' : used(m) ? `Dipakai ${used(m)} kelas` : `${m.minutes} menit`}
            onClick={() => open(<MaterialPeek id={m.id} />, 'lbr')}
          />
        )}
      />
      {!found.length && <p className="p">{q ? `Tidak ada materi dengan kata “${query}”.` : 'Belum ada materi. Tekan Buat untuk menulis yang pertama.'}</p>}
    </Page>
  );
};

/** What is inside, and everything a teacher can do with it. */
export const MaterialPeek: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const { data, error } = useView('material', { id }, 0);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const m = room.materials.find((x) => x.id === id);
  if (!m) return null;
  const admin = room.me.role === 'admin';
  const own = m.mine || admin;
  const classes = activeClasses(room).filter((k) => k.materialIds.includes(id));
  const draft = m.status === 'draft';
  const setStatus = async (status: Material['status']) => {
    if (!data) return;
    const saved = await act('material.save', {
      id,
      topicId: m.topicId,
      title: m.title,
      summary: m.summary,
      cover: m.cover,
      color: m.color,
      minutes: m.minutes,
      status,
      objectives: data.objectives,
      prerequisites: data.prerequisites,
      sections: data.sections.map(({ id: section, title, blocks }) => ({ id: section, title, blocks })),
    });
    if (!saved) return;
    if (status === 'draft') {
      close();
      toast('Jadi draf. Siswa tidak melihatnya lagi.');
    } else if (admin) toast('Terbit. Guru bisa membagikannya ke kelas.');
    else open(<ShareMaterial id={id} fresh />, 'sdg');
  };
  const remove = () =>
    open(
      <Ask
        title="Hapus materi ini?"
        confirm="Hapus materi"
        danger
        onConfirm={async () => {
          if (!(await act('material.remove', { id }))) return;
          close();
          toast('Materi dihapus.');
        }}
      >
        <p>{classes.length ? `Materinya juga hilang dari ${classes.map((k) => k.name).join(', ')}.` : 'Belum ada kelas yang memakainya.'}</p>
      </Ask>,
      'kcl'
    );
  const color = materialColor(m);
  return (
    <div className="plih" style={tint(color)}>
      <aside>
        <div className="pl-sampul">
          <Board spec={coverOf(m)} color={color} cell={[7, 5]} />
        </div>
        <div className="pl-ket">
          <h2 id="sheet-title" tabIndex={-1} className={m.title.length > 34 ? 'pj' : ''}>
            <Line>{m.title}</Line>
          </h2>
          <p>
            {m.topic && m.topic !== m.title ? `${m.subject}, ${m.topic}` : m.subject}. {m.minutes} menit membaca.
          </p>
          <p>
            {draft ? 'Masih draf, siswa belum melihatnya.' : classes.length ? `Dipakai di ${classes.map((k) => k.name).join(', ')}.` : 'Belum dibagikan ke kelas.'}
            {!m.mine && ` Ditulis ${m.author}.`}
          </p>
        </div>
        <div ref={setSlot} />
      </aside>
      <button type="button" className="bul pl-tutup" onClick={close} aria-label="Tutup">
        <Icon name="close" />
      </button>
      {data?.sections.length ? (
        <PeekPages key={id} material={m} data={data} color={color} slot={slot} />
      ) : (
        <p className="pl-isi pl-kosong" role="status">
          {error ? 'Isinya belum bisa dibuka. Coba lagi sebentar.' : data ? 'Belum ada isinya. Tekan Ubah untuk mulai menulis.' : 'Mengambil isinya.'}
        </p>
      )}
      <footer>
        {draft
          ? own && (
              <button type="button" className="btn" disabled={busy || !data} onClick={() => void setStatus('published')}>
                Terbitkan
              </button>
            )
          : !admin && (
              <button type="button" className="btn" onClick={() => open(<ShareMaterial id={id} />, 'sdg')}>
                Bagikan ke kelas
              </button>
            )}
        <Link className={admin && !draft ? 'btn' : 'btn l'} href={`${materialsHome(room.me.role)}/tulis?${own ? 'id' : 'salin'}=${id}`} onClick={close}>
          {own ? 'Ubah' : 'Salin dan ubah'}
        </Link>
        <div>
          {!admin && (
            <Link className="lk" href={`/materi/${id}`} onClick={close}>
              Baca
            </Link>
          )}
          {own && !draft && (
            <button type="button" className="lk" disabled={busy || !data} onClick={() => void setStatus('draft')}>
              Jadikan draf
            </button>
          )}
          {data && (
            <button type="button" className="lk" onClick={() => saveFile(`${m.title}.json`, JSON.stringify(materialFile(m, data), null, 2), 'application/json')}>
              Unduh
            </button>
          )}
          {own && (
            <button type="button" className="lk" onClick={remove}>
              Hapus
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};

/** The same pages a student turns, one column wide, with the parts listed beside them. */
const PeekPages: FC<{ material: Material; data: MaterialDetail; color: string; slot: HTMLElement | null }> = ({ material: m, data, color, slot }) => {
  const frame = useRef<HTMLDivElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const { page, pages, from, ready, go, goSection } = usePagesOf(frame, flow, 0, m.id);
  const now = Math.max(
    0,
    from.findLastIndex((x) => x <= page)
  );
  const names = useMemo(() => sectionNames(data), [data]);
  const turn = useCallback((by: number) => go(page + by), [go, page]);
  useSwipe(frame, turn);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input, textarea, select, [role=radiogroup], iframe')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [turn]);
  return (
    <>
      {slot && names.length > 1 && createPortal(<PeekParts key={Math.floor(now / 5)} names={names} now={now} onPick={goSection} />, slot)}
      <div className="pl-atas">
        <p>
          <Line>{from[now] === page ? '' : names[now]}</Line>
        </p>
        {pages > 1 && (
          <div className="pgr">
            <button type="button" aria-label="Halaman sebelumnya" disabled={!page} onClick={() => turn(-1)}>
              <Icon name="left" />
            </button>
            <span aria-live="polite">
              {page + 1} dari {pages}
            </span>
            <button type="button" aria-label="Halaman berikutnya" disabled={page >= pages - 1} onClick={() => turn(1)}>
              <Icon name="right" />
            </button>
          </div>
        )}
      </div>
      <div className="pl-isi" ref={frame}>
        <div className={`bk-alir ${ready ? 'siap' : ''}`} ref={flow}>
          {data.sections.map((s, i) => (
            <article key={s.id} className="bk-bab">
              <SectionBody section={s} material={m} first={!i} color={color} />
            </article>
          ))}
        </div>
      </div>
    </>
  );
};
const PeekParts: FC<{ names: string[]; now: number; onPick: (i: number) => void }> = ({ names, now, onPick }) => {
  const [shown, pager] = usePages(
    names.map((name, i) => ({ name, i })),
    5,
    Math.floor(now / 5)
  );
  return (
    <nav className="pl-bab" aria-label="Bagian materi">
      <ol>
        {shown.map(({ name, i }) => (
          <li key={i}>
            <button type="button" aria-current={i === now ? 'true' : undefined} onClick={() => onPick(i)}>
              <span>{i + 1}</span>
              <b>
                <Line>{name}</Line>
              </b>
            </button>
          </li>
        ))}
      </ol>
      {pager}
    </nav>
  );
};

export const ShareMaterial: FC<{ id: string; fresh?: boolean }> = ({ id, fresh }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const classes = activeClasses(room);
  const [picked, setPicked] = useState(() => classes.filter((k) => k.materialIds.includes(id)).map((k) => k.id));
  const old = room.classes.filter((k) => k.archived && k.materialIds.includes(id)).map((k) => k.id);
  if (!classes.length)
    return (
      <SheetFrame title={fresh ? 'Materinya sudah terbit' : 'Bagikan ke kelas'}>
        <p>Buat kelasnya dulu. Setelah itu materi ini bisa dibagikan ke sana.</p>
      </SheetFrame>
    );
  return (
    <SheetFrame
      title={fresh ? 'Materinya sudah terbit' : 'Bagikan ke kelas'}
      footer={
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            if (!(await act('class.share', { materialId: id, classIds: [...picked, ...old] }))) return;
            close();
            toast(
              picked.length
                ? `Ada di ${classes
                    .filter((k) => picked.includes(k.id))
                    .map((k) => k.name)
                    .join(', ')}.`
                : 'Tidak dibagikan ke kelas mana pun.'
            );
          }}
        >
          Simpan
        </button>
      }
    >
      <ClassPicker value={picked} onChange={setPicked} label="Kelas yang bisa membacanya" />
    </SheetFrame>
  );
};

const MaterialFiles: FC = () => {
  const { topics } = useRoom();
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const read = async (files: FileList | null) => {
    const items: Array<Record<string, unknown>> = [];
    for (const file of Array.from(files ?? [])) {
      const found = readMaterials(file.name, await file.text(), topics);
      if (!found) return toast(`${file.name} tidak bisa dibaca. Pakai berkas .json dari AKURAT atau .md.`);
      items.push(...found);
    }
    if (!items.length) return;
    const done = await act('material.import', { items });
    if (!done) return;
    close();
    toast(`${done.added} materi masuk sebagai draf. Periksa dulu, lalu terbitkan.`);
  };
  const example = {
    format: 'akurat-material-v1',
    title: 'Judul materi',
    description: 'Satu kalimat tentang isinya',
    topic: 'Stoikiometri',
    estimatedTime: 30,
    learningObjectives: ['Siswa bisa menghitung mol'],
    prerequisites: [],
    content: '## Bagian pertama\n\nIsi materi di sini.\n\n$$n = \\frac{m}{M}$$\n\n## Bagian kedua\n\n```youtube\nVIDEO_ID\n```',
  };
  return (
    <SheetFrame title="Impor materi">
      <div className="spl2">
        <input className="sr" type="file" id="m-file" multiple accept=".json,.md,.markdown,.txt" disabled={busy} onChange={(e) => void read(e.target.files)} />
        <label htmlFor="m-file">
          <Icon name="upload" />
          <span>
            <b>{busy ? 'Memasukkan materi' : 'Pilih berkas materi'}</b>
            <small>Berkas .json dari AKURAT atau .md. Masuknya sebagai draf.</small>
          </span>
        </label>
      </div>
      <div className="br2 mt">
        <button type="button" className="btn l" onClick={() => saveFile('contoh materi.json', JSON.stringify(example, null, 2), 'application/json')}>
          <Icon name="download" />
          Unduh contoh berkas
        </button>
      </div>
    </SheetFrame>
  );
};
