/**
 * Three-question version of the exam route. The rules mirror
 * getPredikatFromStageResults in lib/msat-engine: one question stands in for
 * a stage of twelve, so a right answer means "stage passed".
 */
export type Level = 'tinggi' | 'sedang' | 'rendah';
export const PREDIKAT = ['Terbatas', 'Semenjana', 'Madya', 'Unggul', 'Istimewa'] as const;

export interface DemoQuestion { ask: string; given?: string; options: string[]; right: number; why: string }

export const LEVEL_NAME: Record<Level, string> = { tinggi: 'sulit', sedang: 'sedang', rendah: 'mudah' };

export function nextLevel(a: boolean[]): Level {
  if (a.length === 0) return 'sedang';
  if (a.length === 1) return a[0] ? 'tinggi' : 'rendah';
  if (a[0]) return a[1] ? 'tinggi' : 'sedang';
  return a[1] ? 'sedang' : 'rendah';
}

/** Rank 0 (Terbatas) to 4 (Istimewa). */
export function rankOf([s1, s2, s3]: boolean[]): number {
  return (s1 ? 2 : 0) + (s1 === s2 ? (s1 ? 1 : 0) : s1 ? 0 : 1) + (s3 ? 1 : 0);
}

export const DEMO_QUESTIONS: Record<string, DemoQuestion> = {
  '0-sedang': { ask: 'Berapa massa 0,5 mol air?', given: 'Ar H = 1, O = 16', options: ['18 gram', '9 gram', '36 gram', '8 gram'], right: 1, why: '18 gram per mol dikali 0,5 mol.' },
  '1-tinggi': { ask: '4 mol H₂ bertemu 1 mol O₂. Berapa mol air yang terbentuk?', given: '2H₂ + O₂ → 2H₂O', options: ['4 mol', '5 mol', '2 mol', '1 mol'], right: 2, why: 'Oksigennya habis lebih dulu.' },
  '1-rendah': { ask: 'Berapa massa molar CO₂?', given: 'Ar C = 12, O = 16', options: ['28 g/mol', '44 g/mol', '40 g/mol', '192 g/mol'], right: 1, why: '12 ditambah dua kali 16.' },
  '2-tinggi': { ask: 'Berapa mL HCl 0,2 M untuk menetralkan 50 mL NaOH 0,1 M?', given: 'HCl + NaOH → NaCl + H₂O', options: ['100 mL', '50 mL', '10 mL', '25 mL'], right: 3, why: 'Basanya 5 mmol, dan 25 mL HCl 0,2 M juga 5 mmol.' },
  '2-sedang': { ask: 'Berapa mol ion Cl⁻ di dalam 0,2 mol CaCl₂?', options: ['0,4 mol', '0,2 mol', '0,1 mol', '0,6 mol'], right: 0, why: 'Tiap CaCl₂ melepas dua ion Cl⁻.' },
  '2-rendah': { ask: 'Berapa koefisien NH₃ supaya reaksinya setara?', given: 'N₂ + 3H₂ → … NH₃', options: ['1', '3', '2', '4'], right: 2, why: 'Dua atom N di kiri, jadi 2NH₃ di kanan.' },
};
