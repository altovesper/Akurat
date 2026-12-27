import { FC } from 'react';
import { AkuratMark } from './AkuratLogo';

/** The mark in grey, filling with its colours; `moving` repeats that while something loads. */
export const DotMark: FC<{ moving?: boolean; className?: string }> = ({ moving = false, className }) => (
  <span className={`dot-mark ${className ?? ''}`} data-moving={moving} aria-hidden="true">
    <AkuratMark />
    <AkuratMark />
  </span>
);
