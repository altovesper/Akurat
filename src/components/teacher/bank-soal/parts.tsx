'use client';

import { FC, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import dynamic from 'next/dynamic';
import { Pencil, Trash2, X, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import { AnswerKey } from '@/types/firestore';
import { TPDef, ExamQ, TIER_PATHS, ANSWER_KEYS, emptyForm } from './types';

const QuestionRenderer = dynamic(() => import('@/components/shared/QuestionRenderer'), { ssr: false });

export const TPItem: FC<{
  tp: TPDef; selected: boolean;
  onSelect: () => void; onEdit: () => void; onDelete: () => void;
  deleting: boolean; completenessColor: string; canEdit: boolean;
}> = ({ tp, selected, onSelect, onEdit, onDelete, deleting, completenessColor, canEdit }) => {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={selected ? 'true' : undefined}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      className={`group relative mx-2 mb-1 flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 transition ${selected ? 'bg-white ring-1 ring-[#4F6EF7]/40' : 'hover:bg-white'}`}
      onClick={onSelect}
    >
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black ${selected ? 'bg-[#4F6EF7] text-white' : 'bg-[#EDF1FE] text-[#4F6EF7]'}`} title={tp.code} aria-hidden="true">
        {(tp.code.replace(/^TP[-_\s]*/i, '') || tp.code).slice(0, 3)}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[#0F172A]">{tp.name}</p>
        <p className={`truncate text-xs font-medium ${completenessColor}`}>
          {tp.isComplete ? `Lengkap, ${tp.totalQuestions} soal` : `${tp.coveredPaths ?? 0} dari 7 tingkat terisi, ${tp.totalQuestions} soal`}
        </p>
      </div>
      {canEdit && (
        <div className={`flex gap-0.5 transition ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`} onClick={e => e.stopPropagation()}>
          <button onClick={onEdit} aria-label={`Ubah ${tp.name}`} title="Ubah" className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#F1EDE6] hover:text-[#0F172A]">
            <Pencil size={13} />
          </button>
          <button onClick={onDelete} disabled={deleting} aria-label={`Hapus ${tp.name}`} title="Hapus" className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-rose-50 hover:text-rose-600">
            {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
          </button>
        </div>
      )}
    </div>
  );
};

export const QuestionCard: FC<{
  q: ExamQ; index: number; expanded: boolean;
  onToggle: () => void; onEdit: () => void; onDelete: () => void; canEdit: boolean;
}> = ({ q, index, expanded, onToggle, onEdit, onDelete, canEdit }) => {
  const tierInfo = TIER_PATHS.find(t => t.value === q.tierPath);

  return (
    <motion.div
      className="rounded-xl border border-[#ECE7DF] bg-white shadow-sm overflow-hidden"
    >
      <div
        className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-[#F7F5F2]/60 transition-colors"
        onClick={onToggle}
      >
        {tierInfo && (
          <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold ${tierInfo.color}`}>
            {tierInfo.label}
          </span>
        )}
        <div className="flex-1 truncate text-sm text-[#0F172A]"><QuestionRenderer content={q.stem} /></div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden text-xs text-[#94A3B8] sm:block">{q.cognitiveLevel}</span>
          {canEdit && (
            <>
              <button onClick={e => { e.stopPropagation(); onEdit(); }} className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-blue-50 hover:text-blue-600 transition-colors">
                <Pencil size={13} />
              </button>
              <button onClick={e => { e.stopPropagation(); onDelete(); }} className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-rose-50 hover:text-rose-600 transition-colors">
                <Trash2 size={13} />
              </button>
            </>
          )}
          {expanded ? <ChevronUp size={14} className="text-[#94A3B8]" /> : <ChevronDown size={14} className="text-[#94A3B8]" />}
        </div>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden border-t border-[#F1EDE6]"
          >
            <div className="space-y-3 px-4 py-4">
              <div className="grid gap-1.5">
                {(['A', 'B', 'C', 'D', 'E'] as AnswerKey[]).map(key => {
                  if (!q.options[key]) return null;
                  const isCorrect = key === q.correctAnswer;
                  return (
                    <div key={key} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${isCorrect ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'bg-gray-50'}`}>
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-bold ${isCorrect ? 'bg-emerald-500 text-white' : 'bg-gray-200 text-[#64748B]'}`}>{key}</span>
                      <QuestionRenderer content={q.options[key]} className={isCorrect ? 'font-medium text-emerald-800' : 'text-gray-700'} />
                    </div>
                  );
                })}
              </div>
              {q.explanation && (
                <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <span className="font-semibold">Pembahasan:</span> <QuestionRenderer content={q.explanation} />
                </div>
              )}
              <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
                <span>Dipakai: {q.usageCount}×</span>
                {q.visibility && (
                  <span className={`rounded px-2 py-0.5 font-semibold ${q.visibility === 'global' ? 'bg-emerald-100 text-emerald-600' : 'bg-[#F1EDE6] text-[#64748B]'}`}>
                    {q.visibility === 'global' ? 'Bersama' : 'Milik saya'}
                  </span>
                )}
                {q.approvalStatus === 'pending' && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-600">Menunggu Persetujuan</span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export const QuestionPreview: FC<{
  form: ReturnType<typeof emptyForm>;
  tierPaths: typeof TIER_PATHS;
}> = ({ form, tierPaths }) => {
  const tierInfo = tierPaths.find(t => t.value === form.tierPath);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E5E0D8] bg-white p-5 shadow-sm">
        {/* Header badges */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {tierInfo && (
            <span className={`rounded-lg px-2 py-0.5 text-xs font-bold ${tierInfo.color}`}>
              {tierInfo.label}
            </span>
          )}
          <span className="rounded-lg bg-[#F1EDE6] px-2 py-0.5 text-xs font-bold text-[#475569]">
            {form.cognitiveLevel}
          </span>
        </div>

        {/* Stem */}
        <div className="prose prose-sm prose-violet max-w-none mb-4">
          {form.stem.trim() ? (
            <QuestionRenderer content={form.stem} />
          ) : (
            <p className="text-gray-300 italic">Belum ada pertanyaan...</p>
          )}
        </div>

        {/* Options */}
        <div className="space-y-2">
          {ANSWER_KEYS.map(key => {
            const text = form[`option${key}` as keyof typeof form] as string;
            if (!text.trim()) return null;
            const isCorrect = form.correctAnswer === key;
            return (
              <div
                key={key}
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${isCorrect ? 'bg-emerald-50 ring-1 ring-emerald-200' : 'bg-gray-50'}`}
              >
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-bold ${isCorrect ? 'bg-emerald-500 text-white' : 'bg-gray-200 text-[#64748B]'}`}>
                  {key}
                </span>
                <span className={isCorrect ? 'font-medium text-emerald-800' : 'text-gray-700'}>
                  {text}
                </span>
              </div>
            );
          })}
        </div>

        {/* Explanation */}
        {form.explanation.trim() && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="mb-1 text-xs font-semibold text-amber-700">Pembahasan:</p>
            <div className="prose prose-sm prose-amber max-w-none">
              <QuestionRenderer content={form.explanation} />
            </div>
          </div>
        )}
      </div>
      <p className="text-center text-xs text-[#94A3B8]">
        Preview ini menampilkan soal seperti yang akan dilihat siswa saat ujian
      </p>
    </div>
  );
};

export const TooltipInfo: FC<{ text: string }> = ({ text }) => {
  const [show, setShow] = useState(false);
  return (
    <span className="relative inline-flex ml-1">
      <button
        type="button"
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onClick={() => setShow(v => !v)}
        className="flex h-4 w-4 items-center justify-center rounded-full bg-gray-200 text-xs font-bold text-[#64748B] hover:bg-gray-300 transition-colors"
      >
        ?
      </button>
      {show && (
        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-56 rounded-lg bg-gray-900 px-3 py-2 text-xs leading-relaxed text-white shadow-lg z-50">
          {text}
          <span className="absolute top-full left-1/2 -translate-x-1/2 -mt-px border-4 border-transparent border-t-gray-900" />
        </span>
      )}
    </span>
  );
};

export const Modal: FC<{ children: React.ReactNode; onClose: () => void; wide?: boolean }> = ({ children, onClose, wide }) => (
  <motion.div
    exit={{ opacity: 0 }}
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm"
    onClick={e => { if (e.target === e.currentTarget) onClose(); }}
  >
    <motion.div
      initial={{ scale: 0.96, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.96, opacity: 0 }}
      className={`relative w-full rounded-2xl bg-white p-6 shadow-2xl ${wide ? 'max-w-4xl max-h-[90vh] overflow-y-auto' : 'max-w-md'}`}
    >
      <button onClick={onClose} className="absolute right-4 top-4 rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#F1EDE6] transition-colors">
        <X size={16} />
      </button>
      {children}
    </motion.div>
  </motion.div>
);

