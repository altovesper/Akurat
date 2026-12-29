import type { Answer, Kind } from './types';

/** "12.5", "12,5" and " 12,5 " are the same answer. */
export const normal = (value: string) => value.toLowerCase().replace(/\s+/g, '').replace(/\./g, ',');

export function isRight(kind: Kind, key: Answer, given: Answer | null | undefined): boolean {
  if (!given?.length || !key.length) return false;
  if (kind === 'short') return !!normal(given[0]) && key.some((k) => normal(k) === normal(given[0]));
  if (kind === 'multiple') return given.length === key.length && key.every((k) => given.includes(k));
  return given[0] === key[0];
}
export const isFilled = (given: Answer | null | undefined) => !!given?.length && given.some((g) => g.trim() !== '');

/* Adaptive exams: three questions per topic, on the seven-level scale. */
export const FIRST_LEVEL = 4;
export const secondLevel = (first: boolean) => (first ? 6 : 2);
export function thirdLevel(first: boolean, second: boolean): number {
  if (first) return second ? 7 : 5;
  return second ? 3 : 1;
}
const WEIGHT: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 3, 5: 3, 6: 4, 7: 5 };
export interface TopicPath {
  level: number;
  ok: boolean;
}
/** 0 to 120, the scale the app has always stored. */
export function adaptiveScore(topics: TopicPath[][]): number {
  if (!topics.length) return 0;
  const percents = topics.map((path) => {
    const max = path.reduce((sum, p) => sum + WEIGHT[p.level], 0);
    return max ? (path.reduce((sum, p) => sum + (p.ok ? WEIGHT[p.level] : 0), 0) / max) * 100 : 0;
  });
  return Math.round((percents.reduce((a, b) => a + b, 0) / topics.length / 100) * 120 * 100) / 100;
}
export type Understanding = 'paham' | 'sebagian' | 'miskonsepsi' | 'menebak' | 'belum';
export const UNDERSTANDING: Record<Understanding, string> = {
  paham: 'Paham',
  sebagian: 'Paham sebagian',
  miskonsepsi: 'Yakin, tapi keliru',
  menebak: 'Menebak',
  belum: 'Belum paham',
};
export function understanding(right: boolean[], sure: boolean | null): Understanding {
  const pattern = right.map((r) => (r ? 'B' : 'S')).join('');
  if (pattern === 'BBB') return 'paham';
  if (['SBB', 'BBS', 'BSB'].includes(pattern)) return 'sebagian';
  if (pattern === 'BSS') return 'menebak';
  if (pattern === 'SSS' && sure) return 'miskonsepsi';
  return 'belum';
}
