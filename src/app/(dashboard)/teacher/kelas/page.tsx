'use client';

import { FC, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Users, BookOpen, Copy, Check, Pencil, Trash2, X, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { PageHeader, headerPrimaryButton } from '@/components/teacher/PageHeader';
import { RoleGuard } from '@/components/guards/RoleGuard';
import { useAuthSWR } from '@/hooks/useAuthSWR';

interface ClassItem {
  id: string;
  name: string;
  subject: string;
  joinCode: string;
  studentCount: number;
  examCount: number;
  status: string;
}

const TeacherKelasPage: FC = () => {
  const { user } = useAuth();
  const { data, isLoading, mutate } = useAuthSWR<{ classes: ClassItem[] }>('/api/teacher/classes');
  const classes = data?.classes ?? [];
  const loading = isLoading;

  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState<ClassItem | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', subject: '' });
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const getToken = useCallback(async () => user ? await user.getIdToken() : '', [user]);

  const handleCreate = async () => {
    if (!form.name || !form.subject) return;
    setSaving(true);
    try {
      const t = await getToken();
      await fetch('/api/teacher/classes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify(form),
      });
      setForm({ name: '', subject: '' });
      setShowCreate(false);
      mutate();
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  };

  const handleEdit = async () => {
    if (!editItem) return;
    setSaving(true);
    try {
      const t = await getToken();
      await fetch(`/api/teacher/classes/${editItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ name: form.name, subject: form.subject }),
      });
      setEditItem(null);
      setForm({ name: '', subject: '' });
      mutate();
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const t = await getToken();
      await fetch(`/api/teacher/classes/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${t}` },
      });
      setDeleteConfirm(null);
      mutate();
    } catch { /* ignore */ }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  if (loading) return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent" />
    </div>
  );

  return (
    <RoleGuard allowedRoles={['teacher', 'admin']}>
      <div className="mx-auto max-w-5xl pb-24 pt-2 sm:pt-6">
        <PageHeader
          title="Kelas"
          subtitle="Buat kelas dan bagikan kodenya supaya siswa bisa bergabung."
          actions={
            <button onClick={() => { setShowCreate(true); setForm({ name: '', subject: '' }); }} className={headerPrimaryButton}>
              <Plus size={16} /> Buat kelas
            </button>
          }
        />

        {classes.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center ring-1 ring-[#ECE7DF]">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDF1FE] text-[#4F6EF7]"><Users size={24} /></span>
            <p className="mt-4 font-display text-lg font-extrabold text-[#0F172A]">Belum ada kelas</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[#64748B]">Buat kelas, lalu bagikan kode bergabungnya ke siswa. Mereka bisa masuk sendiri dari akun masing-masing.</p>
            <button onClick={() => { setShowCreate(true); setForm({ name: '', subject: '' }); }} className={`${headerPrimaryButton} mt-5`}>
              <Plus size={16} /> Buat kelas pertama
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((cls) => (
              <div key={cls.id} className="flex flex-col rounded-3xl bg-white p-5 ring-1 ring-[#ECE7DF]">
                <div className="mb-4 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-lg font-extrabold text-[#0F172A]">{cls.name}</h3>
                    <p className="truncate text-sm text-[#64748B]">{cls.subject}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => { setEditItem(cls); setForm({ name: cls.name, subject: cls.subject }); }}
                      aria-label={`Ubah kelas ${cls.name}`} title="Ubah kelas"
                      className="rounded-xl p-2 text-[#64748B] transition hover:bg-[#F7F5F2] hover:text-[#0F172A]"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      onClick={() => setDeleteConfirm(cls.id)}
                      aria-label={`Hapus kelas ${cls.name}`} title="Hapus kelas"
                      className="rounded-xl p-2 text-[#64748B] transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="mb-4 rounded-2xl bg-[#ECFBF2] p-3.5">
                  <p className="text-xs font-semibold text-[#00873A]">Kode bergabung untuk siswa</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <p className="font-display text-xl font-black tracking-wider text-[#0F172A]">{cls.joinCode}</p>
                    <button
                      onClick={() => copyCode(cls.joinCode)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-[#00873A] transition hover:bg-white/70"
                    >
                      {copiedCode === cls.joinCode ? <Check size={14} /> : <Copy size={14} />}
                      {copiedCode === cls.joinCode ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#475569]">
                  <span className="inline-flex items-center gap-1.5"><Users size={15} className="text-[#4F6EF7]" /> {cls.studentCount} siswa</span>
                  <span className="inline-flex items-center gap-1.5"><BookOpen size={15} className="text-[#D97706]" /> {cls.examCount} ujian</span>
                </div>

                <Link
                  href={`/teacher/kelas/${cls.id}`}
                  className="mt-auto flex items-center justify-center gap-1.5 rounded-xl bg-[#4F6EF7] py-2.5 text-sm font-bold text-white transition hover:bg-[#3D5BE0]"
                >
                  Buka kelas <ChevronRight size={15} />
                </Link>
              </div>
            ))}
          </div>
        )}

        {/* Create/Edit Modal */}
        <AnimatePresence>
          {(showCreate || editItem) && (
            <motion.div
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
            >
              <motion.div
                initial={{ scale: 0.95, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 16 }}
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
              >
                <div className="mb-5 flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold">{editItem ? 'Ubah kelas' : 'Buat kelas baru'}</h2>
                  <button onClick={() => { setShowCreate(false); setEditItem(null); }} className="rounded-lg p-1.5 hover:bg-[#F1EDE6]">
                    <X size={18} />
                  </button>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">Nama Kelas</label>
                    <input
                      value={form.name}
                      onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="contoh: XII IPA 1"
                      className="w-full rounded-xl border border-[#E5E0D8] px-4 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#334155]">Mata Pelajaran</label>
                    <input
                      value={form.subject}
                      onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
                      placeholder="contoh: Kimia"
                      className="w-full rounded-xl border border-[#E5E0D8] px-4 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                </div>
                <div className="mt-6 flex gap-3">
                  <button
                    onClick={() => { setShowCreate(false); setEditItem(null); }}
                    className="flex-1 rounded-xl bg-[#F1EDE6] py-2.5 text-sm font-semibold text-[#334155] hover:bg-gray-200"
                  >
                    Batal
                  </button>
                  <button
                    onClick={editItem ? handleEdit : handleCreate}
                    disabled={saving || !form.name || !form.subject}
                    className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary/90 disabled:opacity-50"
                  >
                    {saving ? 'Menyimpan...' : editItem ? 'Simpan' : 'Buat'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Delete Confirm */}
        <AnimatePresence>
          {deleteConfirm && (
            <motion.div
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
            >
              <motion.div
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.95 }}
                className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
              >
                <h3 className="mb-2 font-bold text-[#0F172A]">Hapus Kelas?</h3>
                <p className="mb-6 text-sm text-[#64748B]">Kelas akan dihapus permanen. Data ujian dan siswa tidak ikut terhapus.</p>
                <div className="flex gap-3">
                  <button onClick={() => setDeleteConfirm(null)} className="flex-1 rounded-xl bg-[#F1EDE6] py-2.5 text-sm font-semibold">Batal</button>
                  <button onClick={() => handleDelete(deleteConfirm)} className="flex-1 rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white">Hapus</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </RoleGuard>
  );
};

export default TeacherKelasPage;
