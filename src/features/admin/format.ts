/** Times arrive as ISO text, milliseconds, or the {seconds} shape of the older records. */
export type Moment = string | number | Date | { seconds?: number; _seconds?: number } | null | undefined;

export function millis(value: Moment): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object') {
    const seconds = value.seconds ?? value._seconds;
    return typeof seconds === 'number' ? seconds * 1000 : null;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}
const ZONE = { timeZone: 'Asia/Jakarta' } as const;
const say = (value: Moment, options: Intl.DateTimeFormatOptions, none = 'Belum ada') => {
  const ms = millis(value);
  return ms === null ? none : new Intl.DateTimeFormat('id-ID', { ...options, ...ZONE }).format(ms);
};
export const day = (value: Moment, none?: string) => say(value, { day: 'numeric', month: 'short', year: 'numeric' }, none);
export const shortDay = (value: Moment, none?: string) => say(value, { day: 'numeric', month: 'short' }, none);
export const clock = (value: Moment, none?: string) => say(value, { hour: '2-digit', minute: '2-digit' }, none);
export const dayClock = (value: Moment, none?: string) => {
  const ms = millis(value);
  return ms === null ? (none ?? 'Belum ada') : `${shortDay(ms)}, ${clock(ms)}`;
};
export function ago(value: Moment, now = Date.now()): string {
  const ms = millis(value);
  if (ms === null) return 'Belum pernah';
  const minutes = Math.floor((now - ms) / 60_000);
  if (minutes < 1) return 'Baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  if (minutes < 1440 * 7) return `${Math.floor(minutes / 1440)} hari lalu`;
  return day(ms);
}
export const count = (value: number) => value.toLocaleString('id-ID');
/** 12.5 is written 12,5. */
export const decimal = (value: number, digits = 1) => value.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: digits });
export const rupiah = (value: number) => `Rp${count(value)}`;
/** For <input type="datetime-local">, in the viewer's own zone. */
export function localInput(value: Moment): string {
  const ms = millis(value);
  if (ms === null) return '';
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
