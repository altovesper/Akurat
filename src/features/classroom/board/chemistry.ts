const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Cr Mn Fe Co Ni Cu Zn Br Ag I Ba Pt Au Hg Pb'.split(' '));

export const isFormula = (word: string) =>
  /\d/.test(word) &&
  /^(?:\d*)(?:\(?[A-Z][a-z]?\d*\)?\d*)+$/.test(word) &&
  (word.replace(/^\d+/, '').match(/[A-Z][a-z]?/g) ?? []).every((e) => ELEMENTS.has(e));

const LOW = '₀₁₂₃₄₅₆₇₈₉';
export const HIGH = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻';

/** Splits a word into [letter, shift]: -1 sits low (H₂O), 1 sits high (x²). */
export function splitScript(word: string): Array<[string, -1 | 0 | 1]> {
  const out: Array<[string, -1 | 0 | 1]> = [];
  const formula = isFormula(word);
  let raised = false;
  Array.from(word).forEach((c, i) => {
    const low = LOW.indexOf(c);
    const high = HIGH.indexOf(c);
    if (low > -1) out.push([String(low), -1]);
    else if (high > -1) out.push([high === 10 ? '−' : String(high), 1]);
    else if (c === '^') {
      raised = true;
      return;
    } else if (formula && /\d/.test(c) && i && /[A-Za-z)\d]/.test(word[i - 1]) && !/^\d+$/.test(word.slice(0, i + 1))) out.push([c, -1]);
    else out.push([c, raised && /[\d\-n]/.test(c) ? 1 : 0]);
    if (raised && !/[\d\-n]/.test(c)) raised = false;
  });
  return out;
}

export interface Expression {
  at: (x: number, a: number) => number;
  /** True when the formula uses `a`, so the reader can slide it. */
  slides: boolean;
}
type Fn = (x: number, a: number) => number;

/** Reads numbers, x, a, + - * / ^ ( ) sin cos tan sqrt log ln. Used by graphs and the calculator. */
export function readExpression(source: string): Expression | null {
  const formula = source.toLowerCase().replace(/^\s*(y|f\(x\))\s*=/, '').replace(/−/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/,/g, '.');
  const PART = /\d+(?:\.\d+)?|sin|cos|tan|sqrt|log|ln|[xa+\-*/^()]/g;
  // Words we do not know mean it is not a formula.
  if (formula.replace(PART, '').trim()) return null;
  const tokens = formula.match(PART) ?? [];
  let i = 0;
  const sum = (): Fn => {
    let left = product();
    while (tokens[i] === '+' || tokens[i] === '-') {
      const sign = tokens[i++] === '+' ? 1 : -1;
      const [a, b] = [left, product()];
      left = (x, k) => a(x, k) + sign * b(x, k);
    }
    return left;
  };
  const product = (): Fn => {
    let left = negative();
    for (;;) {
      if (tokens[i] === '*' || tokens[i] === '/') {
        const times = tokens[i++] === '*';
        const [a, b] = [left, negative()];
        left = times ? (x, k) => a(x, k) * b(x, k) : (x, k) => a(x, k) / b(x, k);
      } else if (tokens[i] && /^[\d.xa(]|sin|cos|tan|sqrt|log|ln/.test(tokens[i])) {
        const [a, b] = [left, power()];
        left = (x, k) => a(x, k) * b(x, k);
      } else return left;
    }
  };
  const negative = (): Fn => {
    if (tokens[i] !== '-') return power();
    i++;
    const a = negative();
    return (x, k) => -a(x, k);
  };
  const power = (): Fn => {
    const a = atom();
    if (tokens[i] !== '^') return a;
    i++;
    const b = negative();
    return (x, k) => Math.pow(a(x, k), b(x, k));
  };
  const NAMED: Record<string, (n: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, log: Math.log10, ln: Math.log };
  const atom = (): Fn => {
    const t = tokens[i++];
    if (t === '(') {
      const a = sum();
      if (tokens[i++] !== ')') throw new Error('bracket');
      return a;
    }
    if (NAMED[t]) {
      const [f, a] = [NAMED[t], atom()];
      return (x, k) => f(a(x, k));
    }
    if (t === 'x') return (x) => x;
    if (t === 'a') return (_, k) => k;
    if (t && !Number.isNaN(Number(t))) return () => Number(t);
    throw new Error('token');
  };
  try {
    if (!tokens.length) return null;
    const at = sum();
    if (i < tokens.length || typeof at(1, 1) !== 'number') return null;
    return { at, slides: /(^|[^a-z])a([^a-z]|$)/.test(formula) };
  } catch {
    return null;
  }
}
