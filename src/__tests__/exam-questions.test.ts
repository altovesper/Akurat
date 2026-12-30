import { describe, expect, it, vi } from 'vitest';
import { BANK_COLUMNS, BANK_EXAMPLES, bankReader, isExample } from '@/features/classroom/teacher/question-rows';
import { EXAM_COLUMNS, EXAM_EXAMPLES, EXAM_LISTS, examReader } from '@/features/admin/exam-rows';
import { DOMAINS, fillPicks, isFull, NODES, noPicks } from '@/lib/exam-path';
import { stripAnswerKey } from '@/lib/msat-session';
import { csvRows, equation, readQuestionFile, wordTemplate } from '@/lib/question-file';
import { workbook } from '@/lib/sheet-file';
import { examQuestion } from '@/server/exam-bank';

// Only the class of a refusal is needed from there, not a connection.
vi.mock('@/lib/firebase-admin', () => ({ adminAuth: {}, adminDb: {} }));

const file = (name: string, content: string | Uint8Array) => {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  // jsdom has no arrayBuffer() on files.
  return { name, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) } as unknown as File;
};
const row = (e: Record<string, string>) => EXAM_COLUMNS.map((c) => e[c] ?? '');
const real = EXAM_EXAMPLES.map((e) => ({ ...e, Pertanyaan: e.Pertanyaan.replace('Contoh: ', '') }));
const sent = { media: [], options: {}, explanation: [] };

describe('questions from a file', () => {
  it('reads the same question from Excel, Word and CSV', async () => {
    const csv = [EXAM_COLUMNS, ...real.map(row)].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const files = [
      file('soal.xlsx', workbook('Soal', [EXAM_COLUMNS, ...real.map(row)], new Date(), EXAM_LISTS)),
      file('soal.docx', wordTemplate('Soal', ['Petunjuk'], [...real, {} as Record<string, string>].map((e) => EXAM_COLUMNS.map((c) => [c, e[c] ?? ''])))),
      file('soal.csv', `\ufeff${csv}`),
    ];
    for (const f of files) {
      const found = (await readQuestionFile(f, 'Jalur')).map(examReader(['massa-molar']));
      expect(found.map((q) => q.problems)).toEqual([[], []]);
      const saved = examQuestion(found[0].build(sent));
      expect(saved).toMatchObject({ stage: 1, difficulty: 'sedang', categoryLabel: 'Medium', cognitiveDomain: 'knowing', topic: 'massa-molar', correctAnswer: 'C', stem: 'Berapa massa molar H₂SO₄? (Ar H = 1, S = 32, O = 16)' });
      expect(saved.options.C).toBe('98 g/mol');
      expect(examQuestion(found[1].build(sent))).toMatchObject({ stage: 2, categoryLabel: 'Tinggi', options: { A: '$n = \\frac{m}{M}$' } });
    }
  });
  it('leaves the examples of the template out', async () => {
    const rows = await readQuestionFile(file('t.xlsx', workbook('Soal', [EXAM_COLUMNS, ...EXAM_EXAMPLES.map(row)])), 'Jalur');
    expect(rows).toHaveLength(2);
    expect(rows.every(isExample)).toBe(true);
  });
  it('says what is wrong in a row', async () => {
    const wrong = { ...real[0], Jalur: 'Tahap 9', Jawaban: 'F', 'Pilihan D': '', Video: 'https://contoh.id/video' };
    const [q] = (await readQuestionFile(file('t.xlsx', workbook('Soal', [EXAM_COLUMNS, row(wrong)])), 'Jalur')).map(examReader([]));
    expect(q.at).toBe('Baris 2');
    expect(q.problems).toHaveLength(4);
  });
  it('refuses a file without the headings of the template', async () => {
    await expect(readQuestionFile(file('x.csv', 'a,b\n1,2'), 'Jalur')).rejects.toThrow('templat');
    await expect(readQuestionFile(file('x.doc', 'a'), 'Jalur')).rejects.toThrow('.docx');
  });
  it('reads quoted cells with separators and line breaks', () => {
    expect(csvRows('a,b\n"satu, ""dua""\ntiga",4')).toEqual([['a', 'b'], ['satu, "dua"\ntiga', '4']]);
  });
  it('turns pictures, videos and links into attachments', async () => {
    const q = { ...real[0], Gambar: 'https://contoh.id/a.png', Video: 'https://youtu.be/dQw4w9WgXcQ', Tautan: 'kemdikbud.go.id', 'Cerita atau data': 'Data percobaan' };
    const [r] = (await readQuestionFile(file('t.xlsx', workbook('Soal', [EXAM_COLUMNS, row(q)])), 'Jalur')).map(examReader([]));
    const saved = examQuestion(r.build({ media: ['/api/files/content/x.png'], options: { B: '/api/files/content/b.png' }, explanation: [] }));
    expect(saved.media.map((b) => b.type)).toEqual(['image', 'image', 'video', 'link']);
    expect(saved.options.B).toBe('![Gambar pilihan B](/api/files/content/b.png)\n\n97 g/mol');
    expect(saved.intro).toBe('Data percobaan');
  });
  it('writes an equation from Word as LaTeX', () => {
    const m = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
    const doc = new DOMParser().parseFromString(`<m:oMath ${m}><m:r><m:t>n=</m:t></m:r><m:f><m:num><m:r><m:t>m</m:t></m:r></m:num><m:den><m:sSub><m:e><m:r><m:t>M</m:t></m:r></m:e><m:sub><m:r><m:t>r</m:t></m:r></m:sub></m:sSub></m:den></m:f></m:oMath>`, 'application/xml');
    expect(equation(doc.documentElement)).toBe('n=\\frac{m}{{M}_{r}}');
  });
  it('reads questions for the school bank', async () => {
    const rows = await readQuestionFile(file('b.xlsx', workbook('Soal', [BANK_COLUMNS, ...BANK_EXAMPLES.map((e) => BANK_COLUMNS.map((c) => e[c] ?? '')), BANK_COLUMNS.map((c) => ({ Kompetensi: 'Atom', Pertanyaan: 'Berapa proton pada karbon?', Jawaban: '6|enam' })[c] ?? '')])), 'Kompetensi');
    const made = rows.map(bankReader([])).map((q) => (expect(q.problems).toEqual([]), q.build(sent)));
    expect(made[0]).toMatchObject({ kind: 'single', level: 2, usedFor: 'both', answer: ['B'] });
    expect(made[2]).toMatchObject({ kind: 'short', level: 4, answer: ['6', 'enam'], options: [] });
  });
});

describe('an exam question', () => {
  const base = { stage: 1, difficulty: 'sedang', cognitiveDomain: 'knowing', cognitiveLevel: 'L1', stem: 'Pertanyaan yang cukup', options: { A: '1', B: '2', C: '3', D: '4', E: '5' }, correctAnswer: 'A' };
  it('needs five choices and one right answer', () => {
    expect(() => examQuestion({ ...base, options: { ...base.options, E: ' ' } })).toThrow('Pilihan E');
    expect(() => examQuestion({ ...base, correctAnswer: 'F' })).toThrow('A sampai E');
    expect(() => examQuestion({ ...base, media: [{ type: 'image', url: 'javascript:alert(1)' }] })).toThrow('https');
  });
  it('never shows the answer or its explanation to a participant', () => {
    const shown = stripAnswerKey(examQuestion({ ...base, explanation: 'karena A', explanationMedia: [{ type: 'formula', text: 'x' }] }));
    expect(Object.keys(shown)).not.toEqual(expect.arrayContaining(['correctAnswer']));
    expect(JSON.stringify(shown)).not.toMatch(/karena A|explanation|correctAnswer/);
  });
});

describe('filling an exam at random', () => {
  const bank = (stage: number, categoryLabel: string, each: number) =>
    DOMAINS.flatMap((cognitiveDomain) => Array.from({ length: each }, (_, i) => ({ id: `${stage}-${categoryLabel}-${cognitiveDomain}-${i}`, stage, categoryLabel, cognitiveDomain })));
  it('gives every question the same chance, also the ones added last', () => {
    const questions = bank(1, 'Medium', 40);
    const times = new Map<string, number>();
    for (let i = 0; i < 4000; i++) for (const id of fillPicks(noPicks(), questions, ['stage1_medium']).stage1_medium.knowing) times.set(id, (times.get(id) ?? 0) + 1);
    // 4 of 40 in 4000 rounds: about 400 each.
    expect(times.size).toBe(40);
    expect(Math.min(...Array.from(times.values()))).toBeGreaterThan(300);
    expect(Math.max(...Array.from(times.values()))).toBeLessThan(500);
  });
  it('always fills the two middle branches when the bank just suffices', () => {
    const questions = [...bank(1, 'Medium', 4), ...bank(2, 'Tinggi', 4), ...bank(2, 'Rendah', 4), ...bank(3, 'Lebih Tinggi', 4), ...bank(3, 'Medium', 4), ...bank(3, 'Medium Lebih Tinggi', 4), ...bank(3, 'Sangat Rendah', 4)];
    for (let i = 0; i < 300; i++) {
      const picks = fillPicks(noPicks(), questions, NODES);
      expect(NODES.every((n) => isFull(picks, n))).toBe(true);
      expect(new Set(NODES.flatMap((n) => DOMAINS.flatMap((d) => picks[n][d]))).size).toBe(84);
    }
  });
});
