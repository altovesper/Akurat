/** Relative atomic masses as Indonesian schools round them. */
export const AR: Record<string, number> = { H: 1, C: 12, N: 14, O: 16, Na: 23, Mg: 24, Al: 27, P: 31, S: 32, Cl: 35.5, K: 39, Ca: 40, Fe: 56, Cu: 63.5, Zn: 65 };
export const ATOM_COLOR: Record<string, string> = { H: '#fec41f', C: '#175cf0', N: '#5b2be0', O: '#d8322a', Na: '#8a67ee', Cl: '#0a7a55', Ca: '#1b0c55', S: '#c98d00', Fe: '#8c4a1f', Al: '#6f7a96', K: '#c2478f', Mg: '#2b8a8a' };
export const atomColor = (el: string) => ATOM_COLOR[el] ?? '#6f5cbd';

/** Ca(OH)2 becomes { Ca: 1, O: 2, H: 2 }. */
export function atomsOf(formula: string): Record<string, number> {
  const stack: Array<Record<string, number>> = [{}];
  const add = (to: Record<string, number>, el: string, n: number) => (to[el] = (to[el] ?? 0) + n);
  for (const [, el, n, open, close, times] of formula.matchAll(/([A-Z][a-z]?)(\d*)|(\()|(\))(\d*)/g)) {
    if (el) add(stack[stack.length - 1], el, Number(n || 1));
    else if (open) stack.push({});
    else if (close && stack.length > 1) {
      const inner = stack.pop()!;
      Object.entries(inner).forEach(([k, v]) => add(stack[stack.length - 1], k, v * Number(times || 1)));
    }
  }
  return stack[0];
}
export const molarMass = (formula: string) => Object.entries(atomsOf(formula)).reduce((sum, [el, n]) => sum + (AR[el] ?? 0) * n, 0);
export const isBalanced = (left: string[], right: string[], numbers: number[]) => tally(left, right, numbers).every((t) => t.left === t.right);

export interface Tally {
  el: string;
  left: number;
  right: number;
}
/** Atoms of every element on both sides of an equation. */
export function tally(left: string[], right: string[], numbers: number[]): Tally[] {
  const side = (list: string[], from: number) => {
    const sum: Record<string, number> = {};
    list.forEach((f, i) => Object.entries(atomsOf(f)).forEach(([el, n]) => (sum[el] = (sum[el] ?? 0) + n * (numbers[from + i] ?? 1))));
    return sum;
  };
  const [a, b] = [side(left, 0), side(right, left.length)];
  return Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).map((el) => ({ el, left: a[el] ?? 0, right: b[el] ?? 0 }));
}

/** How often a reaction can run, and what is left over. */
export function reaction(have: number[], need: number[]): { runs: number; left: number[]; first: number[] } {
  const runs = Math.min(...have.map((h, i) => Math.floor(h / need[i])));
  const share = have.map((h, i) => h / need[i]);
  const least = Math.min(...share);
  return { runs, left: have.map((h, i) => h - runs * need[i]), first: share.flatMap((s, i) => (s === least ? [i] : [])) };
}
