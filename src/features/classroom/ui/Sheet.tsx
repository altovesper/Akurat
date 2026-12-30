'use client';

import { createContext, FC, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { Icon } from './icons';

/** `side` sits under the header buttons, `small` is for a single question. On phones every sheet rises from below. */
type Size = '' | 'lbr' | 'lbr2' | 'sdg' | 'kcl' | 'atas' | 'atas mnu' | 'atas lonceng';
interface Toast {
  id: number;
  text: string;
  undo?: { label: string; run: () => void };
}
interface SheetValue {
  open: (content: ReactNode, size?: Size) => void;
  close: () => void;
  toast: (text: string, undo?: Toast['undo']) => void;
}
const Context = createContext<SheetValue>({ open: () => {}, close: () => {}, toast: () => {} });
export const useSheet = () => useContext(Context);

export const SheetProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sheet, setSheet] = useState<{ content: ReactNode; size: Size; key: number; path: string } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const pressed = useRef<EventTarget | null>(null);
  const counter = useRef(0);
  const path = usePathname();
  const here = useRef(path);
  here.current = path;

  const close = useCallback(() => setSheet(null), []);
  const open = useCallback((content: ReactNode, size: Size = '') => {
    if (!dialog.current?.open) origin.current = document.activeElement as HTMLElement | null;
    setSheet({ content, size, key: ++counter.current, path: here.current });
  }, []);
  const say = useCallback((text: string, undo?: Toast['undo']) => setToast({ id: ++counter.current, text, undo }), []);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (sheet && !node.open) node.showModal();
    if (!sheet && node.open) {
      node.close();
      if (origin.current?.isConnected) origin.current.focus({ preventScroll: true });
    }
    if (sheet) node.querySelector<HTMLElement>('[autofocus], #sheet-title')?.focus({ preventScroll: true });
  }, [sheet]);
  // A new page closes the old sheet, but not one that the new page just opened itself.
  useEffect(() => setSheet((now) => (now && now.path !== path ? null : now)), [path]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 6500 : 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  const value = useMemo(() => ({ open, close, toast: say }), [open, close, say]);
  const note = (
    <p id="toast" role="status" className={toast ? 'ada' : ''}>
      {toast?.text}
      {toast?.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo?.run();
            setToast(null);
          }}>
          {toast.undo.label}
        </button>
      )}
    </p>
  );
  return (
    <Context.Provider value={value}>
      {children}
      <dialog
        ref={dialog}
        id="sheet"
        className={sheet?.size ?? ''}
        aria-labelledby="sheet-title"
        onClose={close}
        onPointerDown={(e) => (pressed.current = e.target)}
        onClick={(e) => {
          if (e.target === dialog.current && pressed.current === dialog.current) close();
        }}>
        {sheet && <div key={sheet.key} className="lbk">{sheet.content}</div>}
        {sheet && dialog.current ? createPortal(note, dialog.current) : null}
      </dialog>
      {!sheet && note}
    </Context.Provider>
  );
};

interface FrameProps {
  title: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}
export const SheetFrame: FC<FrameProps> = ({ title, footer, children }) => {
  const { close } = useSheet();
  return (
    <div className="lb">
      <header>
        <h2 id="sheet-title" tabIndex={-1}>
          {title}
        </h2>
        <button type="button" className="bul" onClick={close} aria-label="Tutup">
          <Icon name="close" />
        </button>
      </header>
      <div className="lbi">{children}</div>
      {footer && <footer>{footer}</footer>}
    </div>
  );
};

interface AskProps {
  title: string;
  children: ReactNode;
  confirm: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown> | void;
}
/** A yes-or-no question that says what will happen. */
export const Ask: FC<AskProps> = ({ title, children, confirm, danger, onConfirm }) => {
  const { close } = useSheet();
  const [busy, setBusy] = useState(false);
  return (
    <SheetFrame
      title={title}
      footer={
        <div className="br2">
          <button
            type="button"
            className={`btn${danger ? ' mrh' : ''}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm();
              setBusy(false);
            }}>
            {confirm}
          </button>
          <button type="button" className="btn l" onClick={close}>
            Batal
          </button>
        </div>
      }>
      {children}
    </SheetFrame>
  );
};
