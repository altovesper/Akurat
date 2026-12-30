'use client';

import { FC, useState } from 'react';
import { fileName, printable, workbook, type Cell } from '@/lib/sheet-file';
import { downloadCsv, saveFile } from '@/features/classroom/ui/kit';
import { Icon, type IconName } from '@/features/classroom/ui/icons';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { count } from './format';
import { useAdmin } from './useAdmin';

type Format = 'xlsx' | 'pdf' | 'csv' | 'json';
const FORMATS: Array<[Format, string, string, IconName]> = [
  ['xlsx', 'Excel', 'Tabel rapi yang langsung bisa disaring dan dihitung.', 'table'],
  ['pdf', 'PDF', 'Untuk dicetak atau dilampirkan. Pilih "Simpan sebagai PDF" di jendela cetak.', 'file'],
  ['csv', 'CSV', 'Teks sederhana untuk Google Sheets dan aplikasi lain.', 'text'],
  ['json', 'JSON', 'Data mentah untuk program.', 'terminal'],
];

/** Prints from a hidden frame, so the page behind stays as it is. */
function print(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.onload = () => {
    const page = frame.contentWindow;
    if (!page) return;
    // The file takes its name from the title of the page around it.
    const title = document.title;
    document.title = page.document.title;
    page.onafterprint = () => {
      document.title = title;
      setTimeout(() => frame.remove(), 500);
    };
    page.focus();
    page.print();
  };
  document.body.append(frame);
}

interface DownloadProps {
  /** Words of the file name; the date is added. */
  name: Array<string | null | undefined>;
  about?: string;
  /** The first row is the heading. Asked for only when the file is made. */
  rows: () => Cell[][] | Promise<Cell[][]>;
  n: number;
  /** A shorter choice of rows, such as what the filters show now. */
  part?: { label: string; n: number; rows: () => Cell[][] };
}
export const DownloadSheet: FC<DownloadProps> = ({ name, about, rows, n, part }) => {
  const { close } = useSheet();
  const { act } = useAdmin();
  const [format, setFormat] = useState<Format>('xlsx');
  const [some, setSome] = useState(false);
  const file = fileName(...name);
  const get = async () => {
    const ok = await act(
      async () => {
        const table = await (some && part ? part.rows() : rows());
        if (format === 'csv') downloadCsv(file, table);
        else if (format === 'pdf') print(printable(name.filter(Boolean).join(', '), about ?? `${count(table.length - 1)} baris, diunduh dari AKURAT.`, table));
        else if (format === 'json') {
          const [head, ...body] = table;
          saveFile(
            `${file}.json`,
            JSON.stringify(
              body.map((r) => Object.fromEntries(head.map((h, i) => [String(h), r[i] ?? null]))),
              null,
              2
            ),
            'application/json'
          );
        } else {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([workbook(name[0] ?? 'Data', table) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
          link.download = `${file}.xlsx`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
        }
      },
      format === 'pdf' ? 'Jendela cetak dibuka' : 'Berkas diunduh'
    );
    if (ok) close();
  };
  return (
    <SheetFrame
      title="Unduh data"
      footer={
        <div className="br2">
          <button type="button" className="btn" onClick={() => void get()}>
            Unduh {FORMATS.find(([k]) => k === format)![1]}
          </button>
          <button type="button" className="btn l" onClick={close}>
            Batal
          </button>
        </div>
      }
    >
      <div className="a-formats" role="group" aria-label="Bentuk berkas">
        {FORMATS.map(([key, label, words, icon]) => (
          <button key={key} type="button" className={`f-${key}`} aria-pressed={format === key} onClick={() => setFormat(key)}>
            <Icon name={icon} />
            <span>
              <b>{label}</b>
              <small>{words}</small>
            </span>
          </button>
        ))}
      </div>
      {part && part.n !== n && part.n > 0 && (
        <div className="a-choice a-gaptop" role="group" aria-label="Isi berkas">
          <button type="button" aria-pressed={!some} onClick={() => setSome(false)}>
            Semua <span>{count(n)}</span>
          </button>
          <button type="button" aria-pressed={some} onClick={() => setSome(true)}>
            {part.label} <span>{count(part.n)}</span>
          </button>
        </div>
      )}
      <p className="a-filename">
        <small>Nama berkas</small>
        <b>
          {file}.{format}
        </b>
      </p>
    </SheetFrame>
  );
};
