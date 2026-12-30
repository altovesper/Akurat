import type { BankQuestion, Block, Kind, Material, MaterialDetail, Topic } from '../types';
import { videoId } from '../links';
import { ownModule } from './topics';

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});

/** Splits plain Markdown into parts at its headings, and YouTube fences into videos. */
export function fromMarkdown(source: string): Array<{ title: string; blocks: Block[] }> {
  const parts: Array<{ title: string; lines: string[] }> = [{ title: '', lines: [] }];
  let fence = false;
  for (const line of source.replace(/\r/g, '').split('\n')) {
    if (/^```/.test(line)) fence = !fence;
    const heading = !fence && /^##?\s+(.+)/.exec(line);
    if (heading) parts.push({ title: heading[1].replace(/[*_`]/g, '').trim().slice(0, 160), lines: [] });
    else parts.at(-1)!.lines.push(line);
  }
  return parts
    .map(({ title, lines }) => {
      const blocks: Block[] = [];
      lines
        .join('\n')
        .split(/```youtube\s*\n([\s\S]*?)```/)
        .forEach((piece, i) => {
          const text = piece.trim();
          if (!text) return;
          if (i % 2) {
            const id = videoId(text) ?? /^[\w-]{11}$/.exec(text)?.[0];
            if (id) blocks.push({ type: 'video', url: `https://www.youtube.com/watch?v=${id}`, caption: '' });
          } else blocks.push({ type: 'markdown', text });
        });
      return { title, blocks };
    })
    .filter((p) => p.blocks.length || p.title);
}

export const materialFile = (m: Material, d: MaterialDetail) => ({
  format: 'akurat-material-v2', title: m.title, summary: m.summary, topic: { subject: m.subject, module: m.module, name: m.topic }, minutes: m.minutes, cover: m.cover, color: m.color, objectives: d.objectives, prerequisites: d.prerequisites,
  sections: d.sections.map((s) => ({ title: s.title, blocks: s.blocks })),
});
/** Reads our own files, the older format, and plain Markdown. Returns null when it is something else. */
export function readMaterials(name: string, content: string, topics: Topic[]): Raw[] | null {
  const other = { subject: 'Kimia', module: ownModule, name: 'Lainnya' };
  if (/\.(md|markdown|txt)$/i.test(name)) return content.trim() ? [{ title: name.replace(/\.\w+$/, ''), newTopic: other, sections: fromMarkdown(content) }] : null;
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return null;
  }
  const items = (Array.isArray(data) ? data : [data]).map(obj);
  const out = items.map((x): Raw | null => {
    const t = obj(x.topic);
    const wanted = (str(t.name) || str(x.subtopic) || str(x.topic)).replace(/-/g, ' ').toLowerCase();
    const known = topics.find((k) => k.name.toLowerCase() === wanted && (!t.subject || k.subject === t.subject));
    const topic = known ? { topicId: known.id } : { newTopic: wanted ? { subject: str(t.subject) || 'Kimia', module: str(t.module) || ownModule, name: str(t.name) || wanted[0].toUpperCase() + wanted.slice(1) } : other };
    const base = { title: str(x.title), summary: str(x.summary) || str(x.description), minutes: Number(x.minutes ?? x.estimatedTime) || 10, objectives: x.objectives ?? x.learningObjectives ?? [], prerequisites: x.prerequisites ?? [], ...topic };
    if (!base.title) return null;
    if (Array.isArray(x.sections)) return { ...base, cover: x.cover, color: x.color, sections: x.sections };
    return str(x.content) ? { ...base, sections: fromMarkdown(str(x.content)) } : null;
  });
  return out.length && out.every(Boolean) ? (out as Raw[]) : null;
}

export const questionFile = (questions: BankQuestion[], topics: Map<string, Topic>) => ({
  format: 'akurat-questions-v1',
  questions: questions.map((q) => {
    const t = topics.get(q.topicId);
    return { topic: { subject: t?.subject ?? '', module: t?.module ?? '', name: t?.name ?? '' }, kind: q.kind, level: q.level, usedFor: q.usedFor, intro: q.intro, stem: q.stem, options: q.options, answer: q.answer, explanation: q.explanation, media: q.media, explanationMedia: q.explanationMedia };
  }),
});
export const questionExample = {
  format: 'akurat-questions-v1',
  questions: [
    { topic: { subject: 'Kimia', module: 'Dasar kimia', name: 'Stoikiometri' }, kind: 'single', level: 2, usedFor: 'both', stem: 'Berapa mol air dalam 36 gram? (Mr = 18)', options: ['1 mol', '2 mol', '3 mol', '4 mol'], answer: ['B'], explanation: 'Mol adalah massa dibagi Mr, jadi 36 : 18 = 2 mol.' },
    { topic: { subject: 'Kimia', module: 'Dasar kimia', name: 'Stoikiometri' }, kind: 'short', level: 3, usedFor: 'practice', stem: 'Berapa jumlah atom dalam satu molekul $\\ce{H2SO4}$?', answer: ['7', 'tujuh'], explanation: '2 H, 1 S, dan 4 O.' },
  ],
};
const LEVEL: Record<string, number> = { sangat_mudah: 1, easy: 2, mudah: 2, moderate: 4, medium: 4, sedang: 4, hard: 6, sukar: 6, sulit: 6, sangat_sukar: 7 };
/** Accepts our own files and the older ones: `question`, `correctAnswer`, `difficulty`, options as text or as { A: … }. */
export function readQuestions(content: string, topics: Topic[]): Raw[] | null {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return null;
  }
  const items = Array.isArray(data) ? data : obj(data).questions;
  if (!Array.isArray(items) || !items.length) return null;
  return items.map(obj).map((x) => {
    const t = obj(x.topic);
    const wanted = str(t.name) || str(x.subtopic) || str(x.topic) || 'Lainnya';
    const known = topics.find((k) => k.name.toLowerCase() === wanted.toLowerCase() && (!t.subject || k.subject === t.subject));
    const listed = Array.isArray(x.options) ? x.options : Object.entries(obj(x.options)).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
    const options = listed.map((o, i) => ({ key: 'ABCDEF'[i], text: typeof o === 'object' ? str(obj(o).text) || str(obj(o).content) : str(o), image: str(obj(o).image) || undefined })).filter((o) => o.text || o.image);
    const rough = x.answer ?? x.correctAnswer ?? x.correct;
    const answer = (Array.isArray(rough) ? rough : [rough]).map((a) => (typeof a === 'number' && options.length ? 'ABCDEF'[a] : str(a).trim()));
    const kind: Kind = (['single', 'multiple', 'true_false', 'short'] as const).find((k) => k === x.kind) ?? (options.length ? (answer.length > 1 ? 'multiple' : 'single') : 'short');
    return {
      ...(known ? { topicId: known.id } : { newTopic: { subject: str(t.subject) || 'Kimia', module: str(t.module) || ownModule, name: wanted } }), kind, options, answer, stem: str(x.stem) || str(x.question) || str(x.content), intro: str(x.intro) || str(x.stimulus),
      explanation: str(x.explanation), media: x.media ?? [], explanationMedia: x.explanationMedia ?? [], level: Number(x.level) || LEVEL[str(x.difficulty)] || 2, usedFor: ['practice', 'exam', 'both'].includes(str(x.usedFor)) ? x.usedFor : 'both',
    };
  });
}
