'use client';

import { FC, useState } from 'react';
import { readQuestionFile, UnreadableFile, wordTemplate, type FileRow } from '@/lib/question-file';
import { workbook } from '@/lib/sheet-file';
import { useUpload } from '../data';
import { isExample, sameStem, type Ready, type Sent } from '../teacher/question-rows';
import { Icon } from './icons';
import { downloadCsv } from './kit';
import { Line } from './rich';
import { SheetFrame, useSheet } from './Sheet';

const HELP = [
  'Satu tabel untuk satu soal. Tulis isinya di kolom kanan, dan biarkan nama di kolom kiri.',
  'Gambar, tabel, dan persamaan boleh ditempel langsung di kolom kanan. Video dan tautan cukup alamatnya.',
  'Untuk menambah soal, salin satu tabel utuh lalu tempel di bawahnya. Soal yang diawali "Contoh:" tidak ikut disimpan.',
];
const download = (name: string, bytes: Uint8Array, type: string) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: `application/vnd.openxmlformats-officedocument.${type}` }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};
const SIZE = 5;

interface QuestionImportProps {
  /** The name of the template file, such as "Templat soal Exam". */
  name: string;
  columns: string[];
  lists: Array<{ column: number; values: string[] }>;
  examples: Array<Record<string, string>>;
  read: (row: FileRow) => Ready;
  /** Texts of the questions that are already there. */
  known: string[];
  /** Saves some questions, all of them or none. */
  save: (items: Array<Record<string, unknown>>) => Promise<boolean>;
  onDone: () => void;
  /** Another kind of file this place still accepts. */
  other?: { accept: string; test: RegExp; read: (file: File) => void };
}
/** Questions from Excel, Word or CSV: a template to fill in, then a look at what was read before anything is saved. */
export const QuestionImport: FC<QuestionImportProps> = ({ name, columns, lists, examples, read, known, save, onDone, other }) => {
  const { close, toast } = useSheet();
  const upload = useUpload();
  const [found, setFound] = useState<Ready[] | null>(null);
  const [file, setFile] = useState('');
  const [again, setAgain] = useState(0);
  const [page, setPage] = useState(0);
  const [work, setWork] = useState('');
  const [problem, setProblem] = useState('');

  const pick = async (files: FileList | null) => {
    const one = files?.[0];
    if (!one) return;
    if (other?.test.test(one.name)) return other.read(one);
    setProblem('');
    setWork('Membaca berkas');
    try {
      const rows = (await readQuestionFile(one, columns[0])).filter((r) => !isExample(r));
      const seen = new Set(known.map(sameStem));
      const fresh = rows.map(read).filter((q) => !seen.has(sameStem(q.stem)) && !!seen.add(sameStem(q.stem)));
      if (!rows.length) setProblem('Belum ada soal di berkas ini. Baris contoh tidak ikut dihitung.');
      else {
        setAgain(rows.length - fresh.length);
        setFound(fresh);
        setFile(one.name);
        setPage(0);
      }
    } catch (error) {
      setProblem(error instanceof UnreadableFile ? error.message : 'Berkasnya tidak bisa dibaca. Coba simpan ulang, atau pakai templatnya.');
    }
    setWork('');
  };
  const good = (found ?? []).filter((q) => !q.problems.length);
  const bad = (found ?? []).filter((q) => q.problems.length);
  const store = async () => {
    setProblem('');
    const total = good.reduce((n, q) => n + q.images.media.length + q.images.options.length + q.images.explanation.length, 0);
    let sent = 0;
    const send = async (image: Blob) => {
      setWork(`Mengunggah gambar ${++sent} dari ${total}`);
      const url = await upload(new File([image], 'gambar', { type: image.type }));
      if (!url) throw new Error('upload');
      return url;
    };
    let left = good;
    try {
      while (left.length) {
        const part = left.slice(0, 50);
        const items = [];
        for (const q of part) {
          const urls: Sent = { media: [], options: {}, explanation: [] };
          for (const image of q.images.media) urls.media.push(await send(image));
          for (const [k, image] of q.images.options) urls.options[k] = await send(image);
          for (const image of q.images.explanation) urls.explanation.push(await send(image));
          items.push(q.build(urls));
        }
        setWork(`Menyimpan ${good.length} soal`);
        if (!(await save(items))) throw new Error('save');
        left = left.slice(50);
      }
      onDone();
      close();
      toast(`${good.length} soal masuk ke bank soal`);
    } catch {
      const saved = good.length - left.length;
      if (saved) onDone();
      // What is saved leaves the list, so trying again never doubles a question.
      setFound([...left, ...bad]);
      setProblem(`${saved ? `${saved} soal sudah tersimpan, sisanya belum.` : 'Belum tersimpan.'} Tekan Simpan untuk mencoba lagi.`);
      setWork('');
    }
  };

  if (!found)
    return (
      <SheetFrame title="Impor soal">
        <div className="imp">
          <section>
            <h3>1. Isi templatnya</h3>
            <p>Excel paling cepat untuk banyak soal. Word paling enak kalau soalnya memakai gambar, tabel, atau persamaan.</p>
            <div className="br2">
              <button type="button" className="btn l" onClick={() => download(`${name}.xlsx`, workbook('Soal', [columns, ...examples.map((e) => columns.map((c) => e[c] ?? ''))], new Date(), lists), 'spreadsheetml.sheet')}>
                <Icon name="download" />
                Excel
              </button>
              <button
                type="button"
                className="btn l"
                onClick={() => {
                  const blank = Object.fromEntries(lists.map((l) => [columns[l.column], '']));
                  download(`${name}.docx`, wordTemplate(name, [...HELP, ...lists.map((l) => `${columns[l.column]}: ${l.values.join(', ')}.`)], [...examples, blank, blank, blank].map((e) => columns.map((c) => [c, e[c] ?? '']))), 'wordprocessingml.document');
                }}
              >
                <Icon name="download" />
                Word
              </button>
              <button type="button" className="btn l" onClick={() => downloadCsv(name, [columns, ...examples.map((e) => columns.map((c) => e[c] ?? ''))])}>
                <Icon name="download" />
                CSV
              </button>
            </div>
          </section>
          <section>
            <h3>2. Unggah berkasnya</h3>
            <div className="spl2">
              <input className="sr" type="file" id="imp-file" accept={`.xlsx,.docx,.csv${other ? `,${other.accept}` : ''}`} disabled={!!work} onChange={(e) => (void pick(e.target.files), (e.target.value = ''))} />
              <label htmlFor="imp-file" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), void pick(e.dataTransfer.files))}>
                <Icon name="upload" />
                <span>
                  <b>{work || 'Pilih berkas Excel, Word, atau CSV'}</b>
                  <small>Kamu bisa memeriksa hasilnya dulu sebelum disimpan.</small>
                </span>
              </label>
            </div>
            {problem && (
              <p className="m" role="alert">
                {problem}
              </p>
            )}
          </section>
        </div>
      </SheetFrame>
    );
  const list = [...bad, ...good];
  const pages = Math.max(1, Math.ceil(list.length / SIZE));
  const at = Math.min(page, pages - 1);
  return (
    <SheetFrame
      title="Periksa sebelum disimpan"
      footer={
        <>
          {problem && (
            <p className="m" role="alert">
              {problem}
            </p>
          )}
          <div className="br2">
            <button type="button" className="btn" disabled={!!work || !good.length} onClick={() => void store()}>
              {work || (good.length ? `Simpan ${good.length} soal` : 'Belum ada yang bisa disimpan')}
            </button>
            <button type="button" className="btn l" disabled={!!work} onClick={() => setFound(null)}>
              Ganti berkas
            </button>
          </div>
        </>
      }
    >
      <div className="imp">
        <p role="status">
          <b>{good.length} soal siap disimpan</b> dari {file}.{bad.length > 0 && <span className="m"> {bad.length} soal perlu diperbaiki di berkasnya dan tidak ikut disimpan.</span>}
          {again > 0 && ` ${again} soal dilewati karena sudah ada.`}
        </p>
        <ol className="impl">
          {list.slice(at * SIZE, (at + 1) * SIZE).map((q) => {
            const pictures = q.images.media.length + q.images.options.length;
            return (
              <li key={q.at} className={q.problems.length ? 'no' : ''}>
                <small>
                  {q.at}
                  {q.about && `, ${q.about}`}
                  {pictures > 0 && `, ${pictures} gambar`}
                </small>
                <p>
                  <Line>{q.stem.slice(0, 260)}</Line>
                </p>
                {Array.from(new Set(q.problems)).map((p) => (
                  <p key={p} className="m">
                    {p}
                  </p>
                ))}
              </li>
            );
          })}
        </ol>
        {pages > 1 && (
          <div className="impf">
            <button type="button" className="btn l" disabled={!at} onClick={() => setPage(at - 1)}>
              Sebelumnya
            </button>
            <span>
              Halaman {at + 1} dari {pages}
            </span>
            <button type="button" className="btn l" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>
              Berikutnya
            </button>
          </div>
        )}
      </div>
    </SheetFrame>
  );
};
