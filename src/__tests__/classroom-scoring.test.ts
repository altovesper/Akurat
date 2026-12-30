import { describe, expect, it } from 'vitest';
import { adaptiveScore, isFilled, isRight, secondLevel, thirdLevel, understanding } from '@/features/classroom/scoring';

describe('answers', () => {
  it('reads commas, dots and spaces in short answers as the same number', () => {
    expect(isRight('short', ['12,5'], [' 12.5 '])).toBe(true);
    expect(isRight('short', ['tujuh', '7'], ['7'])).toBe(true);
    expect(isRight('short', ['7'], [' '])).toBe(false);
  });
  it('needs every right option and no other', () => {
    expect(isRight('multiple', ['A', 'C'], ['C', 'A'])).toBe(true);
    expect(isRight('multiple', ['A', 'C'], ['A'])).toBe(false);
    expect(isRight('multiple', ['A', 'C'], ['A', 'B', 'C'])).toBe(false);
  });
  it('never counts a missing answer as right', () => {
    expect(isRight('single', ['A'], null)).toBe(false);
    expect(isRight('single', [], ['A'])).toBe(false);
    expect(isFilled([''])).toBe(false);
  });
});

describe('adaptive exam', () => {
  it('moves up after a right answer and down after a wrong one', () => {
    expect([secondLevel(true), secondLevel(false)]).toEqual([6, 2]);
    expect([thirdLevel(true, true), thirdLevel(true, false), thirdLevel(false, true), thirdLevel(false, false)]).toEqual([7, 5, 3, 1]);
  });
  it('keeps the 0 to 120 scale', () => {
    const all = (ok: boolean, levels: number[]) => levels.map((level) => ({ level, ok }));
    expect(adaptiveScore([all(true, [4, 6, 7])])).toBe(120);
    expect(adaptiveScore([all(false, [4, 2, 1])])).toBe(0);
    expect(adaptiveScore([all(true, [4, 6, 7]), all(false, [4, 2, 1])])).toBe(60);
    expect(adaptiveScore([])).toBe(0);
  });
  it('tells a misconception apart from a gap', () => {
    expect(understanding([true, true, true], true)).toBe('paham');
    expect(understanding([false, true, true], null)).toBe('sebagian');
    expect(understanding([true, false, false], false)).toBe('menebak');
    expect(understanding([false, false, false], true)).toBe('miskonsepsi');
    expect(understanding([false, false, false], false)).toBe('belum');
  });
});
