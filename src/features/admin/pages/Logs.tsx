'use client';

import { FC, useMemo, useState } from 'react';
import { DownloadSheet } from '../Download';
import { useAuthSWR } from '@/hooks/useAuthSWR';
import { SearchBox, useCopy } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import { count, day, dayClock, millis } from '../format';
import { Bar, Choice, has, Loading, Nothing, Page, Pick, Table, TextButton, Trouble, Two } from '../ui';
import { actionWords, ROLE, targetWords, type AuditLog } from '../words';

const isDeletion = (l: AuditLog) => /delete|revoke|cancel|terminate|reject/.test(l.action);
const by = (l: AuditLog) => l.actorName ?? l.actorEmail ?? (l.actorRole === 'system' ? 'Sistem' : 'Akun terhapus');

const Detail: FC<{ log: AuditLog }> = ({ log }) => {
  const copy = useCopy();
  const raw = JSON.stringify(log.details ?? {}, null, 2);
  return (
    <SheetFrame title={actionWords(log.action)}>
      <dl className="a-facts">
        <dt>Oleh</dt>
        <dd>
          {by(log)}
          {log.actorEmail && log.actorName ? `, ${log.actorEmail}` : ''}
        </dd>
        <dt>Peran</dt>
        <dd>{ROLE[log.actorRole ?? ''] ?? log.actorRole ?? 'Tidak tercatat'}</dd>
        <dt>Waktu</dt>
        <dd>{new Date(millis(log.timestamp) ?? 0).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'medium' })}</dd>
        {targetWords(log) && (
          <>
            <dt>Yang diubah</dt>
            <dd>{targetWords(log)}</dd>
          </>
        )}
        <dt>Kode aksi</dt>
        <dd>
          <code>{log.action}</code>
        </dd>
        <dt>Target</dt>
        <dd>
          <code>
            {log.targetType}/{log.targetId}
          </code>
        </dd>
        <dt>Pelaku</dt>
        <dd>
          <code>{log.actorId}</code>
        </dd>
      </dl>
      <h3 className="a-sub">Rincian mentah</h3>
      <pre className="a-raw">{raw}</pre>
      <button type="button" className="lk" onClick={() => copy(JSON.stringify(log, null, 2), 'Catatan disalin')}>
        Salin sebagai JSON
      </button>
    </SheetFrame>
  );
};

export const Logs: FC = () => {
  const [limit, setLimit] = useState(200);
  const [on, setOn] = useState(true);
  const { data, error, mutate } = useAuthSWR<{ logs: AuditLog[] }>(`/api/admin/audit?limit=${limit}`, { refreshInterval: on ? 15_000 : 0, keepPreviousData: true });
  const { open } = useSheet();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const [kind, setKind] = useState<'all' | 'admin' | 'risky'>('all');
  const logs = useMemo(() => data?.logs ?? [], [data]);
  const names = useMemo(() => Array.from(new Set(logs.map((l) => l.action))).sort((a, b) => actionWords(a).localeCompare(actionWords(b), 'id')), [logs]);
  const rows = useMemo(
    () =>
      logs.filter(
        (l) =>
          (!action || l.action === action) &&
          (kind === 'all' || (kind === 'admin' ? l.actorRole === 'admin' : isDeletion(l))) &&
          has(query, by(l), l.actorEmail, actionWords(l.action), l.action, targetWords(l), l.targetId, l.actorId, JSON.stringify(l.details ?? {}))
      ),
    [logs, action, kind, query]
  );
  const save = () => open(<DownloadSheet name={['Catatan aktivitas AKURAT']} n={logs.length} rows={() => table(logs)} part={{ label: 'Yang tampil sekarang', n: rows.length, rows: () => table(rows) }} />, 'sdg');
  const table = (list: AuditLog[]) => [
    ['Waktu', 'Oleh', 'Email', 'Peran', 'Aksi', 'Kode aksi', 'Target', 'Id target', 'Rincian'],
    ...list.map((l) => [new Date(millis(l.timestamp) ?? 0).toISOString(), by(l), l.actorEmail, l.actorRole, actionWords(l.action), l.action, targetWords(l) || l.targetType, l.targetId, JSON.stringify(l.details ?? {})]),
  ];
  return (
    <Page
      title="Catatan aktivitas"
      facts={
        data && [
          { label: 'Catatan dimuat', value: count(logs.length), note: logs.length ? `sejak ${day(logs[logs.length - 1].timestamp)}` : undefined },
          { label: 'Oleh admin', value: count(logs.filter((l) => l.actorRole === 'admin').length) },
          { label: 'Menghapus atau mencabut', value: count(logs.filter(isDeletion).length), note: 'ditandai di daftar' },
        ]
      }
      about="Setiap perubahan oleh admin dan sistem: siapa, kapan, dan apa. Catatan ini tidak bisa diubah dari aplikasi."
      actions={
        <button type="button" className="btn l" disabled={!rows.length} onClick={save}>
          Unduh
        </button>
      }
    >
      {!data ? (
        error ? (
          <Trouble onRetry={() => void mutate()} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <Bar>
            <SearchBox value={query} onChange={setQuery} label="Cari orang, aksi, atau id" />
            <Choice
              label="Jenis"
              value={kind}
              onChange={(v) => setKind(v)}
              options={[
                ['all', 'Semua', logs.length],
                ['admin', 'Oleh admin', logs.filter((l) => l.actorRole === 'admin').length],
                ['risky', 'Menghapus atau mencabut', logs.filter(isDeletion).length],
              ]}
            />
          </Bar>
          <Bar>
            <Pick label="Aksi" value={action} onChange={setAction} options={[['', 'Semua aksi'], ...names.map((a) => [a, actionWords(a)] as const)]} />
            <TextButton onClick={() => setOn(!on)}>{on ? 'Jeda pembaruan' : 'Lanjutkan pembaruan'}</TextButton>
          </Bar>
          <Table
            key={kind + action}
            label="Catatan aktivitas"
            rows={rows}
            id={(l) => l.id}
            onOpen={(l) => open(<Detail log={l} />, 'sdg')}
            mark={(l) => (isDeletion(l) ? 'warn' : undefined)}
            empty={<Nothing title={logs.length ? 'Tidak ada catatan yang cocok' : 'Belum ada catatan'} />}
            columns={[
              { key: 'aksi', label: 'Yang terjadi', wide: true, sort: (l) => actionWords(l.action), cell: (l) => <Two sub={targetWords(l) || undefined}>{actionWords(l.action)}</Two> },
              { key: 'siapa', label: 'Oleh', sort: by, cell: (l) => <Two sub={ROLE[l.actorRole ?? ''] ?? l.actorRole}>{by(l)}</Two> },
              { key: 'kode', label: 'Kode', extra: true, cell: (l) => <code>{l.action}</code> },
              { key: 'waktu', label: 'Waktu', align: 'right', sort: (l) => millis(l.timestamp), cell: (l) => dayClock(l.timestamp) },
            ]}
          />
          <p className="p">
            {count(logs.length)} catatan terbaru{logs.length >= limit && limit < 1000 ? '. ' : ', semuanya sudah dimuat.'}
            {logs.length >= limit && limit < 1000 && <TextButton onClick={() => setLimit(Math.min(1000, limit + 200))}>Muat yang lebih lama</TextButton>}
          </p>
        </>
      )}
    </Page>
  );
};
