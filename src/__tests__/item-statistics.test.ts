import { describe, expect, it } from 'vitest';
import { itemStatistics, kr20, reliability, summarize, verdictOf, type Block } from '@/lib/item-statistics';

/** Ten questions of rising difficulty; person k gets the first k right. */
const ladder = (people: number): Block[] =>
  Array.from({ length: people }, (_, k) => ({ form: 'a', answers: Array.from({ length: 10 }, (_, i) => ({ item: `q${i}`, right: i < k % 11, option: i < k % 11 ? 'A' : 'B', ms: 30_000 })) }));

describe('summarize', () => {
  it('gives the usual figures', () => {
    expect(summarize([2, 4, 4, 4, 5, 5, 7, 9])).toMatchObject({ n: 8, mean: 5, median: 4.5, sd: 2.1, min: 2, max: 9 });
  });
  it('has nothing to say about nobody', () => expect(summarize([])).toBeNull());
  it('handles one person', () => expect(summarize([70])).toMatchObject({ n: 1, mean: 70, median: 70, sd: 0 }));
});

describe('kr20', () => {
  it('is high when questions agree', () => expect(reliability(ladder(33))[0].kr20).toBeGreaterThan(0.8));
  it('needs ten people', () => expect(kr20([[1, 0, 1], [0, 1, 1]])).toBeNull());
  it('is nothing when everyone scores the same', () => expect(kr20(Array.from({ length: 12 }, () => [1, 1, 1]))).toBeNull());
});

describe('itemStatistics', () => {
  it('reads difficulty, discrimination and choices', () => {
    const stats = itemStatistics(ladder(33));
    const middle = stats.find((s) => s.id === 'q4')!;
    expect(middle.n).toBe(33);
    expect(middle.p).toBeCloseTo(6 / 11, 2);
    expect(middle.r).toBeGreaterThan(0.6);
    expect(middle.picks).toEqual({ A: 18, B: 15 });
    expect(middle.seconds).toBe(30);
  });
  it('spots a wrong key: the strong ones miss it', () => {
    const blocks = ladder(33).map((b) => ({ ...b, answers: b.answers.map((a) => (a.item === 'q4' ? { ...a, right: !a.right } : a)) }));
    expect(itemStatistics(blocks).find((s) => s.id === 'q4')!.verdict).toBe('key');
  });
});

describe('verdictOf', () => {
  it.each([[5, 0.5, 0.5, 'thin'], [40, 0.5, -0.1, 'key'], [40, 0.5, -0.05, 'weak'], [40, 0.1, 0.3, 'hard'], [40, 0.95, 0.3, 'easy'], [40, 0.5, 0.1, 'weak'], [40, 0.5, 0.4, 'good'], [40, 1, null, 'easy']] as const)('%s answers, p %s, r %s is %s', (n, p, r, verdict) => expect(verdictOf(n, p, r)).toBe(verdict));
});
