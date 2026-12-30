import { GRADES } from '@/lib/exam-path';

export type Grade = (typeof GRADES)[number];
/** From the lowest to the highest, the way a scale is read. */
export const RISING = [...GRADES].reverse();
export const rankOf = (g: string | null | undefined) => GRADES.indexOf(g as Grade) + 1;

/** The official criteria and descriptions. They belong to the exam, so they are not reworded. */
export const GRADE_WORDS: Record<Grade, { how: string; able: string }> = {
  Istimewa: {
    how: 'Jalur Lebih Tinggi, lulus tahap 3.',
    able: 'Menguasai seluruh konsep dasar kimia secara mendalam (Knowing), terampil mengaplikasikan rumus dan hukum kimia tanpa kekeliruan pada berbagai variasi soal (Applying), serta mampu menganalisis masalah kompleks, mengintegrasikan multi-konsep, dan memecahkan masalah kontekstual non-rutin melalui penalaran ilmiah yang logis dan kritis (Reasoning).',
  },
  Unggul: {
    how: 'Jalur Lebih Tinggi, belum lulus tahap 3. Atau jalur Medium Lebih Tinggi, lulus tahap 3.',
    able: 'Memiliki pemahaman konsep dasar kimia yang kokoh (Knowing) dan mampu menerapkannya secara akurat pada situasi prosedural (Applying), serta mulai mampu melakukan penalaran ilmiah untuk menginterpretasikan data dan menyelesaikan masalah kontekstual tingkat menengah (Reasoning).',
  },
  Madya: {
    how: 'Jalur Medium Lebih Tinggi, belum lulus tahap 3. Atau jalur Medium Lebih Rendah, lulus tahap 3.',
    able: 'Memahami istilah dan prinsip-prinsip utama kimia (Knowing) serta mampu mengaplikasikannya pada perhitungan atau masalah sederhana yang rutin (Applying), namun penalarannya masih terbatas pada hubungan sebab-akibat langsung dan belum konsisten pada kasus terintegrasi (Reasoning).',
  },
  Semenjana: {
    how: 'Jalur Medium Lebih Rendah, belum lulus tahap 3. Atau jalur Sangat Rendah, lulus tahap 3.',
    able: 'Mengenali beberapa fakta dan definisi dasar kimia (Knowing), namun masih mengalami kesulitan atau kerap terjadi miskonsepsi saat menerapkan konsep pada soal (Applying), serta belum mampu melakukan analisis penalaran secara mandiri (Reasoning).',
  },
  Terbatas: {
    how: 'Jalur Sangat Rendah, belum lulus tahap 3.',
    able: 'Hanya mengingat sebagian kecil pengetahuan kimia yang sangat parsial (Knowing), belum mampu menerapkan rumus/prinsip secara tepat (Applying), dan belum mampu menunjukkan kemampuan penalaran ilmiah (Reasoning).',
  },
};
/** What someone can do in each of the three domains, by the share of right answers. */
export const levelOf = (percent: number) => (percent >= 75 ? 'Tinggi' : percent >= 50 ? 'Sedang' : 'Rendah');
