'use client';

import { createContext, FC, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface Question {
  title: string;
  /** What will happen after a yes. */
  body: ReactNode;
  yes: string;
  danger?: boolean;
  /** Ask for a written reason of at least this many letters. */
  reason?: { label: string; least: number; placeholder?: string };
}
type AskFunction = (question: Question) => Promise<string | false>;
const Context = createContext<AskFunction>(async () => false);
/** Resolves to false after a no, and to the written reason (or 'ya') after a yes. Sits above an open sheet. */
export const useAsk = () => useContext(Context);

export const ConfirmProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [question, setQuestion] = useState<Question | null>(null);
  const [text, setText] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<((value: string | false) => void) | null>(null);
  const ask = useCallback<AskFunction>((q) => {
    answer.current?.(false);
    setText('');
    setQuestion(q);
    return new Promise((resolve) => (answer.current = resolve));
  }, []);
  const finish = (value: string | false) => {
    answer.current?.(value);
    answer.current = null;
    setQuestion(null);
  };
  useEffect(() => {
    if (question && !dialog.current?.open) dialog.current?.showModal();
    if (!question && dialog.current?.open) dialog.current.close();
  }, [question]);
  const short = !!question?.reason && text.trim().length < question.reason.least;
  return (
    <Context.Provider value={ask}>
      {children}
      <dialog ref={dialog} className="a-ask" aria-labelledby="ask-title" onCancel={(e) => (e.preventDefault(), finish(false))} onPointerDown={(e) => e.target === dialog.current && finish(false)}>
        {question && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!short) finish(text.trim() || 'ya');
            }}
          >
            <h2 id="ask-title">{question.title}</h2>
            <div className="p">{question.body}</div>
            {question.reason && (
              <label>
                {question.reason.label}
                <textarea autoFocus rows={3} maxLength={200} value={text} placeholder={question.reason.placeholder} onChange={(e) => setText(e.target.value)} />
                <small>{short ? `Minimal ${question.reason.least} huruf.` : 'Dicatat di catatan aktivitas.'}</small>
              </label>
            )}
            <div className="br2">
              <button type="submit" className={`btn${question.danger ? ' mrh' : ''}`} disabled={short}>
                {question.yes}
              </button>
              <button type="button" className="btn l" onClick={() => finish(false)}>
                Batal
              </button>
            </div>
          </form>
        )}
      </dialog>
    </Context.Provider>
  );
};
