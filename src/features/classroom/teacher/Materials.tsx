'use client';

import Link from 'next/link';
import { FC, useState } from 'react';
import { Board } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { sectionTitle, withoutHeading } from '../headings';
import { activeClasses } from '../lookup';
import { Page } from '../shell/Page';
import type { Material } from '../types';
import { Ask, SheetFrame, useSheet } from '../ui/Sheet';
import { Filter, Head, MaterialTile, SearchBox, coverOf, materialColor, saveFile } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Line, Markdown, Media, Prose } from '../ui/rich';
import { groupBy, shelves } from '../student/Materials';
import { materialFile, readMaterials } from './files';
import { ClassPicker } from './forms';

export const TeacherMaterials: FC = () => {
  const room = useRoom();
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState('');
  const [size, setSize] = useState(8);
  const mine = new Set(activeClasses(room).flatMap((k) => k.materialIds));
  const { names, of } = shelves(room.materials);
  const q = query.trim().toLowerCase();
  const found = room.materials.filter((m) => (!shelf || of(m) === shelf) && (!q || `${m.title} ${m.topic} ${m.module} ${m.subject}`.toLowerCase().includes(q)));
  const groups = groupBy<Material>(found, (m) => m.topic);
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
        end={<SearchBox value={query} onChange={setQuery} label="Cari materi" />}>
        {mine.size ? `${published} materi terbit${drafts ? `, ${drafts} masih draf` : ''}.` : `${published} materi siap pakai. Bagikan langsung, atau ubah dulu sesuai caramu mengajar.`}
      </Head>
      <div className="asl">
        {names.length > 1 && (
          <Filter
            value={shelf}
            onChange={(v) => {
              setShelf(v);
              setSize(8);
            }}
            options={[['', 'Semua'], ...names.map((n) => [n, n] as const)]}
          />
        )}
        <button type="button" className="lk" onClick={() => open(<MaterialFiles />, 'sdg')}>
          <Icon name="upload" />
          Impor dari berkas
        </button>
      </div>
      <div id="dnd">
        {groups.slice(0, size).map(([topic, list]) => (
          <section key={topic} className="grp" style={{ '--n': list.length } as React.CSSProperties}>
            <div className="top2">
              <h2>{topic}</h2>
              <p className="p">{list[0].module}</p>
            </div>
            <div className="dinding">
              {list.map((m) => (
                <MaterialTile key={m.id} material={m} fill={m.status === 'draft' ? 0 : 1} caption={m.status === 'draft' ? 'Draf, belum terlihat siswa' : used(m) ? `Dipakai ${used(m)} kelas` : `${m.minutes} menit`} onClick={() => open(<MaterialPeek id={m.id} />, 'lbr2')} />
              ))}
            </div>
          </section>
        ))}
        {groups.length > size && (
          <div className="tlb">
            <button type="button" className="btn l" onClick={() => setSize(size + 8)}>
              Tampilkan {groups.length - size} topik lagi
            </button>
          </div>
        )}
        {!groups.length && <p className="p">{q ? `Tidak ada materi dengan kata “${query}”.` : 'Belum ada materi. Tekan Buat untuk menulis yang pertama.'}</p>}
      </div>
    </Page>
  );
};

/** What is inside, and everything a teacher can do with it. */
export const MaterialPeek: FC<{ id: string }> = ({ id }) => {
  const room = useRoom();
  const { act, busy } = useAct();
  const { open, close, toast } = useSheet();
  const { data, error } = useView('material', { id }, 0);
  const m = room.materials.find((x) => x.id === id);
  if (!m) return null;
  const own = m.mine || room.me.role === 'admin';
  const classes = activeClasses(room).filter((k) => k.materialIds.includes(id));
  const draft = m.status === 'draft';
  const setStatus = async (status: Material['status']) => {
    if (!data) return;
    const saved = await act('material.save', {
      id, topicId: m.topicId, title: m.title, summary: m.summary, cover: m.cover, color: m.color, minutes: m.minutes, status, objectives: data.objectives, prerequisites: data.prerequisites, sections: data.sections.map(({ id: section, title, blocks }) => ({ id: section, title, blocks })),
    });
    if (!saved) return;
    if (status === 'draft') {
      close();
      toast('Jadi draf. Siswa tidak melihatnya lagi.');
    } else open(<ShareMaterial id={id} fresh />, 'sdg');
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
        }}>
        <p>{classes.length ? `Materinya juga hilang dari ${classes.map((k) => k.name).join(', ')}.` : 'Belum ada kelas yang memakainya.'}</p>
      </Ask>,
      'kcl',
    );
  return (
    <SheetFrame
      title={<Line>{m.title}</Line>}
      footer={
        <div className="br2">
          {draft ? (
            own && (
              <button type="button" className="btn" disabled={busy || !data} onClick={() => void setStatus('published')}>
                Terbitkan
              </button>
            )
          ) : (
            <button type="button" className="btn" onClick={() => open(<ShareMaterial id={id} />, 'sdg')}>
              Bagikan ke kelas
            </button>
          )}
          <Link className="btn l" href={`/teacher/materials/tulis?${own ? 'id' : 'salin'}=${id}`} onClick={close}>
            {own ? 'Ubah' : 'Salin dan ubah'}
          </Link>
          <Link className="btn l" href={`/materi/${id}`} onClick={close}>
            Baca
          </Link>
          {own && !draft && (
            <button type="button" className="btn l" disabled={busy || !data} onClick={() => void setStatus('draft')}>
              Jadikan draf
            </button>
          )}
          {data && (
            <button type="button" className="btn l" onClick={() => saveFile(`${m.title}.json`, JSON.stringify(materialFile(m, data), null, 2), 'application/json')}>
              Unduh berkas
            </button>
          )}
          {own && (
            <button type="button" className="btn l" onClick={remove}>
              Hapus
            </button>
          )}
        </div>
      }>
      <div className="klp" style={tint(materialColor(m))}>
        <Board spec={coverOf(m)} color={materialColor(m)} cell={[8, 6]} />
      </div>
      <p className="p">
        {m.subject}, {m.topic}. {draft ? 'Masih draf.' : classes.length ? `Dipakai di ${classes.map((k) => k.name).join(', ')}.` : 'Belum dibagikan ke kelas.'} {!m.mine && `Ditulis ${m.author}.`}
      </p>
      {data ? (
        <ol className="lsm">
          {data.sections.map((s) => (
            <li key={s.id}>
              {sectionTitle(s.title) && s.title !== m.title && <b>{s.title}</b>}
              {s.blocks.map((b, i) => (b.type === 'text' ? <Prose key={i} text={b.text} /> : b.type === 'markdown' ? <Markdown key={i} text={withoutHeading(b.text, s.title, m.title)} /> : b.type === 'question' ? <p key={i} className="p">Pertanyaan: {b.stem}</p> : b.type === 'board' ? null : <Media key={i} blocks={[b]} />))}
            </li>
          ))}
        </ol>
      ) : (
        <p className="p" role="status">
          {error ? 'Isinya belum bisa dibuka. Coba lagi sebentar.' : 'Mengambil isinya.'}
        </p>
      )}
    </SheetFrame>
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
            toast(picked.length ? `Ada di ${classes.filter((k) => picked.includes(k.id)).map((k) => k.name).join(', ')}.` : 'Tidak dibagikan ke kelas mana pun.');
          }}>
          Simpan
        </button>
      }>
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
    format: 'akurat-material-v1', title: 'Judul materi', description: 'Satu kalimat tentang isinya', topic: 'Stoikiometri', estimatedTime: 30, learningObjectives: ['Siswa bisa menghitung mol'], prerequisites: [],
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
