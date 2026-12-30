'use client';

import { FC, useState } from 'react';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox } from '@/features/classroom/ui/kit';
import { count, decimal } from '../format';
import { Bar, Choice, has, Loading, Nothing, Page, Part, Table } from '../ui';

interface Health {
  status: string;
  provider: string;
  latencyMs: number;
  checkedAt: string;
  sizeBytes: number;
  pool: { total: number; idle: number; waiting: number; max: number };
  collections: Array<{ name: string; count: number }>;
  tables: Array<{ name: string; rows: number; bytes: number }>;
  backup: { reason: string };
  migrations: { reason: string };
}
const size = (b: number) => (b >= 1_073_741_824 ? `${decimal(b / 1_073_741_824)} GB` : b >= 1_048_576 ? `${decimal(b / 1_048_576)} MB` : `${decimal(b / 1024, 0)} kB`);
/** What a table holds, for someone who has not read the schema. */
const HOLDS: Record<string, string> = {
  documents: 'Data AKURAT Exam dan catatan sistem',
  users: 'Akun sekolah',
  schools: 'Sekolah',
  school_teachers: 'Guru di sekolah',
  classes: 'Kelas',
  class_members: 'Siswa di kelas',
  class_activities: 'Aktivitas kelas',
  class_materials: 'Materi yang dibagikan ke kelas',
  class_messages: 'Pesan kelas',
  direct_messages: 'Pesan pribadi',
  subjects: 'Mata pelajaran',
  modules: 'Bab',
  topics: 'Kompetensi',
  materials: 'Materi',
  material_sections: 'Bagian materi',
  material_reads: 'Bacaan siswa',
  media: 'Gambar dan berkas',
  questions: 'Soal sekolah',
  question_answers: 'Pilihan jawaban',
  question_reviews: 'Penilaian usulan soal',
  exams: 'Ujian sekolah',
  exam_codes: 'Kode ujian',
  exam_questions: 'Soal di dalam ujian',
  exam_question_answers: 'Kunci soal ujian',
  attempts: 'Pengerjaan siswa',
  attempt_answers: 'Jawaban siswa',
  attempt_marks: 'Nilai tiap jawaban',
  attempt_events: 'Kejadian saat ujian',
  assignments: 'Tugas',
  submissions: 'Tugas terkumpul',
  grade_entries: 'Buku nilai',
  practice_attempts: 'Latihan',
  notifications: 'Pemberitahuan',
  student_notes: 'Catatan siswa',
  study_plan_items: 'Rencana belajar',
  audit_events: 'Catatan perubahan',
  copy_report: 'Laporan pemindahan data lama',
  audit_logs: 'Catatan aktivitas',
  msat_sessions: 'Pengerjaan AKURAT Exam',
  msat_access_code: 'Ujian AKURAT Exam',
  msat_question: 'Soal AKURAT Exam',
  exam_users: 'Peserta AKURAT Exam',
  exam_certificates: 'Sertifikat',
  exam_token_ledger: 'Riwayat token',
  token_orders: 'Pesanan token',
  app_config: 'Pengaturan',
  rate_limits: 'Pembatas permintaan',
  exam_schedules: 'Jadwal ujian lama',
  exam_schedule_tokens: 'Kode ujian lama',
  question_bank: 'Soal sekolah, bentuk lama',
  tp_definitions: 'Tujuan pembelajaran',
};

export const Database: FC = () => {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'tables' | 'documents'>('tables');
  const { data: d, error, mutate } = useAuthSWR<Health>('/api/admin/database', { refreshInterval: 0 });
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    await mutate().catch(() => undefined);
    setChecking(false);
  };
  const again = (
    <button type="button" className="btn l" disabled={checking} onClick={() => void check()}>
      {checking ? 'Memeriksa' : 'Periksa lagi'}
    </button>
  );
  if (!d)
    return (
      <Page title="Basis data" actions={again}>
        {error ? <Nothing title="Basis data tidak menjawab">Aplikasi berjalan, tetapi tidak bisa membaca basis data. Periksa apakah PostgreSQL di server menyala dan alamat sambungannya benar.</Nothing> : <Loading />}
      </Page>
    );
  const busy = d.pool.total - d.pool.idle;
  const rows = view === 'tables' ? d.tables.map((t) => ({ name: t.name, rows: t.rows, bytes: t.bytes })) : d.collections.map((c) => ({ name: c.name, rows: c.count, bytes: 0 }));
  return (
    <Page
      title="Basis data"
      about={`${d.provider} tersambung dan menjawab. Diperiksa pukul ${new Date(d.checkedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.`}
      actions={again}
      facts={[
        { label: 'Waktu jawab', value: `${count(d.latencyMs)} ms`, tone: d.latencyMs > 1500 ? 'warn' : undefined, note: d.latencyMs > 1500 ? 'lambat, periksa beban server' : 'untuk membaca semua ukuran' },
        { label: 'Ukuran', value: size(d.sizeBytes) },
        { label: 'Tabel', value: count(d.tables.length) },
      ]}
    >
      <Part
        title="Sambungan"
        about={d.pool.waiting ? `${count(d.pool.waiting)} permintaan sedang mengantre. Kalau ini sering terjadi, batas sambungannya perlu dinaikkan.` : 'Satu titik satu sambungan ke basis data. Tidak ada permintaan yang mengantre.'}
      >
        <p className="a-pool">
          <span className="dots" aria-hidden="true">
            {Array.from({ length: d.pool.max }, (_, i) => (
              <i key={i} className={i < busy ? 'on' : i < d.pool.total ? 'idle' : ''} />
            ))}
          </span>
          {count(busy)} dipakai, {count(d.pool.idle)} siap, batas {count(d.pool.max)}
        </p>
      </Part>
      <Part title="Isi">
        <Bar>
          <SearchBox value={query} onChange={setQuery} label="Cari tabel atau isinya" />
          <Choice
            label="Tampilkan"
            value={view}
            onChange={(v) => setView(v)}
            options={[
              ['tables', 'Tabel', d.tables.length],
              ['documents', 'Isi tabel documents', d.collections.length],
            ]}
          />
        </Bar>
        <Table
          key={view}
          label="Isi basis data"
          rows={rows.filter((r) => has(query, r.name, HOLDS[r.name]))}
          id={(r) => r.name}
          first={{ key: view === 'tables' ? 'ukuran' : 'baris', down: true }}
          empty={<Nothing title="Tidak ada yang cocok" />}
          columns={[
            { key: 'nama', label: 'Nama', sort: (r) => r.name, cell: (r) => <code>{r.name}</code> },
            { key: 'isi', label: 'Berisi', wide: true, cell: (r) => HOLDS[r.name] ?? 'Belum diberi keterangan' },
            { key: 'baris', label: 'Baris', align: 'right', sort: (r) => r.rows, cell: (r) => count(r.rows) },
            ...(view === 'tables' ? [{ key: 'ukuran', label: 'Ukuran', align: 'right' as const, sort: (r: { bytes: number }) => r.bytes, cell: (r: { bytes: number }) => size(r.bytes) }] : []),
          ]}
        />
      </Part>
      <Part title="Yang diurus di server">
        <dl className="a-facts">
          <dt>Cadangan</dt>
          <dd>{d.backup.reason}</dd>
          <dt>Perubahan struktur</dt>
          <dd>{d.migrations.reason}</dd>
        </dl>
      </Part>
    </Page>
  );
};
