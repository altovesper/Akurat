import { FC } from 'react';

/** The four shapes of the AKURAT mark, on the original 600 x 600 grid. */
export const MarkShapes: FC<{ hideDrop?: boolean; night?: boolean }> = ({ hideDrop, night }) => (
  <>
    <rect x="48" y="453.9" width="550" height="100" rx="50" transform="rotate(-45 48 453.9)" fill={night ? '#FFFFFF' : '#7133FD'} />
    <rect x="82.8" y="302.9" width="300" height="50" rx="25" transform="rotate(-45 82.8 302.9)" fill={night ? '#9DBBFF' : '#457CFF'} />
    <rect x="375.5" y="286.7" width="250" height="100" rx="50" transform="rotate(45 375.5 286.7)" fill={night ? '#CBD9FF' : '#BFB3FD'} />
    {!hideDrop && <circle cx="300" cy="447" r="40" fill="#FEC41F" />}
  </>
);

export const AkuratMark: FC<{ className?: string; night?: boolean }> = ({ className, night }) => (
  <svg viewBox="60 75 485 455" className={className} aria-hidden="true">
    <MarkShapes night={night} />
  </svg>
);

const LETTER_U = 'M1009 216.5h36.9v113.3c0 12.7-3 23.9-9.1 33.4-6 9.5-14.5 17-25.3 22.3-10.9 5.3-23.5 7.9-37.9 7.9-14.5 0-27.2-2.6-38-7.9-10.9-5.3-19.3-12.8-25.3-22.3-6-9.5-9.1-20.7-9.1-33.4V216.5h36.9v110.2c0 6.6 1.4 12.5 4.3 17.7 3 5.2 7.1 9.2 12.4 12.2 5.4 2.9 11.6 4.4 18.7 4.4s13.4-1.5 18.7-4.4c5.3-3 9.4-7 12.3-12.2 3-5.2 4.5-11.1 4.5-17.7z';
const LETTER_R = 'M1082.2 394V219.5h68.8c13.2 0 24.5 2.4 33.8 7.1 9.4 4.7 16.5 11.3 21.4 19.8 4.9 8.5 7.4 18.6 7.4 30.1 0 11.6-2.5 21.6-7.5 29.9-5 8.3-12.2 14.7-21.7 19.1-9.5 4.4-20.9 6.6-34.3 6.6H1104v-29.6h40.1c7.1 0 12.9-1 17.6-2.9s8.1-4.8 10.4-8.7c2.3-3.9 3.5-8.7 3.5-14.4 0-5.8-1.2-10.7-3.5-14.7-2.3-4-5.8-7-10.5-9-4.6-2.1-10.5-3.2-17.6-3.2h-24.9V394zm94.2-79.4 43.4 79.4h-40.7l-42.5-79.4z';

/**
 * Same mark and lettering as the original lockup, with every letter on one baseline.
 * `exam` sets EXAM next to it: the same strokes, slashes and dot, in the mark's blue.
 * `teacher` sets GURU next to it, with the U and R of the name itself.
 */
export const AkuratLogo: FC<{ className?: string; tone?: 'violet' | 'white'; exam?: boolean; teacher?: boolean }> = ({
  className,
  tone = 'violet',
  exam = false,
  teacher = false,
}) => {
  const ink = tone === 'white' ? '#FFFFFF' : '#5012DD';
  const slashes = 'M144.8 174.5 84 0h47.6l60.8 174.5zM47.6 174.5 108.3 0H60.8L0 174.5z';
  return (
    <svg viewBox={exam || teacher ? '38 108 2318 392' : '38 108 1530 392'} className={className} role="img" aria-label={exam ? 'AKURAT Exam' : teacher ? 'AKURAT Guru' : 'AKURAT'}>
      <g transform="translate(-10.9 28.9) scale(.8333)">
        <g transform="translate(0 0)">
          <MarkShapes night={(exam || teacher) && tone === 'white'} />
        </g>
      </g>
      <g fill={ink} transform="translate(0 7)">
        <path d={slashes} transform="translate(509 212.5)" />
        <path d="M730.2 387V212.5h36.9v76.9h2.3l62.8-76.9h44.2l-64.8 78.1L877.2 387H833l-47.8-71.8-18.1 22.2V387z" />
        <path transform="translate(0 -4)" d={LETTER_U} />
        <path transform="translate(0 -7)" d={LETTER_R} />
        <path d={slashes} transform="translate(1238 212.5)" />
        <path transform="translate(0 -13)" d="M1418.5 255.9v-30.4h143.4v30.4h-53.5V400H1472V255.9z" />
      </g>
      <circle cx="605.2" cy="365" r="17.5" fill="#BFB3FD" />
      <circle cx="1334.2" cy="365" r="17.5" fill="#FEC41F" />
      {teacher && (
        <g fill={tone === 'white' ? '#FEC41F' : '#2F6BFF'} transform="translate(0 7)">
          <path transform="translate(1640 212.5)" fill="none" stroke={tone === 'white' ? '#FEC41F' : '#2F6BFF'} strokeWidth="36.9" d="M138.4 41.2A68.8 68.8 0 1 0 155.4 97H92" />
          <path transform="translate(943 -4)" d={LETTER_U} />
          <path transform="translate(943 -7)" d={LETTER_R} />
          <path transform="translate(1289 -4)" d={LETTER_U} />
        </g>
      )}
      {exam && (
        <>
          <g fill={tone === 'white' ? '#DBE6FF' : '#2F6BFF'} transform="translate(0 219.5)">
            <path transform="translate(1640 0)" d="M0 0h118v30.4H36.9v41.5h73v30.4h-73v41.8H118v30.4H0z" />
            <path transform="translate(1778 0)" d="M0 0h46l49 62 49-62h46l-72 87.2 72 87.3h-46l-49-62-49 62H0l72-87.3z" />
            <path transform="translate(1978 0)" d={slashes} />
            <path transform="translate(2194 0)" d="M0 174.5V0h33l42.5 66L118 0h33v174.5h-36V66l-39.5 60L36 66v108.5z" />
          </g>
          <circle cx="2074.2" cy="365" r="17.5" fill="#F0443A" />
        </>
      )}
    </svg>
  );
};
