import type { IconName } from '@/features/classroom/ui/icons';

export type GroupId = 'umum' | 'sekolah' | 'exam' | 'sistem';
export interface MenuItem {
  href: string;
  label: string;
  icon: IconName;
  /** Other words people may type when looking for this page. */
  also?: string;
}
export interface MenuGroup {
  id: GroupId;
  title: string;
  /** Lit dots of a 3 by 3 board, read left to right. */
  dots: number[];
  items: MenuItem[];
}

export const MENU: MenuGroup[] = [
  {
    id: 'umum',
    title: 'Umum',
    dots: [0, 1, 2, 3, 5, 6, 7, 8],
    items: [
      { href: '/admin', label: 'Ringkasan', icon: 'home', also: 'dashboard beranda utama' },
      { href: '/admin/analytics', label: 'Statistik', icon: 'chart', also: 'analitik nilai mutu soal rata-rata median grafik kr-20 daya beda' },
      { href: '/admin/users', label: 'Semua akun', icon: 'class', also: 'siswa pengguna user civitas peran' },
    ],
  },
  {
    id: 'sekolah',
    title: 'Sekolah',
    dots: [1, 3, 4, 5, 6, 8],
    items: [
      { href: '/admin/schools', label: 'Sekolah dan kode', icon: 'school', also: 'kode guru tempatkan' },
      { href: '/admin/teachers', label: 'Guru', icon: 'person', also: 'pengajar' },
      { href: '/admin/classes', label: 'Kelas', icon: 'pin', also: 'rombel kode gabung' },
      { href: '/admin/taxonomy', label: 'Struktur pelajaran', icon: 'tree', also: 'taksonomi kurikulum mata pelajaran topik' },
      { href: '/admin/content', label: 'Materi', icon: 'material', also: 'konten bacaan' },
      { href: '/admin/questions', label: 'Bank soal', icon: 'question', also: 'soal sekolah latihan' },
      { href: '/admin/ujian', label: 'Ujian sekolah', icon: 'exam', also: 'jadwal sesi hasil kelas' },
    ],
  },
  {
    id: 'exam',
    title: 'AKURAT Exam',
    dots: [2, 4, 5, 6, 7, 8],
    items: [
      { href: '/admin/msat', label: 'Pantauan langsung', icon: 'live', also: 'live monitor msat ujian berjalan' },
      { href: '/admin/msat/create', label: 'Buat ujian', icon: 'add', also: 'msat kode ujian baru' },
      { href: '/admin/msat/questions', label: 'Bank soal Exam', icon: 'question', also: 'msat soal tahap' },
      { href: '/admin/msat/results', label: 'Hasil ujian', icon: 'speed', also: 'skor analisis predikat rilis' },
      { href: '/admin/msat/anomalies', label: 'Perlu ditinjau', icon: 'flag', also: 'anomali curang pelanggaran' },
      { href: '/admin/exam-users', label: 'Peserta', icon: 'identity', also: 'verifikasi identitas exam user' },
      { href: '/admin/payments', label: 'Pembayaran', icon: 'wallet', also: 'order qris bukti bayar' },
      { href: '/admin/tokens', label: 'Token', icon: 'coin', also: 'saldo berbayar' },
      { href: '/admin/certificates', label: 'Sertifikat', icon: 'award', also: 'terbit kirim cabut' },
    ],
  },
  {
    id: 'sistem',
    title: 'Sistem dan pengaturan',
    dots: [1, 3, 4, 5, 7],
    items: [
      { href: '/admin/access', label: 'Admin dan hak akses', icon: 'shield', also: 'permission peran keamanan' },
      { href: '/admin/logs', label: 'Catatan aktivitas', icon: 'history', also: 'audit log trail riwayat' },
      { href: '/admin/database', label: 'Basis data', icon: 'database', also: 'postgres koneksi ukuran' },
      { href: '/admin/cli', label: 'Terminal', icon: 'terminal', also: 'cli perintah ekspor' },
      { href: '/admin/config', label: 'Pengaturan', icon: 'settings', also: 'pemeliharaan pendaftaran zona waktu' },
    ],
  },
];
export const PAGES = MENU.flatMap((group) => group.items.map((item) => ({ ...item, group })));
