import type { Answer } from '../types';

export interface Filled {
  answers: Record<string, Answer | null>;
  marked: Record<string, boolean>;
  unsent: string[];
}

/** What still has to be sent once `sent` has arrived: an answer changed in the meantime stays on the list. */
export function stillUnsent(now: Filled, sent: Filled): string[] {
  const same = (id: string) => JSON.stringify(now.answers[id] ?? null) === JSON.stringify(sent.answers[id] ?? null) && !!now.marked[id] === !!sent.marked[id];
  return now.unsent.filter((id) => !sent.unsent.includes(id) || !same(id));
}
