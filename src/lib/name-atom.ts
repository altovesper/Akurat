import type { Element } from '@/components/landing/dots/shapes';

const TABLE: [string, string, number][] = [
  ['H', 'Hidrogen', 0], ['He', 'Helium', 2], ['Li', 'Litium', 4], ['Be', 'Berilium', 5], ['B', 'Boron', 6],
  ['C', 'Karbon', 6], ['N', 'Nitrogen', 7], ['O', 'Oksigen', 8], ['F', 'Fluorin', 10], ['Ne', 'Neon', 10],
  ['Na', 'Natrium', 12], ['Mg', 'Magnesium', 12], ['Al', 'Aluminium', 14], ['Si', 'Silikon', 14], ['P', 'Fosforus', 16],
  ['S', 'Sulfur', 16], ['Cl', 'Klorin', 18], ['Ar', 'Argon', 22], ['K', 'Kalium', 20], ['Ca', 'Kalsium', 20],
];

/** First name, tidied for a headline. */
export function firstName(full: string): string {
  const word = full.trim().split(/\s+/)[0]?.replace(/[~*]/g, '') ?? '';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export const letters = (name: string) => (name.match(/\p{L}/gu) ?? []).length;

/** The element whose atomic number is the number of letters in the name, up to calcium. */
export function atomOfName(name: string): Element | null {
  const p = Math.min(TABLE.length, letters(name));
  if (!p) return null;
  const [sym, label, n] = TABLE[p - 1];
  const shells: number[] = [];
  let left = p;
  [2, 8, 8, 2].forEach((room) => { if (left > 0) { shells.push(Math.min(room, left)); left -= room; } });
  return { sym, name: label, p, n, shells };
}

const KEY = 'ak:nama';

/** Remembers the first name on this device only, so the next visit can say hello. */
export function keepName(full?: string | null) {
  const name = firstName(full ?? '');
  try { if (name) localStorage.setItem(KEY, name.slice(0, 24)); } catch { /* storage is off */ }
}
export function keptName(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
export function dropName() {
  try { localStorage.removeItem(KEY); } catch { /* storage is off */ }
}
