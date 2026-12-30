import { describe, expect, it } from 'vitest';
import { DOMAINS, fillPicks, isFull, NODES, nodeAt, nodesOf, noPicks, pickedOf } from '@/lib/exam-path';

const bank = (stage: number, categoryLabel: string, each: number) =>
  DOMAINS.flatMap((cognitiveDomain) => Array.from({ length: each }, (_, i) => ({ id: `${stage}-${categoryLabel}-${cognitiveDomain}-${i}`, stage, categoryLabel, cognitiveDomain })));

describe('exam path', () => {
  it('reads both spellings of the last stage', () => {
    expect(nodesOf({ stage: 3, categoryLabel: 'Medium' })).toEqual(['stage3_medium_tinggi', 'stage3_medium_rendah']);
    expect(nodesOf({ stage: 3, categoryLabel: 'Medium Lebih Rendah' })).toEqual(['stage3_medium_rendah']);
    expect(nodesOf({ stage: 3, categoryLabel: 'Tinggi' })).toEqual(['stage3_lebih_tinggi']);
    expect(nodesOf({ stage: 2, categoryLabel: 'Medium' })).toEqual([]);
  });
  it('places a participant by the levels they were sent to', () => {
    expect(nodeAt(1, ['medium'])).toBe('stage1_medium');
    expect(nodeAt(2, ['medium', 'rendah'])).toBe('stage2_rendah');
    expect(nodeAt(3, ['medium', 'tinggi', 'medium'])).toBe('stage3_medium_tinggi');
    expect(nodeAt(3, ['medium', 'rendah', 'medium'])).toBe('stage3_medium_rendah');
    expect(nodeAt(3, ['medium', 'rendah', 'rendah'])).toBe('stage3_sangat_rendah');
  });
  it('fills a whole exam from the older bank without using a question twice', () => {
    const questions = [...bank(1, 'Medium', 4), ...bank(2, 'Tinggi', 4), ...bank(2, 'Rendah', 4), ...bank(3, 'Tinggi', 4), ...bank(3, 'Medium', 8), ...bank(3, 'Rendah', 4)];
    const picks = fillPicks(noPicks(), questions, NODES);
    expect(NODES.every((n) => isFull(picks, n))).toBe(true);
    const ids = NODES.flatMap((n) => DOMAINS.flatMap((d) => picks[n][d]));
    expect(new Set(ids).size).toBe(84);
  });
  it('keeps what was chosen by hand and stops at four', () => {
    const start = noPicks();
    start.stage1_medium.knowing.push('mine');
    const picks = fillPicks(start, bank(1, 'Medium', 9), ['stage1_medium']);
    expect(picks.stage1_medium.knowing[0]).toBe('mine');
    expect(pickedOf(picks, 'stage1_medium')).toBe(12);
    expect(start.stage1_medium.knowing).toHaveLength(1);
  });
});
