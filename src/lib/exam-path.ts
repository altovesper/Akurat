import { getBranchKey, shuffle, STAGE_BRANCHES } from './msat-session';
import type { MSATStageDifficulty } from '@/types/msat';

/** The seven question sets of one exam, in the order they are drawn: the harder branch is always above. */
export type PathNode = 'stage1_medium' | 'stage2_tinggi' | 'stage2_rendah' | 'stage3_lebih_tinggi' | 'stage3_medium_tinggi' | 'stage3_medium_rendah' | 'stage3_sangat_rendah';
export type Domain = 'knowing' | 'applying' | 'reasoning';
export const DOMAINS: Domain[] = ['knowing', 'applying', 'reasoning'];
export const DOMAIN_NAME: Record<Domain, string> = { knowing: 'Knowing', applying: 'Applying', reasoning: 'Reasoning' };
export const DOMAIN_ABOUT: Record<Domain, string> = { knowing: 'Pemahaman konsep', applying: 'Penerapan konsep', reasoning: 'Penalaran konsep' };

interface NodeInfo {
  stage: 1 | 2 | 3;
  name: string;
  /** What the question bank calls this level. The first is written by the form, the others are older spellings. */
  labels: string[];
  difficulty: string;
  /** The grade for passing and for missing the last stage. */
  grades?: [string, string];
}
export const PATH: Record<PathNode, NodeInfo> = {
  stage1_medium: { stage: 1, name: 'Medium', labels: ['Medium'], difficulty: 'sedang' },
  stage2_tinggi: { stage: 2, name: 'Tinggi', labels: ['Tinggi'], difficulty: 'sukar' },
  stage2_rendah: { stage: 2, name: 'Rendah', labels: ['Rendah'], difficulty: 'mudah' },
  stage3_lebih_tinggi: { stage: 3, name: 'Lebih Tinggi', labels: ['Lebih Tinggi', 'Tinggi'], difficulty: 'sangat_sukar', grades: ['Istimewa', 'Unggul'] },
  stage3_medium_tinggi: { stage: 3, name: 'Medium Lebih Tinggi', labels: ['Medium Lebih Tinggi', 'Medium'], difficulty: 'sedang', grades: ['Unggul', 'Madya'] },
  stage3_medium_rendah: { stage: 3, name: 'Medium Lebih Rendah', labels: ['Medium Lebih Rendah', 'Medium'], difficulty: 'mudah', grades: ['Madya', 'Semenjana'] },
  stage3_sangat_rendah: { stage: 3, name: 'Sangat Rendah', labels: ['Sangat Rendah', 'Rendah'], difficulty: 'sangat_mudah', grades: ['Semenjana', 'Terbatas'] },
};
export const NODES = Object.keys(PATH) as PathNode[];
export const GRADES = ['Istimewa', 'Unggul', 'Madya', 'Semenjana', 'Terbatas'] as const;
export const NEEDED = 4;
/** Right answers out of twelve that send someone up. */
export const PASS = 8;

export const nodeName = (node: PathNode) => `Tahap ${PATH[node].stage}, ${PATH[node].name.toLowerCase()}`;

interface Placed {
  stage: number;
  categoryLabel?: string;
}
/** The nodes a question can be used for. An older "Medium" of stage 3 fits both middle branches. */
export const nodesOf = (q: Placed): PathNode[] => NODES.filter((n) => PATH[n].stage === q.stage && PATH[n].labels.includes(q.categoryLabel ?? ''));

/** Where a participant stands, from the levels they were sent to. */
export function nodeAt(stage: number, path: readonly string[]): PathNode {
  const s = Math.min(3, Math.max(1, stage || 1));
  return getBranchKey(s, (path[s - 1] ?? 'medium') as MSATStageDifficulty, [...path]) as PathNode;
}

export type Picks = Record<PathNode, Record<Domain, string[]>>;
export const noPicks = (): Picks => Object.fromEntries(NODES.map((n) => [n, { knowing: [], applying: [], reasoning: [] }])) as unknown as Picks;

interface Stocked extends Placed {
  id: string;
  cognitiveDomain: string;
}
/**
 * Fills the open places of these nodes at random: every fitting question has the same chance, however many the bank holds.
 * A question goes to one node only, so nobody meets the same question twice.
 */
export function fillPicks<T extends Stocked>(picks: Picks, questions: readonly T[], nodes: readonly PathNode[], rng: () => number = Math.random): Picks {
  const next = structuredClone(picks);
  const used = new Set(NODES.flatMap((n) => DOMAINS.flatMap((d) => next[n][d])));
  for (const domain of DOMAINS) {
    const free = shuffle(questions.filter((q) => q.cognitiveDomain === domain && !used.has(q.id)), rng);
    const fits = new Map(nodes.map((n) => [n, free.filter((q) => nodesOf(q).includes(n)).map((q) => q.id)]));
    const holder = new Map<string, PathNode>();
    // Two middle branches of stage 3 can share a question. It moves over when its holder can take another one instead.
    const place = (node: PathNode, seen: Set<string>): boolean => {
      const ids = fits.get(node) ?? [];
      const open = ids.find((id) => !holder.has(id));
      const got = open ?? ids.find((id) => !seen.has(id) && holder.get(id) !== node && (seen.add(id), place(holder.get(id)!, seen)));
      if (got) holder.set(got, node);
      return !!got;
    };
    for (const node of nodes) for (let left = NEEDED - next[node][domain].length; left > 0 && place(node, new Set()); left--);
    for (const [id, node] of holder) next[node][domain].push(id);
  }
  return next;
}
export const pickedOf = (picks: Picks, node: PathNode) => DOMAINS.reduce((n, d) => n + picks[node][d].length, 0);
export const isFull = (picks: Picks, node: PathNode) => DOMAINS.every((d) => picks[node][d].length === NEEDED);

// The server checks the same seven sets; a difference here would only show when saving.
if (NODES.some((n) => STAGE_BRANCHES[n] !== PATH[n].stage)) throw new Error('exam path and server branches differ');
