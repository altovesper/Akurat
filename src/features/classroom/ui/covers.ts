import type { BoardSpec, Klass } from '../types';

export interface Cover {
  id: string;
  name: string;
  subject: string;
  /** Colour that matches the picture. */
  color: string;
  /** Words that make this the first suggestion. */
  words: string;
}
const c = (id: string, name: string, subject: string, color: string, words: string): Cover => ({ id, name, subject, color, words });

/** Pictures drawn for AKURAT, for the front of a class or a reading. */
export const COVERS: Cover[] = [
  c('mol', 'Molekul air', 'Kimia', 'biru', 'mol air molekul partikel avogadro'),
  c('stoikiometri', 'Reaksi pembakaran', 'Kimia', 'ungu', 'stoikiometri reaksi persamaan setara pembakaran perhitungan'),
  c('organik', 'Cincin benzena', 'Kimia', 'merah', 'organik karbon hidrokarbon benzena alkana'),
  c('atom', 'Model atom', 'Kimia', 'malam', 'atom massa molar elektron inti isotop'),
  c('kristal', 'Kristal garam', 'Kimia', 'biru', 'ikatan ion kristal garam logam'),
  c('larutan', 'Larutan', 'Kimia', 'ungu', 'larutan konsentrasi molaritas pengenceran koligatif'),
  c('asambasa', 'Deret pH', 'Kimia', 'malam', 'asam basa ph titrasi indikator buffer penyangga hidrolisis'),
  c('laju', 'Tumbukan partikel', 'Kimia', 'merah', 'laju tumbukan katalis kesetimbangan'),
  c('energi', 'Nyala api', 'Kimia', 'malam', 'termokimia entalpi kalor energi suhu'),
  c('periodik', 'Tabel periodik', 'Kimia', 'ungu', 'periodik unsur golongan konfigurasi'),
  c('polimer', 'Rantai polimer', 'Kimia', 'biru', 'polimer makromolekul protein karbohidrat'),
  c('gerak', 'Gerak peluru', 'Fisika', 'merah', 'gerak gaya newton peluru kecepatan momentum'),
  c('gelombang', 'Gelombang', 'Fisika', 'biru', 'gelombang bunyi getaran'),
  c('listrik', 'Kumparan', 'Fisika', 'malam', 'listrik magnet arus kumparan induksi'),
  c('tatasurya', 'Tata surya', 'Fisika', 'malam', 'tata surya planet gravitasi bumi antariksa'),
  c('cahaya', 'Prisma', 'Fisika', 'malam', 'cahaya optik lensa prisma'),
  c('dna', 'DNA', 'Biologi', 'ungu', 'dna gen genetika pewarisan'),
  c('sel', 'Sel', 'Biologi', 'biru', 'sel jaringan organ tumbuhan hewan'),
  c('virus', 'Virus', 'Biologi', 'merah', 'virus bakteri imun penyakit mikro'),
  c('geometri', 'Bangun ruang', 'Matematika', 'ungu', 'geometri ruang bangun volume luas'),
  c('fungsi', 'Permukaan fungsi', 'Matematika', 'biru', 'fungsi grafik turunan integral limit statistika peluang'),
  c('pola', 'Pola bilangan', 'Matematika', 'kuning', 'pola barisan deret bilangan aljabar'),
];
export const SUBJECTS = Array.from(new Set(COVERS.map((x) => x.subject)));
export const coverUrl = (id: string) => `/covers/${id}.webp`;
export const coverSpecOf = (id: string): BoardSpec => ({ kind: 'photo', url: coverUrl(id) });
export const knownCover = (id: string | null | undefined) => COVERS.find((x) => x.id === id);

/** Covers in the order that fits a subject and title best. */
export function suggestCovers(about: string): Cover[] {
  const words = about.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 1);
  const score = (x: Cover) => words.reduce((n, w) => n + (x.words.split(' ').includes(w) ? 3 : 0) + (x.subject.toLowerCase() === w ? 1 : 0), 0);
  return COVERS.map((x, i) => ({ x, i, s: score(x) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ x }) => x);
}

/** The front of a class: what the teacher picked, otherwise a picture that fits the subject. Other subjects show their name in dots. */
export function classCover(k: Pick<Klass, 'subject' | 'name' | 'cover'>): BoardSpec {
  if (k.cover.startsWith('/')) return { kind: 'photo', url: k.cover };
  if (knownCover(k.cover)) return coverSpecOf(k.cover);
  const subject = COVERS.filter((x) => x.subject.toLowerCase() === k.subject.trim().toLowerCase());
  if (k.cover === WORD || !subject.length) return { kind: 'text', text: k.subject.trim() || k.name.trim() || '?' };
  const turn = Array.from(k.name).reduce((n, x) => n + x.charCodeAt(0), 0);
  return coverSpecOf(subject[turn % subject.length].id);
}
/** Stored when a teacher wants the subject in dots instead of a picture. */
export const WORD = 'kata';
