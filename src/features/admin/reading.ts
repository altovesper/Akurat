import type { Summary, Verdict } from '@/lib/item-statistics';
import { decimal } from './format';

/** What each figure means in words, and what an admin can do about it. */
export const VERDICT: Record<Verdict, { name: string; means: string; todo: string; tone: 'ok' | 'wait' | 'bad' | 'off'; color: string }> = {
  key: { name: 'Kunci perlu dicek', means: 'Yang nilainya tinggi justru lebih sering salah di soal ini.', todo: 'Periksa kunci jawabannya dulu, lalu baca lagi kalimat soalnya. Biasanya kuncinya tertukar.', tone: 'bad', color: '#cf2b22' },
  hard: {
    name: 'Terlalu sulit',
    means: 'Kurang dari dua di antara sepuluh orang menjawab benar.',
    todo: 'Pastikan materinya sudah diajarkan. Kalau sudah, sederhanakan soalnya atau pindahkan ke tingkat yang lebih tinggi.',
    tone: 'wait',
    color: '#e3a008',
  },
  easy: {
    name: 'Terlalu mudah',
    means: 'Lebih dari sembilan di antara sepuluh orang menjawab benar.',
    todo: 'Boleh dipertahankan sebagai soal pembuka. Untuk mengukur kemampuan, ganti dengan soal yang lebih menantang.',
    tone: 'wait',
    color: '#e3a008',
  },
  weak: { name: 'Kurang membedakan', means: 'Yang paham dan yang belum paham menjawabnya hampir sama baik.', todo: 'Perbaiki pilihan pengecohnya supaya masuk akal bagi yang belum paham.', tone: 'wait', color: '#e3a008' },
  good: { name: 'Baik', means: 'Yang paham lebih sering benar, dan tingkat sulitnya pas.', todo: 'Pertahankan.', tone: 'ok', color: '#5b2be0' },
  thin: { name: 'Data belum cukup', means: 'Yang menjawab belum sampai 15 orang.', todo: 'Tunggu lebih banyak jawaban sebelum mengambil keputusan.', tone: 'off', color: '#a9a0c9' },
};

export function reliabilityWords(value: number | null): { grade: string; means: string } {
  if (value === null) return { grade: 'belum bisa dihitung', means: 'Butuh sedikitnya 10 orang dengan soal yang sama.' };
  if (value >= 0.8) return { grade: 'sangat baik', means: 'Nilainya bisa dipercaya untuk keputusan penting.' };
  if (value >= 0.7) return { grade: 'baik', means: 'Nilainya cukup kuat untuk penilaian kelas.' };
  if (value >= 0.5) return { grade: 'cukup', means: 'Pas untuk latihan. Untuk keputusan penting, tambah soal atau perbaiki soal yang bermasalah.' };
  return { grade: 'rendah', means: 'Nilai masih banyak dipengaruhi kebetulan. Perbaiki soal bermasalah di bawah dulu.' };
}
/** How far a score may be off by chance alone. */
export const measurementError = (s: Summary, kr20: number | null) => (kr20 === null ? null : s.sd * Math.sqrt(Math.max(0, 1 - kr20)));

export function spreadWords(s: Summary, people: string): string {
  const gap = s.mean - s.median;
  const lean =
    Math.abs(gap) < Math.max(2, s.sd * 0.12)
      ? 'Rata-rata dan mediannya berdekatan, jadi sebarannya seimbang.'
      : gap > 0
        ? 'Rata-ratanya di atas median: sebagian kecil yang nilainya tinggi menarik rata-rata ke atas.'
        : 'Rata-ratanya di bawah median: sebagian kecil yang nilainya rendah menarik rata-rata ke bawah.';
  return `Separuh ${people} bernilai ${decimal(s.q1, 0)} sampai ${decimal(s.q3, 0)}. ${lean}`;
}
