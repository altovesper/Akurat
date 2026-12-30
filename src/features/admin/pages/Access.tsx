'use client';

import { FC } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { useSheet } from '@/features/classroom/ui/Sheet';
import { Icon } from '@/features/classroom/ui/icons';
import { ago, count } from '../format';
import { Loading, Nothing, Page, Part, State, Table, Trouble } from '../ui';
import { actionWords, targetWords, type AuditLog } from '../words';
import { EditUser, Who, type UserRow } from './Users';

type Reach = true | false | string;
const CAN: Array<[string, Reach, Reach, Reach]> = [
  ['Belajar, latihan, dan mengerjakan ujian', true, 'untuk mencoba', 'untuk mencoba'],
  ['Membuat kelas, tugas, dan ujian sekolah', false, 'kelasnya sendiri', true],
  ['Menilai dan mengekspor nilai', false, 'kelasnya sendiri', true],
  ['Menulis materi dan soal', false, 'miliknya sendiri', true],
  ['Soal bersama untuk semua guru', false, 'mengusulkan', true],
  ['Sekolah, kode guru, dan semua akun', false, false, true],
  ['AKURAT Exam: ujian, hasil, dan pelanggaran', false, false, true],
  ['Pembayaran, token, dan sertifikat', false, false, true],
  ['Catatan aktivitas, basis data, dan pengaturan', false, false, true],
];
const Cell: FC<{ v: Reach }> = ({ v }) =>
  v === true ? (
    <span className="a-can yes">
      <Icon name="check" /> Bisa
    </span>
  ) : v === false ? (
    <span className="a-can">Tidak</span>
  ) : (
    <span className="a-can some">{v.replace(/^./, (c) => c.toUpperCase())}</span>
  );

export const Access: FC = () => {
  const { user } = useAuth();
  const { data, error, mutate } = useAuthSWR<{ users: UserRow[] }>('/api/admin/users');
  const trail = useAuthSWR<{ logs: AuditLog[] }>('/api/admin/audit?limit=400');
  const { open } = useSheet();
  const about = 'Siapa yang memegang akses penuh, apa yang baru saja mereka lakukan, dan batas tiap peran.';
  if (!data)
    return (
      <Page title="Admin dan hak akses" about={about}>
        {error ? <Trouble onRetry={() => void mutate()} /> : <Loading />}
      </Page>
    );
  const admins = data.users.filter((u) => u.role === 'admin');
  const active = admins.filter((u) => u.isActive);
  const teachers = data.users.filter((u) => u.role === 'teacher').length;
  const lastBy = (uid: string) => trail.data?.logs.find((l) => l.actorId === uid);
  const recent = (trail.data?.logs ?? []).filter((l) => l.actorRole === 'admin');
  return (
    <Page
      title="Admin dan hak akses"
      about={about}
      actions={
        <Link className="btn l" href="/admin/users">
          Jadikan akun lain admin
        </Link>
      }
      facts={[
        { label: 'Admin aktif', value: count(active.length) },
        { label: 'Guru', value: count(teachers) },
        { label: 'Siswa', value: count(data.users.length - admins.length - teachers) },
        { label: 'Akun dimatikan', value: count(data.users.filter((u) => !u.isActive).length) },
      ]}
    >
      {active.length <= 1 && (
        <p className="a-alert" role="alert">
          <b>{active.length ? 'Baru ada satu admin aktif.' : 'Tidak ada admin aktif.'}</b> Kalau akun ini terkunci, tidak ada yang bisa mengelola AKURAT. Siapkan satu admin cadangan yang tepercaya.
        </p>
      )}
      <Part title="Admin">
        <Table
          label="Admin"
          rows={admins}
          id={(u) => u.uid}
          size={5}
          onOpen={(u) => open(<EditUser user={u} onDone={() => void mutate()} />, 'sdg')}
          empty={<Nothing title="Tidak ada admin" />}
          columns={[
            { key: 'nama', label: 'Nama', wide: true, sort: (u) => u.displayName, cell: (u) => <Who name={u.uid === user?.uid ? `${u.displayName} (kamu)` : u.displayName} email={u.email} photo={u.photoURL} /> },
            { key: 'status', label: 'Akun', cell: (u) => (u.isActive ? <State tone="ok">Aktif</State> : <State tone="bad">Dimatikan</State>) },
            { key: 'akhir', label: 'Terakhir mengubah sesuatu', extra: true, cell: (u) => (lastBy(u.uid) ? `${actionWords(lastBy(u.uid)!.action)}, ${ago(lastBy(u.uid)!.timestamp)}` : 'Belum tercatat') },
          ]}
        />
      </Part>
      <Part
        title="Yang baru dilakukan admin"
        end={
          <Link className="a-txt" href="/admin/logs">
            Semua catatan
          </Link>
        }
      >
        {!trail.data ? (
          <Loading rows={3} />
        ) : !recent.length ? (
          <Nothing title="Belum ada catatan" />
        ) : (
          <ul className="a-trail">
            {recent.slice(0, 6).map((l) => (
              <li key={l.id}>
                <span>
                  <b>{l.actorName ?? 'Akun terhapus'}</b> {actionWords(l.action).replace(/^./, (c) => c.toLowerCase())}
                  {targetWords(l) && <>: {targetWords(l)}</>}
                </span>
                <small>{ago(l.timestamp)}</small>
              </li>
            ))}
          </ul>
        )}
      </Part>
      <Part title="Batas tiap peran" about="Diperiksa di server pada setiap permintaan, bukan hanya disembunyikan di tampilan.">
        <div className="a-table a-matrix">
          <table>
            <thead>
              <tr>
                <th scope="col">Hal</th>
                <th scope="col">Siswa</th>
                <th scope="col">Guru</th>
                <th scope="col">Admin</th>
              </tr>
            </thead>
            <tbody>
              {CAN.map(([what, ...v]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  {v.map((x, i) => (
                    <td key={i}>
                      <Cell v={x} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Part>
    </Page>
  );
};
