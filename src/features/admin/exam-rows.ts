import { DOMAINS, NODES, PATH, type Domain, type PathNode } from '@/lib/exam-path';
import { key, type FileRow } from '@/lib/question-file';
import { readParts, type Ready } from '@/features/classroom/teacher/question-rows';

const CHOICES = 'ABCDE'.split('');
/** How a branch is written in a file: without the comma, which divides a list in Excel. */
export const branch = (n: PathNode) => `Tahap ${PATH[n].stage} ${PATH[n].name.toLowerCase()}`;
const DOMAIN_WORDS: Record<Domain, string[]> = { knowing: ['knowing', 'pemahaman', 'pengetahuan'], applying: ['applying', 'penerapan'], reasoning: ['reasoning', 'penalaran'] };

export const EXAM_COLUMNS = ['Jalur', 'Domain', 'Level', 'Bab', 'Topik', 'Cerita atau data', 'Pertanyaan', ...CHOICES.map((k) => `Pilihan ${k}`), 'Jawaban', 'Pembahasan', 'Gambar', 'Video', 'Tautan'];
export const EXAM_LISTS = [
  { column: 0, values: NODES.map(branch) },
  { column: 1, values: ['Knowing', 'Applying', 'Reasoning'] },
  { column: 2, values: ['L1', 'L2', 'L3'] },
  { column: EXAM_COLUMNS.indexOf('Jawaban'), values: CHOICES },
];
export const EXAM_EXAMPLES: Array<Record<string, string>> = [
  { Jalur: 'Tahap 1 medium', Domain: 'Knowing', Level: 'L1', Bab: 'stoikiometri', Topik: 'Massa molar', Pertanyaan: 'Contoh: Berapa massa molar H₂SO₄? (Ar H = 1, S = 32, O = 16)', 'Pilihan A': '96 g/mol', 'Pilihan B': '97 g/mol', 'Pilihan C': '98 g/mol', 'Pilihan D': '99 g/mol', 'Pilihan E': '100 g/mol', Jawaban: 'C', Pembahasan: '2(1) + 32 + 4(16) = 98' },
  { Jalur: 'Tahap 2 tinggi', Domain: 'Applying', Level: 'L2', Bab: 'stoikiometri', Topik: 'Konsep mol', Pertanyaan: 'Contoh: Rumus mol yang benar adalah', 'Pilihan A': '$n = \\frac{m}{M}$', 'Pilihan B': '$n = m \\times M$', 'Pilihan C': '$n = \\frac{M}{m}$', 'Pilihan D': '$n = m + M$', 'Pilihan E': '$n = m - M$', Jawaban: 'A', Pembahasan: 'Rumus ditulis di antara dua tanda dolar.' },
];
/** A choice with a picture keeps it in its own text, so every place that shows the choice shows the picture. */
export const withPicture = (k: string, text: string, url?: string) => (url ? `![Gambar pilihan ${k}](${url})${text ? `\n\n${text}` : ''}` : text);

export const examReader = (topics: string[]) => (row: FileRow): Ready => {
  const p = readParts(row, CHOICES);
  const problems = [...p.problems];
  const said = p.cell('jalur').text;
  const node = NODES.find((n) => key(branch(n)) === key(said) || key(branch(n)) === `tahap${key(said)}`);
  if (!node) problems.push(said ? `Jalur "${said.slice(0, 40)}" tidak dikenal. Contohnya: Tahap 1 medium.` : 'Jalurnya belum diisi.');
  const domain = DOMAINS.find((d) => DOMAIN_WORDS[d].includes(key(p.cell('domain').text)));
  if (!domain) problems.push('Domainnya harus Knowing, Applying, atau Reasoning.');
  const level = p.cell('level').text.toUpperCase().replace(/^([1-3])$/, 'L$1') || { knowing: 'L1', applying: 'L2', reasoning: 'L3' }[domain ?? 'knowing'];
  if (!/^L[1-3]$/.test(level)) problems.push('Levelnya harus L1, L2, atau L3.');
  if (p.stem.length < 10 && !p.media.length && !p.images.media.length) problems.push('Pertanyaan minimal 10 huruf.');
  const missing = p.options.filter((o) => !o.text && !o.images.length).map((o) => o.key);
  if (missing.length) problems.push(`Pilihan ${missing.join(', ')} belum diisi.`);
  const answer = p.cell('jawaban').text.toUpperCase().replace(/[^A-Z]/g, '');
  if (!CHOICES.includes(answer)) problems.push('Jawabannya harus satu huruf, A sampai E.');
  const typed = p.cell('topik').text;
  const topic = topics.find((t) => key(t) === key(typed)) ?? typed;
  return {
    at: row.at,
    stem: p.stem,
    about: [node && branch(node), domain && domain[0].toUpperCase() + domain.slice(1), typed].filter(Boolean).join(', '),
    problems,
    images: p.images,
    build: (sent) => ({
      stage: PATH[node!].stage,
      difficulty: PATH[node!].difficulty,
      categoryLabel: PATH[node!].labels[0],
      cognitiveDomain: domain,
      cognitiveLevel: level,
      module: p.cell('bab').text,
      topic,
      intro: p.intro,
      stem: p.stem,
      media: [...p.pictures(sent.media), ...p.media],
      options: Object.fromEntries(p.options.map((o) => [o.key, withPicture(o.key, o.text, sent.options[o.key])])),
      correctAnswer: answer,
      explanation: p.explanation,
      explanationMedia: [...p.pictures(sent.explanation), ...p.explanationTables],
    }),
  };
};
