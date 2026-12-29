import { LABS, type Block, type Lab } from '@/features/classroom/types';
import { Refused } from './session';

export type Input = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function text(value: unknown, label: string, max = 500, optional = false): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean && !optional) throw new Refused(`${label} belum diisi.`);
  if (clean.length > max) throw new Refused(`${label} terlalu panjang, paling banyak ${max} huruf.`);
  return clean;
}
export function id(value: unknown, label = 'Data'): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Refused(`${label} tidak ditemukan.`, 404);
  return value;
}
export const maybeId = (value: unknown) => (typeof value === 'string' && UUID.test(value) ? value : null);
export function whole(value: unknown, label: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Refused(`${label} harus antara ${min} dan ${max}.`);
  return n;
}
export function score(value: unknown, max: number): number {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (value === '' || value === null || !Number.isFinite(n) || n < 0 || n > max) throw new Refused(`Nilai harus antara 0 dan ${max}.`);
  return Math.round(n * 100) / 100;
}
export function moment(value: unknown, label: string, optional = false): string | null {
  if ((value === null || value === undefined || value === '') && optional) return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new Refused(`${label} belum benar.`);
  return date.toISOString();
}
export function day(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Refused('Harinya belum dipilih.');
  return value;
}
export function pick<T extends string>(value: unknown, choices: readonly T[], label: string): T {
  if (!choices.includes(value as T)) throw new Refused(`${label} belum dipilih.`);
  return value as T;
}
export const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export const flag = (value: unknown) => value === true;

/** Only web addresses and our own uploads. This keeps `javascript:` and `data:` links out of every page. */
export function address(value: unknown, label = 'Tautan'): string {
  const raw = text(value, label, 2000);
  if (/^\/(api\/files\/content|covers|lessons)\/[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]+)?$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    /* handled below */
  }
  throw new Refused(`${label} harus diawali https://`);
}

const words = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

/** Keeps the block kinds the editor knows and drops everything else. */
export function blocks(value: unknown, label = 'Isi'): Block[] {
  const items = list(value);
  if (items.length > 60) throw new Refused(`${label} terlalu banyak bagiannya.`);
  return items.flatMap((item): Block[] => {
    const b = (item ?? {}) as Record<string, unknown>;
    switch (b.type) {
      case 'text':
      case 'markdown':
        return [{ type: b.type, text: words(b.text, 60_000) }];
      case 'formula':
        return words(b.text, 2000).trim() ? [{ type: 'formula', text: words(b.text, 2000) }] : [];
      case 'image':
        return [{ type: 'image', url: address(b.url, 'Alamat gambar'), caption: words(b.caption, 300), ...(b.size === 'k' || b.size === 'p' ? { size: b.size } : {}) }];
      case 'video':
        return [{ type: 'video', url: address(b.url, 'Tautan video'), caption: words(b.caption, 300) }];
      case 'link':
        return [{ type: 'link', url: address(b.url), caption: words(b.caption, 300) }];
      case 'table':
        return [{ type: 'table', rows: list(b.rows).slice(0, 60).map((row) => list(row).slice(0, 12).map((cell) => words(cell, 500))) }];
      case 'board':
        return b.board && typeof b.board === 'object' && JSON.stringify(b.board).length < 4000 ? [{ type: 'board', board: b.board as never }] : [];
      case 'note':
        return words(b.text, 2000).trim() ? [{ type: 'note', text: words(b.text, 2000) }] : [];
      case 'example':
        return [{ type: 'example', stem: words(b.stem, 2000), steps: list(b.steps).slice(0, 10).map((s) => words(s, 1000)), answer: words(b.answer, 500) }];
      case 'lab':
        return LABS.includes((b.lab as Lab | undefined)?.kind as Lab['kind']) && JSON.stringify(b.lab).length < 1000 ? [{ type: 'lab', lab: b.lab as Lab }] : [];
      case 'question':
        return [{ type: 'question', stem: words(b.stem, 2000), options: list(b.options).slice(0, 6).map((o) => words(o, 500)), answer: Number(b.answer) || 0, explanation: words(b.explanation, 2000) }];
      default:
        return [];
    }
  });
}
