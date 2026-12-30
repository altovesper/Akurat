import { existsSync } from 'fs';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { stillUnsent } from '@/features/classroom/exam/unsent';
import { COVERS, coverUrl } from '@/features/classroom/ui/covers';
import { atomsOf, isBalanced, molarMass, reaction } from '@/features/classroom/ui/molecule';
import { tidyCode } from '@/server/schools';

vi.mock('@/lib/firebase-admin', () => ({ adminAuth: {}, adminDb: {} }));

describe('chemistry used by the lesson experiments', () => {
  it('counts atoms, brackets included', () => {
    expect(atomsOf('H2O')).toEqual({ H: 2, O: 1 });
    expect(atomsOf('Ca(OH)2')).toEqual({ Ca: 1, O: 2, H: 2 });
  });
  it('adds up molar mass', () => {
    expect(molarMass('CaCO3')).toBeCloseTo(100);
    expect(molarMass('NaCl')).toBeCloseTo(58.5);
  });
  it('knows a balanced equation from an unbalanced one', () => {
    expect(isBalanced(['H2', 'O2'], ['H2O'], [2, 1, 2])).toBe(true);
    expect(isBalanced(['H2', 'O2'], ['H2O'], [1, 1, 1])).toBe(false);
  });
  it('finds what runs out first', () => {
    const result = reaction([4, 1], [2, 1]);
    expect(result.runs).toBe(1);
    expect(result.first).toEqual([1]);
  });
});

describe('answers waiting to be sent', () => {
  const sent = { answers: { a: ['A'], b: ['B'] }, marked: {}, unsent: ['a', 'b'] };
  it('clears what has arrived', () => {
    expect(stillUnsent({ ...sent }, sent)).toEqual([]);
  });
  it('keeps an answer changed while the save was on its way', () => {
    expect(stillUnsent({ ...sent, answers: { a: ['C'], b: ['B'] } }, sent)).toEqual(['a']);
  });
  it('keeps a mark set in the meantime and questions that were not part of the save', () => {
    expect(stillUnsent({ answers: { ...sent.answers, c: ['D'] }, marked: { b: true }, unsent: ['a', 'b', 'c'] }, sent)).toEqual(['b', 'c']);
  });
});

describe('school codes and covers', () => {
  it('reads a code the way people type it', () => {
    expect(tidyCode(' abcd-ef 12 ')).toBe('ABCDEF12');
    expect(tidyCode(undefined)).toBe('');
  });
  it('has a file for every cover in the stock', () => {
    for (const c of COVERS) expect(existsSync(join(process.cwd(), 'public', coverUrl(c.id))), c.id).toBe(true);
  });
});
