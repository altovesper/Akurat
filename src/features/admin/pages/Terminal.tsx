'use client';

import { FC, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { count, dayClock } from '../format';
import { Page } from '../ui';
import { Problem, useAdmin } from '../useAdmin';
import type { AuditLog } from '../words';

const STORE = 'akurat-admin-cli-history';
/** Each command with what goes after it and what it does. The list is the help, the completion and the shortcuts. */
const COMMANDS: Array<[string, string, string]> = [
  ['help', '', 'Daftar perintah'],
  ['whoami', '', 'Akun yang sedang dipakai'],
  ['stats', '', 'Jumlah akun, materi, soal, dan ujian'],
  ['ping', '', 'Lama jawaban server'],
  ['users', '[--role=student|teacher|admin]', 'Daftar akun'],
  ['user', '<uid>', 'Satu akun'],
  ['create-user', '<email> "<nama>" <peran>', 'Buat akun baru'],
  ['activate', '<uid>', 'Nyalakan akun'],
  ['deactivate', '<uid>', 'Matikan akun'],
  ['set-role', '<uid> <peran>', 'Ganti peran'],
  ['delete', '<uid> --confirm', 'Hapus akun selamanya'],
  ['questions', '[--difficulty=easy|moderate|hard]', 'Daftar soal sekolah'],
  ['q-activate', '<id>', 'Pakai soal'],
  ['q-deactivate', '<id>', 'Berhenti memakai soal'],
  ['q-delete', '<id> --confirm', 'Hapus soal selamanya'],
  ['logs', '[--limit=20]', 'Catatan aktivitas'],
  ['export', 'users|questions|exams', 'Unduh sebagai CSV'],
  ['history', '', 'Perintah yang pernah dipakai'],
  ['clear', '', 'Bersihkan layar'],
];
const ROLES = ['student', 'teacher', 'admin'];
type Row = Array<string | number>;
interface Line {
  kind: 'in' | 'out' | 'ok' | 'bad';
  body: ReactNode;
}
const Grid: FC<{ head: string[]; rows: Row[] }> = ({ head, rows }) => (
  <table>
    <thead>
      <tr>
        {head.map((h) => (
          <th key={h}>{h}</th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((r, i) => (
        <tr key={i}>
          {r.map((c, j) => (
            <td key={j}>{c}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);
const Facts: FC<{ items: Array<[string, ReactNode]> }> = ({ items }) => <Grid head={[]} rows={items.map(([a, b]) => [a, b as string])} />;
/** Splits on spaces and keeps "text in quotes" together. */
const words = (raw: string) => (raw.match(/"[^"]*"|\S+/g) ?? []).map((w) => w.replace(/^"|"$/g, ''));

export const Terminal: FC = () => {
  const { profile } = useAuth();
  const { call, download } = useAdmin();
  const [lines, setLines] = useState<Line[]>([{ kind: 'out', body: 'Ketik help, atau pilih perintah di samping. Panah atas mengulang perintah sebelumnya.' }]);
  const [input, setInput] = useState('');
  const [past, setPast] = useState<string[]>([]);
  const [at, setAt] = useState(-1);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      const old = JSON.parse(localStorage.getItem(STORE) ?? '[]');
      if (Array.isArray(old)) setPast(old.filter((x) => typeof x === 'string'));
    } catch {
      // A blocked or damaged store only means there is no history yet.
    }
  }, []);
  useEffect(() => {
    screen.current?.scrollTo({ top: screen.current.scrollHeight });
  }, [lines, busy]);
  const say = (body: ReactNode, kind: Line['kind'] = 'out') => setLines((old) => [...old, { kind, body }]);

  const work = async (raw: string) => {
    const [first = '', ...args] = words(raw);
    const cmd = first.toLowerCase();
    const flag = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
    const usage = () => {
      const c = COMMANDS.find(([n]) => n === cmd)!;
      throw new Problem(`Cara pakai: ${c[0]} ${c[1]}`, 400);
    };
    const sure = () => {
      if (!args.includes('--confirm')) throw new Problem(`Ini permanen. Ulangi dengan: ${cmd} ${args[0]} --confirm`, 400);
    };
    switch (cmd) {
      case 'clear':
        return setLines([]);
      case 'help':
        return say(<Grid head={['Perintah', 'Isi', 'Gunanya']} rows={COMMANDS} />);
      case 'history':
        return say(past.length ? <Grid head={[]} rows={past.map((h, i) => [i + 1, h])} /> : 'Belum ada.');
      case 'ping': {
        const start = performance.now();
        await call('/api/admin/stats');
        return say(`Server menjawab dalam ${count(Math.round(performance.now() - start))} ms`, 'ok');
      }
      case 'whoami':
        return say(
          <Facts
            items={[
              ['uid', profile?.uid],
              ['nama', profile?.displayName],
              ['email', profile?.email],
              ['peran', profile?.role],
              ['aktif', profile?.isActive ? 'ya' : 'tidak'],
            ]}
          />
        );
      case 'stats': {
        const d = await call<{ users?: { total: number; active: number; byRole?: Record<string, number> }; materials?: number; questions?: number; exams?: number }>('/api/admin/stats');
        return say(
          <Facts
            items={[
              ['akun', count(d.users?.total ?? 0)],
              ['siswa', count(d.users?.byRole?.student ?? 0)],
              ['guru', count(d.users?.byRole?.teacher ?? 0)],
              ['admin', count(d.users?.byRole?.admin ?? 0)],
              ['aktif', count(d.users?.active ?? 0)],
              ['materi', count(d.materials ?? 0)],
              ['soal', count(d.questions ?? 0)],
              ['ujian', count(d.exams ?? 0)],
            ]}
          />
        );
      }
      case 'users':
      case 'user': {
        const { users } = await call<{ users: Array<{ uid: string; displayName?: string; email?: string; role: string; isActive: boolean }> }>('/api/admin/users');
        if (cmd === 'user') {
          if (!args[0]) return usage();
          const u = users.find((x) => x.uid.startsWith(args[0]));
          if (!u) throw new Problem(`Tidak ada akun dengan uid ${args[0]}`, 404);
          return say(
            <Facts
              items={[
                ['uid', u.uid],
                ['nama', u.displayName],
                ['email', u.email],
                ['peran', u.role],
                ['aktif', u.isActive ? 'ya' : 'tidak'],
              ]}
            />
          );
        }
        const role = flag('role');
        const list = role ? users.filter((u) => u.role === role) : users;
        say(<Grid head={['uid', 'nama', 'email', 'peran', 'aktif']} rows={list.slice(0, 30).map((u) => [u.uid, u.displayName ?? '', u.email ?? '', u.role, u.isActive ? 'ya' : 'tidak'])} />);
        return say(`${count(list.length)} akun${list.length > 30 ? ', 30 pertama ditampilkan' : ''}`);
      }
      case 'create-user': {
        const role = args.at(-1) ?? '';
        if (args.length < 3 || !ROLES.includes(role)) return usage();
        const [email] = args;
        const displayName = args.slice(1, -1).join(' ');
        const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[n % 56]).join('');
        const { user } = await call<{ user?: { uid: string } }>('/api/admin/users', { method: 'POST', body: { email, displayName, role, password: code } });
        say('Akun dibuat. Kata sandi ini hanya tampil sekali, minta pemiliknya menggantinya.', 'ok');
        return say(
          <Facts
            items={[
              ['uid', user?.uid],
              ['email', email],
              ['sandi', code],
              ['peran', role],
            ]}
          />
        );
      }
      case 'activate':
      case 'deactivate':
        if (!args[0]) return usage();
        await call(`/api/admin/users/${args[0]}`, { method: 'PATCH', body: { isActive: cmd === 'activate' } });
        return say(`Akun ${args[0]} ${cmd === 'activate' ? 'dinyalakan' : 'dimatikan'}`, 'ok');
      case 'set-role':
        if (!ROLES.includes(args[1])) return usage();
        await call(`/api/admin/users/${args[0]}`, { method: 'PATCH', body: { role: args[1] } });
        return say(`Peran ${args[0]} sekarang ${args[1]}`, 'ok');
      case 'delete':
        if (!args[0]) return usage();
        sure();
        await call(`/api/admin/users/${args[0]}`, { method: 'DELETE' });
        return say(`Akun ${args[0]} dihapus`, 'ok');
      case 'questions': {
        const level = flag('difficulty');
        const { questions } = await call<{ questions: Array<{ id: string; topic?: string; difficulty: string; status: string; stem?: string; usageCount?: number }> }>(`/api/admin/questions${level ? `?difficulty=${encodeURIComponent(level)}` : ''}`);
        say(<Grid head={['id', 'topik', 'tingkat', 'status', 'dipakai', 'soal']} rows={questions.slice(0, 20).map((q) => [q.id, q.topic ?? '', q.difficulty, q.status, q.usageCount ?? 0, (q.stem ?? '').slice(0, 48)])} />);
        return say(`${count(questions.length)} soal${questions.length > 20 ? ', 20 pertama ditampilkan' : ''}`);
      }
      case 'q-activate':
      case 'q-deactivate':
        if (!args[0]) return usage();
        await call(`/api/admin/questions/${args[0]}`, { method: 'PATCH', body: { status: cmd === 'q-activate' ? 'active' : 'inactive' } });
        return say(`Soal ${args[0]} ${cmd === 'q-activate' ? 'dipakai' : 'tidak dipakai lagi'}`, 'ok');
      case 'q-delete':
        if (!args[0]) return usage();
        sure();
        await call(`/api/admin/questions/${args[0]}`, { method: 'DELETE' });
        return say(`Soal ${args[0]} dihapus`, 'ok');
      case 'logs': {
        const { logs } = await call<{ logs: AuditLog[] }>(`/api/admin/audit?limit=${Number(flag('limit')) || 20}`);
        return say(<Grid head={['waktu', 'oleh', 'aksi', 'target']} rows={logs.map((l) => [dayClock(l.timestamp), l.actorName ?? l.actorId ?? '', l.action, `${l.targetType}/${l.targetId}`])} />);
      }
      case 'export': {
        const from = { users: 'users', questions: 'question_bank', exams: 'exam_sessions' }[args[0]];
        if (!from) return usage();
        await download(`/api/admin/export?collection=${from}&format=csv`, `${args[0]}-export.csv`);
        return say(`${args[0]}-export.csv diunduh`, 'ok');
      }
      default:
        throw new Problem(`Perintah ${cmd} tidak ada. Ketik help untuk daftarnya.`, 404);
    }
  };
  const run = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    const next = [text, ...past.filter((p) => p !== text)].slice(0, 50);
    setPast(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // History is a convenience.
    }
    setAt(-1);
    setInput('');
    say(text, 'in');
    setBusy(true);
    try {
      await work(text);
    } catch (error) {
      say(error instanceof Problem ? error.message : 'Perintah gagal dijalankan.', 'bad');
    } finally {
      setBusy(false);
      field.current?.focus();
    }
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    const go = (n: number) => (e.preventDefault(), setAt(n), setInput(n < 0 ? '' : past[n]));
    if (e.key === 'Enter') void run(input);
    else if (e.key === 'ArrowUp' && past.length) go(Math.min(at + 1, past.length - 1));
    else if (e.key === 'ArrowDown') go(Math.max(at - 1, -1));
    else if (e.key === 'Tab' && input) {
      const match = COMMANDS.find(([c]) => c.startsWith(input));
      // Without a match, Tab leaves the field like everywhere else.
      if (match) (e.preventDefault(), setInput(match[0]));
    }
  };
  const take = (name: string, rest: string) => {
    if (!rest || rest.startsWith('[')) return void run(name);
    setInput(`${name} `);
    field.current?.focus();
  };
  return (
    <Page title="Terminal" about="Pekerjaan admin lewat perintah, untuk yang lebih cepat mengetik. Semua perubahan tetap tercatat di Catatan aktivitas.">
      <div className="a-cli">
        <div className="scr" onPointerUp={() => !window.getSelection()?.toString() && field.current?.focus()}>
          <div ref={screen} role="log" aria-live="polite" tabIndex={0} aria-label="Hasil perintah">
            {lines.map((l, i) => (
              <div key={i} className={l.kind}>
                {l.body}
              </div>
            ))}
            {busy && <div>Menjalankan</div>}
          </div>
          <label>
            <span aria-hidden="true">akurat&gt;</span>
            <input ref={field} type="text" aria-label="Perintah" autoComplete="off" autoCapitalize="off" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={keys} />
          </label>
        </div>
        <nav aria-label="Perintah">
          {COMMANDS.map(([name, rest, about]) => (
            <button key={name} type="button" onClick={() => take(name, rest)}>
              <code>{name}</code>
              <small>{about}</small>
            </button>
          ))}
        </nav>
      </div>
    </Page>
  );
};
