import { key, type FileRow, type Filled } from '@/lib/question-file';
import { videoId, webAddress } from '../links';
import type { Block, Topic } from '../types';
import { ownModule } from './topics';

export interface Sent {
  media: string[];
  options: Record<string, string>;
  explanation: string[];
}
/** One question of a file, before it is saved. */
export interface Ready {
  at: string;
  stem: string;
  about: string;
  problems: string[];
  images: { media: Blob[]; options: Array<[string, Blob]>; explanation: Blob[] };
  /** What to send once its pictures have an address. */
  build: (sent: Sent) => Record<string, unknown>;
}
/** The rows that show how to fill the template in. They are never saved. */
export const isExample = (row: FileRow) => /^contoh\s*:/i.test(row.cells.get('pertanyaan')?.text ?? '');
export const sameStem = (stem: string) => stem.toLowerCase().replace(/\s+/g, '');

const picture = (url: string): Block => ({ type: 'image', url, caption: '' });
/** The parts every kind of question has: its text, what is attached to it, its choices and its explanation. */
export function readParts(row: FileRow, letters: string[]) {
  const problems: string[] = [];
  const cell = (name: string): Filled => row.cells.get(name) ?? { text: '', images: [], tables: [] };
  const [stem, intro, why] = [cell('pertanyaan'), cell('ceritaataudata'), cell('pembahasan')];
  const words = (name: string) => cell(name).text.split(/\s+/).filter(Boolean);
  const media: Block[] = [...intro.tables, ...stem.tables].map((rows) => ({ type: 'table', rows }));
  for (const url of words('gambar')) {
    const site = /^https?:\/\//i.test(url) ? webAddress(url) : null;
    if (!site) problems.push('Kolom Gambar harus berisi gambar atau alamat yang diawali https://');
    else if (/(^|\.)(drive|docs)\.google\.com$/.test(site.hostname)) problems.push('Tautan Google Drive tidak bisa tampil sebagai gambar. Tempel gambarnya langsung.');
    else media.push(picture(site.href));
  }
  for (const url of words('video')) {
    const id = videoId(url);
    if (id) media.push({ type: 'video', url: `https://www.youtube.com/watch?v=${id}`, caption: '' });
    else problems.push('Kolom Video harus berisi tautan YouTube.');
  }
  for (const url of words('tautan')) {
    const site = webAddress(url);
    if (site) media.push({ type: 'link', url: site.href, caption: '' });
    else problems.push(`Tautan "${url.slice(0, 40)}" belum lengkap.`);
  }
  const options = letters.map((k) => ({ key: k, ...cell(`pilihan${k.toLowerCase()}`) }));
  return {
    cell,
    problems,
    stem: stem.text,
    intro: intro.text,
    media,
    options,
    explanation: why.text,
    explanationTables: why.tables.map((rows): Block => ({ type: 'table', rows })),
    images: { media: [...cell('gambar').images, ...intro.images, ...stem.images], options: options.flatMap((o): Array<[string, Blob]> => (o.images[0] ? [[o.key, o.images[0]]] : [])), explanation: why.images },
    pictures: (urls: string[]) => urls.map(picture),
  };
}

/* ---- the question bank of a school ---- */
const LEVELS = ['sangatmudah', 'mudah', 'agakmudah', 'sedang', 'agaksulit', 'sulit', 'sangatsulit'];
const CHOICES = 'ABCDEF'.split('');
export const BANK_COLUMNS = ['Kompetensi', 'Tingkat', 'Dipakai di', 'Cerita atau data', 'Pertanyaan', ...CHOICES.map((k) => `Pilihan ${k}`), 'Jawaban', 'Pembahasan', 'Gambar', 'Video', 'Tautan'];
export const BANK_LISTS = [
  { column: 1, values: ['Sangat mudah', 'Mudah', 'Agak mudah', 'Sedang', 'Agak sulit', 'Sulit', 'Sangat sulit'] },
  { column: 2, values: ['Latihan dan ujian', 'Latihan', 'Ujian'] },
];
export const BANK_EXAMPLES: Array<Record<string, string>> = [
  { Kompetensi: 'Stoikiometri', Tingkat: 'Mudah', 'Dipakai di': 'Latihan dan ujian', Pertanyaan: 'Contoh: Berapa mol air dalam 36 gram? (Mr = 18)', 'Pilihan A': '1 mol', 'Pilihan B': '2 mol', 'Pilihan C': '3 mol', 'Pilihan D': '4 mol', Jawaban: 'B', Pembahasan: 'Mol adalah massa dibagi Mr, jadi 36 : 18 = 2 mol.' },
  { Kompetensi: 'Stoikiometri', Tingkat: 'Sedang', 'Dipakai di': 'Latihan', Pertanyaan: 'Contoh: Rumus mol yang benar adalah', 'Pilihan A': '$n = \\frac{m}{M}$', 'Pilihan B': '$n = m \\times M$', Jawaban: 'A', Pembahasan: 'Rumus ditulis di antara dua tanda dolar.' },
];
export const bankReader = (topics: Topic[]) => (row: FileRow): Ready => {
  const p = readParts(row, CHOICES);
  const problems = [...p.problems];
  const name = p.cell('kompetensi').text || 'Lainnya';
  const known = topics.find((t) => key(t.name) === key(name) || (t.code && key(t.code) === key(name)));
  const said = p.cell('tingkat').text;
  const level = said ? (/^[1-7]$/.test(said) ? Number(said) : LEVELS.indexOf(key(said)) + 1) : 4;
  if (!level) problems.push(`Tingkat "${said}" tidak dikenal.`);
  const use = key(p.cell('dipakaidi').text);
  const kept = p.options.filter((o) => o.text || o.images.length);
  const answer = p.cell('jawaban').text;
  const marked = kept.length ? Array.from(new Set(answer.toUpperCase().split(/[^A-F]+/).filter(Boolean))) : answer.split('|').map((a) => a.trim()).filter(Boolean);
  if (kept.length === 1) problems.push('Isi paling sedikit dua pilihan.');
  if (!marked.length) problems.push('Jawabannya belum diisi.');
  else if (kept.length && marked.some((a) => !kept.some((o) => o.key === a))) problems.push(`Jawaban "${answer.slice(0, 20)}" tidak ada di pilihannya.`);
  return {
    at: row.at,
    stem: p.stem,
    about: [known?.name ?? `${name}, kompetensi baru`, BANK_LISTS[0].values[(level || 4) - 1]].join(', '),
    problems,
    images: p.images,
    build: (sent) => ({
      ...(known ? { topicId: known.id } : { newTopic: { subject: 'Kimia', module: ownModule, name } }),
      kind: !kept.length ? 'short' : marked.length > 1 ? 'multiple' : 'single',
      level: level || 4,
      usedFor: use === 'latihan' ? 'practice' : use === 'ujian' ? 'exam' : 'both',
      intro: p.intro,
      stem: p.stem,
      media: [...p.pictures(sent.media), ...p.media],
      options: kept.map((o, i) => ({ key: CHOICES[i], text: o.text, ...(sent.options[o.key] ? { image: sent.options[o.key] } : {}) })),
      answer: kept.length ? marked.map((a) => CHOICES[kept.findIndex((o) => o.key === a)]) : marked,
      explanation: p.explanation,
      explanationMedia: [...p.pictures(sent.explanation), ...p.explanationTables],
    }),
  };
};
