/** Dates as people say them. Days are local dates written YYYY-MM-DD, weeks start on Monday. */
export const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const two = (n: number) => String(n).padStart(2, '0');
export const dayKey = (date: Date | string) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
export const fromDay = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => dayKey(new Date());
export const addDays = (key: string, n: number) => {
  const d = fromDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
export const weekday = (key: string) => (fromDay(key).getDay() + 6) % 7;
export const monday = (key: string) => addDays(key, -weekday(key));
export const dayName = (key: string) => DAYS[weekday(key)];
export const shortDay = (key: string) => dayName(key).slice(0, 3);
export const dayNumber = (key: string) => fromDay(key).getDate();
export const shortDate = (value: string) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? fromDay(value) : new Date(value);
  // The year only matters when the date is far away, not in the last week of December.
  const near = Math.abs(d.getTime() - Date.now()) < 183 * 86_400_000;
  const year = near || d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
};
export const clock = (value: string) => {
  const d = new Date(value);
  return `${two(d.getHours())}.${two(d.getMinutes())}`;
};
/** Hari ini, Besok, Kemarin, the weekday within the coming week, or the date. */
export function dayLabel(key: string): string {
  const now = today();
  if (key === now) return 'Hari ini';
  if (key === addDays(now, 1)) return 'Besok';
  if (key === addDays(now, -1)) return 'Kemarin';
  return key > now && key < addDays(monday(now), 7) ? dayName(key) : shortDate(key);
}
export const when = (value: string, withClock = true) => `${dayLabel(dayKey(value))}${withClock ? `, ${clock(value)}` : ''}`;
const soften = (label: string) => label.replace(/^(Hari ini|Besok|Kemarin)/, (x) => x.toLowerCase());
export const whenInside = (value: string, withClock = true) => soften(when(value, withClock));
export const dayInside = (key: string) => soften(dayLabel(key));
export const isPast = (value: string | null | undefined) => !!value && new Date(value).getTime() < Date.now();
export function ago(value: string): string {
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return 'Baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  return when(value);
}
export const countdown = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  return `${h ? `${h}.` : ''}${two(Math.floor((s % 3600) / 60))}.${two(s % 60)}`;
};
/** Local day and clock to the moment the server stores. */
export const moment = (day: string, time: string) => new Date(`${day}T${time || '23:59'}:00`).toISOString();
export const inputClock = (value: string) => clock(value).replace('.', ':');
