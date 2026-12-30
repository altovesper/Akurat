import type { ExamSheet } from '../types';

/** Hands the first sheet to the exam screen, so starting does not load it twice. */
let kept: ExamSheet | null = null;
export const keepSheet = (sheet: ExamSheet) => {
  kept = sheet;
};
export function takeSheet(examId: string): ExamSheet | null {
  const sheet = kept?.examId === examId ? kept : null;
  kept = null;
  return sheet;
}
