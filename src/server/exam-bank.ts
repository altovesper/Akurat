import type { Block } from '@/features/classroom/types';
import { blocks, text, type Input } from './input';
import { Refused } from './session';

const KEYS = ['A', 'B', 'C', 'D', 'E'] as const;
const IN_EXAM: ReadonlyArray<Block['type']> = ['formula', 'image', 'video', 'link', 'table'];
/** What follows from how hard a question is: tier, label and weight. */
const LEVELS: Record<string, [string, string, number]> = {
  sangat_mudah: ['sangat_mudah', 'Sangat Rendah', 0.5],
  mudah: ['mudah', 'Rendah', 0.7],
  sedang: ['medium', 'Medium', 1],
  sukar: ['sukar', 'Tinggi', 1.3],
  sangat_sukar: ['sangat_sukar', 'Lebih Tinggi', 1.5],
};
const attached = (value: unknown, label: string) => {
  const kept = blocks(value, label).filter((b) => IN_EXAM.includes(b.type));
  if (kept.length > 12) throw new Refused(`${label} paling banyak 12.`);
  return kept;
};

/** Checks one exam question and returns it the way the bank stores it. Every question has five choices and one right answer. */
export function examQuestion(q: Input) {
  if (![1, 2, 3].includes(q.stage as number)) throw new Refused('Jalurnya belum dipilih.');
  const level = LEVELS[String(q.difficulty)];
  if (!level) throw new Refused('Tingkat sulitnya tidak dikenal.');
  if (!['knowing', 'applying', 'reasoning'].includes(String(q.cognitiveDomain))) throw new Refused('Domain kognitifnya belum dipilih.');
  if (!['L1', 'L2', 'L3'].includes(String(q.cognitiveLevel))) throw new Refused('Level kognitifnya harus L1, L2, atau L3.');
  if (!(KEYS as readonly string[]).includes(String(q.correctAnswer))) throw new Refused('Jawaban yang benar harus A sampai E.');
  const media = attached(q.media, 'Lampiran soal');
  const stem = text(q.stem, 'Pertanyaannya', 20_000);
  if (stem.length < 10 && !media.length) throw new Refused('Pertanyaan minimal 10 huruf.');
  const given = (q.options ?? {}) as Record<string, unknown>;
  return {
    module: text(q.module, 'Bab', 80, true) || 'stoikiometri',
    topic: text(q.topic, 'Topik', 160, true) || 'Umum',
    taxonomy: q.taxonomy ?? null,
    stage: q.stage as number,
    difficulty: q.difficulty as string,
    tierPath: text(q.tierPath, 'Tingkat', 80, true) || level[0],
    stageWeight: Number(q.stageWeight) || level[2],
    categoryLabel: text(q.categoryLabel, 'Jalur', 80, true) || level[1],
    cognitiveDomain: q.cognitiveDomain as string,
    cognitiveLevel: q.cognitiveLevel as string,
    intro: text(q.intro, 'Cerita atau data', 6000, true),
    stem,
    media,
    options: Object.fromEntries(KEYS.map((k) => [k, text(given[k], `Pilihan ${k}`, 4000)])),
    correctAnswer: q.correctAnswer as string,
    explanation: text(q.explanation, 'Pembahasan', 20_000, true),
    explanationMedia: attached(q.explanationMedia, 'Lampiran pembahasan'),
    subElement: text(q.subElement, 'Elemen', 300, true),
    competency: text(q.competency, 'Kompetensi', 600, true),
  };
}
export const newExamQuestion = (q: Input, by: string) => ({
  ...examQuestion(q),
  questionType: 'multiple_choice',
  order: 0,
  status: 'active',
  createdBy: by,
  usageCount: 0,
  avgCorrectRate: 0,
});
