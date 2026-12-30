/** Plain words for the codes the records keep. */
import type { AttentionItem } from '@/lib/admin-attention';
import type { Moment } from './format';

export const ROLE: Record<string, string> = { student: 'Siswa', teacher: 'Guru', admin: 'Admin', exam_user: 'Peserta Exam', exam: 'Peserta Exam', system: 'Sistem' };

interface Waiting {
  title: string;
  detail: string;
  verb: string;
}
const WAITING: Record<string, Waiting> = {
  payments: { title: 'pembayaran menunggu dicocokkan', detail: 'Samakan nominalnya dengan mutasi QRIS.', verb: 'Cocokkan' },
  anomalies: { title: 'sesi ujian perlu ditinjau', detail: 'Ada kejadian tidak biasa saat ujian.', verb: 'Tinjau' },
  verifications: { title: 'peserta menunggu verifikasi', detail: 'Periksa foto dan nomor identitasnya.', verb: 'Verifikasi' },
  'msat-live': { title: 'peserta sedang mengerjakan AKURAT Exam', detail: 'Buka pantauan langsung.', verb: 'Pantau' },
  'school-live': { title: 'siswa sedang mengerjakan ujian sekolah', detail: 'Lihat sesi yang berjalan.', verb: 'Lihat' },
  unpaid: { title: 'pesanan token belum dibayar', detail: 'Belum perlu tindakan.', verb: 'Lihat' },
};
export const waiting = (item: AttentionItem): Waiting => WAITING[item.key] ?? { title: item.title.replace(/^\d+ /, ''), detail: item.detail, verb: 'Buka' };

export interface AuditLog {
  id: string;
  action: string;
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  actorRole?: string;
  targetId?: string;
  targetType?: string;
  targetName?: string;
  details?: Record<string, unknown>;
  timestamp?: Moment;
}
const ACTION: Record<string, string> = {
  create_user: 'Membuat akun',
  create_user_google: 'Mendaftar lewat Google',
  update_user: 'Mengubah akun',
  delete_user: 'Menghapus akun',
  change_role: 'Mengganti peran',
  toggle_active: 'Menyalakan atau mematikan akun',
  activate_exam_account: 'Membuka akun peserta',
  delete_own_account: 'Menghapus akunnya sendiri',
  verify_exam_user: 'Memverifikasi peserta',
  adjust_exam_tokens: 'Mengubah saldo token',
  create_question: 'Menambah soal',
  update_question: 'Mengubah soal',
  delete_question: 'Menghapus soal',
  create_material: 'Menambah materi',
  update_material: 'Mengubah materi',
  delete_material: 'Menghapus materi',
  create_taxonomy: 'Menambah struktur pelajaran',
  update_taxonomy: 'Mengubah struktur pelajaran',
  update_config: 'Mengubah pengaturan',
  create_msat_question: 'Menambah soal Exam',
  import_msat_questions: 'Mengimpor soal Exam',
  update_msat_question: 'Mengubah soal Exam',
  delete_msat_question: 'Menghapus soal Exam',
  create_msat_exam: 'Membuat ujian Exam',
  join_msat_exam: 'Masuk ke ujian Exam',
  complete_msat_exam: 'Menyelesaikan ujian Exam',
  msat_exam_activate: 'Mengaktifkan ujian Exam',
  msat_exam_auto_close: 'Ujian Exam ditutup otomatis',
  msat_exam_deactivate: 'Menonaktifkan ujian Exam',
  msat_exam_start: 'Memulai ujian Exam',
  msat_exam_skip_break: 'Melewati jeda peserta',
  msat_exam_skip_break_all: 'Melewati semua jeda',
  msat_exam_release_result: 'Membuka satu hasil',
  msat_exam_release_results_all: 'Membuka semua hasil',
  msat_exam_update_schedule: 'Mengubah jadwal ujian Exam',
  msat_exam_terminate_session: 'Menghentikan sesi peserta',
  msat_exam_cancel_session: 'Membatalkan sesi peserta',
  review_anomaly_dismissed: 'Menyatakan sesi wajar',
  review_anomaly_confirmed: 'Menyatakan sesi melanggar',
  review_anomaly_reopen: 'Membuka lagi tinjauan',
  approve_certificate: 'Menyetujui sertifikat',
  send_certificate: 'Mengirim sertifikat',
  revoke_certificate: 'Mencabut sertifikat',
  restore_certificate: 'Memulihkan sertifikat',
  confirm_token_order: 'Mengonfirmasi pembayaran',
  reject_token_order: 'Menolak pembayaran',
  approve_payment: 'Mengonfirmasi pembayaran',
  reject_payment: 'Menolak pembayaran',
  school_create: 'Membuat sekolah',
  school_rename: 'Mengganti nama sekolah',
  school_place: 'Menempatkan guru',
  school_renewCode: 'Mengganti kode sekolah',
  school_archive: 'Mengarsipkan sekolah',
  school_restore: 'Memulihkan sekolah',
  create_classes: 'Membuat kelas',
  update_classes: 'Mengubah kelas',
  delete_classes: 'Menghapus kelas',
  update_schedules: 'Mengubah jadwal ujian',
  delete_schedules: 'Menghapus jadwal ujian',
  delete_sessions: 'Menghapus sesi ujian',
  update_question_bank: 'Mengubah soal',
  approve_question: 'Menyetujui soal usulan guru',
  reject_question: 'Menolak soal usulan guru',
  update_token_paywall: 'Mengubah token berbayar',
  update_payment_settings: 'Mengubah pembayaran QRIS',
  delete_question_bank: 'Menghapus soal',
  create_question_bank: 'Menambah soal',
};
export const actionWords = (action: string) => ACTION[action] ?? action.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** The one detail that tells which thing it was. */
export function targetWords(log: AuditLog): string {
  if (log.targetName) return log.targetName;
  const d = log.details ?? {};
  for (const key of ['name', 'title', 'displayName', 'email', 'studentName', 'code', 'stem', 'orderId', 'role', 'newRole', 'reason']) if (typeof d[key] === 'string' && d[key]) return String(d[key]);
  return '';
}
