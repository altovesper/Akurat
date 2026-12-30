import type { CSSProperties } from 'react';

/** Colours of one dot board. `faint` is the empty side of a stroke, `rest` the dots without a shape. */
export interface Shade {
  ground: string;
  rest: string;
  faint: string;
  lit: string;
  text: string;
}

const BASE: Record<string, Shade> = {
  ungu: { ground: '#5b2be0', rest: '#7a55ea', faint: '#9b80f2', lit: '#fec41f', text: '#ffffff' },
  biru: { ground: '#175cf0', rest: '#4980f6', faint: '#7ba5fa', lit: '#fec41f', text: '#ffffff' },
  merah: { ground: '#d8322a', rest: '#e5625b', faint: '#f18d86', lit: '#fec41f', text: '#ffffff' },
  malam: { ground: '#1b0c55', rest: '#38277c', faint: '#6f5cbd', lit: '#fec41f', text: '#ffffff' },
  kuning: { ground: '#fec41f', rest: '#e8a900', faint: '#c98d00', lit: '#150c3a', text: '#150c3a' },
  polos: { ground: '#ffffff', rest: '#e9e5f4', faint: '#ddd7ee', lit: '#a99fc9', text: '#150c3a' },
  // Pale versions: not done yet, but the colour is already recognisable.
  'ungu-m': { ground: '#efeafd', rest: '#ddd2f9', faint: '#cfc1f8', lit: '#8a67ee', text: '#150c3a' },
  'biru-m': { ground: '#e6eeff', rest: '#cddcfd', faint: '#bcd2fc', lit: '#5a8df6', text: '#150c3a' },
  'merah-m': { ground: '#ffecea', rest: '#fbd6d3', faint: '#f8c4c0', lit: '#ec6f68', text: '#150c3a' },
  'malam-m': { ground: '#ebe8f6', rest: '#d5cfea', faint: '#c4bbe6', lit: '#6b58b8', text: '#150c3a' },
  'kuning-m': { ground: '#fff3cf', rest: '#fbe3a0', faint: '#f3d277', lit: '#dd9c00', text: '#150c3a' },
};

/** The colours offered in every colour picker. The names are also what the database stores. */
export const COLORS = [
  ['ungu', 'Ungu'],
  ['biru', 'Biru'],
  ['merah', 'Merah'],
  ['malam', 'Malam'],
  ['kuning', 'Kuning'],
] as const;

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (from: string, to: string, amount: number) =>
  '#' + parts(from).map((v, i) => Math.round(v + (parts(to)[i] - v) * amount).toString(16).padStart(2, '0')).join('');
const luminance = (hex: string) => {
  const [r, g, b] = parts(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const custom = new Map<string, Shade>();
/** A colour the teacher picked: text and shapes are chosen so they stay readable on it. */
function fromHex(name: string): Shade {
  const hex = name.slice(0, 7);
  if (name.endsWith('-m')) return { ground: mix(hex, '#ffffff', 0.88), rest: mix(hex, '#ffffff', 0.74), faint: mix(hex, '#ffffff', 0.6), lit: mix(hex, '#ffffff', 0.25), text: '#150c3a' };
  const light = contrast('#ffffff', hex) >= 4.5;
  const text = light ? '#ffffff' : '#150c3a';
  return { ground: hex, rest: mix(hex, text, 0.18), faint: mix(hex, text, 0.42), lit: contrast('#fec41f', hex) >= 2.6 ? '#fec41f' : text, text };
}

export function shade(name: string): Shade {
  if (BASE[name]) return BASE[name];
  if (!/^#[0-9a-f]{6}(-m)?$/i.test(name)) return BASE.ungu;
  const known = custom.get(name) ?? fromHex(name);
  custom.set(name, known);
  return known;
}

/** Old classes and materials have no colour yet: derive one that never changes. */
export function colorOf(color: string, seed: string): string {
  if (color) return color;
  let hash = 0;
  for (const c of seed) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length][0];
}

/** CSS variables for everything that sits on, or next to, a board of this colour. */
export function tint(name: string): CSSProperties {
  const s = shade(name);
  const pale = shade(name === 'polos' ? 'ungu-m' : `${name}-m`);
  return {
    '--fk': contrast(s.lit, s.ground) >= 4.5 ? s.lit : s.text,
    '--bg': s.ground,
    '--teks': s.text,
    '--fg': s.lit,
    '--sm': pale.ground,
    '--dm': pale.rest,
  } as CSSProperties;
}
