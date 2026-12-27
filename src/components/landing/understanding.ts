/** Mirrors getComprehensionCategory in api/exam-sessions/[id]/complete. */
export type Understanding = 'paham' | 'sebagian' | 'menebak' | 'miskonsepsi' | 'belum';

export function readUnderstanding(right: boolean[], sure: boolean): Understanding {
  const p = right.map((r) => (r ? 'B' : 'S')).join('');
  if (p === 'BBB') return 'paham';
  if (p === 'SBB' || p === 'BBS' || p === 'BSB') return 'sebagian';
  if (p === 'BSS') return 'menebak';
  if (p === 'SSS' && sure) return 'miskonsepsi';
  return 'belum';
}

export const UNDERSTANDING: Record<Understanding, { name: string; color: string; meaning: string; next: string }> = {
  paham: {
    name: 'Paham konsep',
    color: '#2f6bff',
    meaning: 'Ketiganya benar, dari hafalan sampai penalaran.',
    next: 'Siap lanjut ke topik berikutnya.',
  },
  sebagian: {
    name: 'Paham sebagian',
    color: '#8fb2ff',
    meaning: 'Dua dari tiga benar. Ada satu langkah yang belum nyambung.',
    next: 'Ulangi latihan di langkah yang salah saja.',
  },
  menebak: {
    name: 'Hasil menebak',
    color: '#fec41f',
    meaning: 'Soal pertama benar, dua soal lanjutannya tidak.',
    next: 'Minta ia menjelaskan jawabannya sendiri.',
  },
  miskonsepsi: {
    name: 'Miskonsepsi',
    color: '#f0443a',
    meaning: 'Semuanya salah, tetapi yakin. Ada konsep keliru yang sudah melekat.',
    next: 'Luruskan lewat diskusi. Hafalan tambahan tidak akan menolong.',
  },
  belum: {
    name: 'Belum paham',
    color: '#b9b1d2',
    meaning: 'Jawabannya belum menunjukkan konsep yang terbentuk.',
    next: 'Mulai lagi dari materi dasarnya.',
  },
};
