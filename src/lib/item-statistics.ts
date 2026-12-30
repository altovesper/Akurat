/** Classical test statistics for the admin pages. Pure functions, so the numbers can be tested. */

export interface Summary {
  n: number;
  mean: number;
  median: number;
  sd: number;
  q1: number;
  q3: number;
  min: number;
  max: number;
}
const round = (v: number, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const variance = (v: number[]) => {
  const m = mean(v);
  return v.reduce((sum, x) => sum + (x - m) ** 2, 0) / v.length;
};
function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low);
}

export function summarize(values: number[]): Summary | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  // Sample SD: these people stand for everyone who could sit the exam.
  const sd = v.length > 1 ? Math.sqrt((variance(v) * v.length) / (v.length - 1)) : 0;
  return { n: v.length, mean: round(mean(v)), median: round(quantile(v, 0.5)), sd: round(sd), q1: round(quantile(v, 0.25)), q3: round(quantile(v, 0.75)), min: v[0], max: v[v.length - 1] };
}

export function correlation(x: number[], y: number[]): number | null {
  if (x.length < 3) return null;
  const [mx, my] = [mean(x), mean(y)];
  const [sx, sy] = [Math.sqrt(variance(x)), Math.sqrt(variance(y))];
  if (!sx || !sy) return null;
  return x.reduce((sum, v, i) => sum + (v - mx) * (y[i] - my), 0) / x.length / (sx * sy);
}

/** KR-20 for one form: every row is a person, every column a question (1 right, 0 wrong). */
export function kr20(rows: number[][]): number | null {
  const items = rows[0]?.length ?? 0;
  if (items < 3 || rows.length < 10) return null;
  const total = variance(rows.map((r) => r.reduce((a, b) => a + b, 0)));
  if (!total) return null;
  let pq = 0;
  for (let i = 0; i < items; i++) {
    const p = mean(rows.map((r) => r[i]));
    pq += p * (1 - p);
  }
  return round((items / (items - 1)) * (1 - pq / total), 2);
}

/** One set of questions that one person answered together, such as a paper or a stage. */
export interface Block {
  /** People with the same `form` answered the same questions. */
  form: string;
  answers: Array<{ item: string; right: boolean; option?: string | null; ms?: number | null }>;
}
export type Verdict = 'thin' | 'key' | 'hard' | 'easy' | 'weak' | 'good';
export interface ItemStat {
  id: string;
  n: number;
  /** Share that answered right. */
  p: number;
  /** Correlation between this question and the rest of the same block. */
  r: number | null;
  seconds: number | null;
  /** How many people chose each answer. */
  picks: Record<string, number>;
  verdict: Verdict;
}
/** Fewer answers than this say nothing reliable about a question. */
export const ENOUGH = 15;

export function verdictOf(n: number, p: number, r: number | null): Verdict {
  if (n < ENOUGH) return 'thin';
  // Slightly below zero is still chance; clearly below it means the strong ones choose another answer.
  if (r !== null && r <= -0.1) return 'key';
  if (p < 0.2) return 'hard';
  if (p > 0.9) return 'easy';
  if (r !== null && r < 0.2) return 'weak';
  return 'good';
}

export function itemStatistics(blocks: Block[]): ItemStat[] {
  const items = new Map<string, { right: number[]; rest: number[]; options: Record<string, number>; ms: number[] }>();
  for (const { answers } of blocks) {
    const score = answers.reduce((sum, a) => sum + Number(a.right), 0);
    for (const a of answers) {
      const item = items.get(a.item) ?? { right: [], rest: [], options: {}, ms: [] };
      item.right.push(Number(a.right));
      item.rest.push(answers.length > 1 ? (score - Number(a.right)) / (answers.length - 1) : 0);
      if (a.option) item.options[a.option] = (item.options[a.option] ?? 0) + 1;
      if (a.ms) item.ms.push(a.ms);
      items.set(a.item, item);
    }
  }
  return Array.from(items, ([id, x]) => {
    const n = x.right.length;
    const p = mean(x.right);
    const r = correlation(x.right, x.rest);
    const ms = x.ms.sort((a, b) => a - b);
    return { id, n, p: round(p, 3), r: r === null ? null : round(r, 2), seconds: ms.length ? Math.round(quantile(ms, 0.5) / 1000) : null, picks: x.options, verdict: verdictOf(n, p, r) };
  });
}

/** Reliability of every form with enough complete answer sheets. */
export function reliability(blocks: Block[]): Array<{ form: string; n: number; items: number; kr20: number }> {
  const forms = new Map<string, Block[]>();
  for (const b of blocks) forms.set(b.form, [...(forms.get(b.form) ?? []), b]);
  return Array.from(forms, ([form, sheets]) => {
    const order = Array.from(new Set(sheets.flatMap((b) => b.answers.map((a) => a.item))));
    const rows = sheets.map((b) => {
      const right = new Map(b.answers.map((a) => [a.item, Number(a.right)]));
      return order.map((id) => right.get(id) ?? 0);
    });
    const value = kr20(rows);
    return value === null ? null : { form, n: rows.length, items: order.length, kr20: value };
  }).filter((x): x is { form: string; n: number; items: number; kr20: number } => x !== null);
}
