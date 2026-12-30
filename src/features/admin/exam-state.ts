import type { OfficeExam } from '@/server/exam-office';

/** What the status of an exam means for the people who hold its code. */
export function examState(e: OfficeExam, now: number): [string, 'ok' | 'wait' | 'bad' | 'off'] {
  if (e.byItself && e.status === 'inactive') return ['Ditutup otomatis', 'off'];
  if (e.closes && e.closes < now) return ['Sudah ditutup', 'off'];
  if (e.status === 'in_progress') return ['Berjalan', 'ok'];
  if (e.status !== 'active') return ['Tidak aktif', 'off'];
  if (e.opens && e.opens > now) return ['Terjadwal', 'wait'];
  return ['Dibuka', 'ok'];
}
