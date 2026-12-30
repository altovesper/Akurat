'use client';

import { FC, useEffect, useState } from 'react';
import qrcode from 'qrcode-generator';

export interface QrisSource {
  merchantName: string;
  /** The merchant's printed QRIS card. */
  qrisImage: string;
  /** Text for a code that already holds the amount; null when it could not be made. */
  qris: string | null;
}

/** Where the code sits on the printed card, as parts of its width and height. */
const SPOT = { x: 118 / 564, y: 288 / 800, w: 338 / 564, h: 342 / 800 };

function paint(card: HTMLImageElement, text: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = card.naturalWidth;
  canvas.height = card.naturalHeight;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('no canvas');
  pen.drawImage(card, 0, 0);
  const [x, y, w, h] = [SPOT.x * canvas.width, SPOT.y * canvas.height, SPOT.w * canvas.width, SPOT.h * canvas.height];
  pen.fillStyle = '#fff';
  pen.fillRect(x, y, w, h);

  const code = qrcode(0, 'M');
  code.addData(text, 'Byte');
  code.make();
  const count = code.getModuleCount();
  // Whole pixels per square keep the edges sharp for a scanner; four squares stay white around it.
  const dot = Math.floor(Math.min(w, h) / (count + 8));
  const left = Math.round(x + (w - dot * count) / 2);
  const top = Math.round(y + (h - dot * count) / 2);
  pen.fillStyle = '#000';
  for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) if (code.isDark(row, col)) pen.fillRect(left + col * dot, top + row * dot, dot, dot);
  return canvas.toDataURL('image/png');
}

/** The card with this order's code on it. `ready` stays false until it is drawn; `filled` says whether the amount is inside. */
export function useQrisCard(source: QrisSource | null): { src: string; ready: boolean; filled: boolean } {
  const [drawn, setDrawn] = useState<{ of: string; src: string } | null>(null);
  const image = source?.qrisImage ?? '';
  const text = source?.qris ?? '';
  const key = `${image} ${text}`;
  useEffect(() => {
    if (!image || !text) return;
    let gone = false;
    const card = new Image();
    const done = (src: string) => void (gone || setDrawn({ of: key, src }));
    card.onload = () => {
      try {
        done(paint(card, text));
      } catch {
        done('');
      }
    };
    card.onerror = () => done('');
    card.src = image;
    return () => void (gone = true);
  }, [image, text, key]);
  if (!text) return { src: image, ready: true, filled: false };
  if (drawn?.of !== key) return { src: '', ready: false, filled: true };
  return drawn.src ? { src: drawn.src, ready: true, filled: true } : { src: image, ready: true, filled: false };
}

export const QrisCard: FC<{ src: string; ready: boolean; name: string; amount?: string; className?: string }> = ({ src, ready, name, amount, className }) =>
  ready ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={className} src={src} width={1129} height={1600} alt={`Kode QRIS atas nama ${name}${amount ? `, ${amount}` : ''}`} />
  ) : (
    <span className="e-qrwait" role="status">
      <span className="sr">Menyiapkan kode QRIS</span>
    </span>
  );
