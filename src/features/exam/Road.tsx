'use client';

import { FC, useCallback, useRef, useState } from 'react';
import { DOMAINS, DOMAIN_NAME, GRADES, NODES, PASS, PATH, nodeAt, type Domain, type PathNode } from '@/lib/exam-path';
import type { MSATStageResponse } from '@/types/msat';

export interface Leg {
  node: PathNode;
  right: Record<Domain, number>;
}
export const total = (leg: Leg) => DOMAINS.reduce((n, d) => n + leg.right[d], 0);
export const passed = (leg: Leg) => total(leg) >= PASS;

/** The stages someone finished, as places on the road. */
export const legsOf = (responses: MSATStageResponse[], path: string[]): Leg[] =>
  [...(responses ?? [])].sort((a, b) => a.stageNumber - b.stageNumber).map((r) => ({ node: nodeAt(r.stageNumber, path), right: { knowing: r.knowingCorrect, applying: r.applyingCorrect, reasoning: r.reasoningCorrect } }));

const LAST = NODES.filter((n) => PATH[n].stage === 3);
export function gradeOf(legs: Leg[]): (typeof GRADES)[number] | null {
  const last = legs.find((l) => PATH[l.node].stage === 3);
  return last ? GRADES[LAST.indexOf(last.node) + (passed(last) ? 0 : 1)] : null;
}
/** Where each place leads: up after eight right answers, down below that. */
const NEXT: Partial<Record<PathNode, [PathNode, PathNode]>> = {
  stage1_medium: ['stage2_tinggi', 'stage2_rendah'],
  stage2_tinggi: ['stage3_lebih_tinggi', 'stage3_medium_tinggi'],
  stage2_rendah: ['stage3_medium_rendah', 'stage3_sangat_rendah'],
};
export const nextNode = (leg: Leg): PathNode | null => NEXT[leg.node]?.[passed(leg) ? 0 : 1] ?? null;

/** How far down each place stands, from 0 (hardest) to 1. */
const LEVEL: Record<PathNode, number> = { stage1_medium: 0.5, stage2_tinggi: 0.29, stage2_rendah: 0.71, stage3_lebih_tinggi: 0.17, stage3_medium_tinggi: 0.39, stage3_medium_rendah: 0.61, stage3_sangat_rendah: 0.83 };
const gradeLevel = (i: number) => 0.06 + i * 0.22;
export const COLOR: Record<Domain, string> = { knowing: '#5b2be0', applying: '#1e82ff', reasoning: '#e3a008' };

interface RoadProps {
  legs: Leg[];
  /** Said aloud instead of the picture. */
  label: string;
}
/**
 * The exam as one picture: twelve dots for every set of questions, and a dotted road between them.
 * Only the stages that were made have colour. On a phone the road runs downwards.
 */
export const Road: FC<RoadProps> = ({ legs, label }) => {
  const [width, setWidth] = useState(0);
  const watcher = useRef<ResizeObserver | null>(null);
  const box = useCallback((node: HTMLElement | null) => {
    watcher.current?.disconnect();
    if (!node) return;
    watcher.current = new ResizeObserver(() => setWidth(node.clientWidth));
    watcher.current.observe(node);
  }, []);
  const tall = width < 700;
  const height = tall ? 640 : width > 1300 ? 680 : 610;
  const top0 = tall ? 0 : 44;
  const gap = tall ? 10 : Math.min(17, Math.max(12, width / 80));
  const r = gap * 0.37;
  const half = gap * 1.5 + r;
  const across = tall ? 0 : Math.max(0, width - 134);
  const at = (stage: number, level: number): [number, number] =>
    tall ? [width * (1 - level) * 1.06 - width * 0.03, [0, 74, 246, 424, 560][stage]] : [[0, half + 34, across * 0.36, across * 0.7, across][stage], top0 + level * (height - top0 - 30) + 14];
  const place = (n: PathNode) => at(PATH[n].stage, LEVEL[n]);
  const goal = (i: number) => at(4, gradeLevel(i));

  const leg = (n: PathNode) => legs.find((l) => l.node === n);
  const reached = gradeOf(legs);
  const curve = ([x1, y1]: [number, number], [x2, y2]: [number, number], end: number) => {
    if (tall) {
      const [a, b] = [y1 + gap * 2.2 + 26, y2 - end];
      return `M${x1} ${a}C${x1} ${(a + b) / 2} ${x2} ${(a + b) / 2} ${x2} ${b}`;
    }
    const [a, b] = [x1 + half + 14, x2 - end];
    return `M${a} ${y1}C${(a + b) / 2} ${y1} ${(a + b) / 2} ${y2} ${b} ${y2}`;
  };
  const roads: Array<{ key: string; d: string; on: boolean }> = [];
  for (const n of NODES) {
    const here = leg(n);
    [0, 1].forEach((down) => {
      const taken = !!here && passed(here) === !down;
      const next = NEXT[n]?.[down];
      const i = LAST.indexOf(n) + down;
      roads.push({ key: `${n}${down}`, d: next ? curve(place(n), place(next), tall ? gap + r + (17 + PATH[next].name.split(' ').length * 17) : half + 14) : curve(place(n), goal(i), 16), on: taken });
    });
  }
  return (
    <div className="e-road" ref={box} style={{ minHeight: height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {!tall &&
            ['Tahap 1', 'Tahap 2', 'Tahap 3', 'Predikat'].map((name, i) => (
              <text key={name} x={i === 3 ? at(4, 0)[0] + 19 : at(i + 1, 0)[0]} y={16} className={`h ${i === 3 ? 'l' : ''}`}>
                {name}
              </text>
            ))}
          {roads
            .sort((a, b) => Number(a.on) - Number(b.on))
            .map((p) => (
              <path key={p.key} d={p.d} className={p.on ? 'on' : ''} />
            ))}
          {NODES.map((n) => {
            const [x, y] = place(n);
            const here = leg(n);
            const words = tall ? PATH[n].name.split(' ') : [PATH[n].name];
            const top = y - gap - r - 12;
            return (
              <g key={n} className={here ? 'on' : ''}>
                {DOMAINS.map((d, row) => [0, 1, 2, 3].map((i) => <circle key={`${d}${i}`} cx={x + (i - 1.5) * gap} cy={y + (row - 1) * gap} r={here ? r : r * 0.62} style={here ? { fill: i < here.right[d] ? COLOR[d] : '#d9dfee' } : undefined} />))}
                <text x={x} y={top - (words.length - 1) * 17}>
                  {words.map((w, i) => (
                    <tspan key={w} x={x} dy={i ? 17 : 0}>
                      {w}
                    </tspan>
                  ))}
                </text>
                {here && (
                  <text x={x} y={y + gap + r + 21} className="n">
                    {total(here)} dari 12
                  </text>
                )}
              </g>
            );
          })}
          {GRADES.map((g, i) => {
            const [x, y] = goal(i);
            const on = g === reached;
            return (
              <g key={g} className={on ? 'on goal' : 'goal'}>
                <circle cx={x} cy={y} r={on ? 9 : 5} />
                {tall ? (
                  <text x={Math.min(width - 38, Math.max(38, x))} y={y + 27 + (i % 2) * 20}>
                    {g}
                  </text>
                ) : (
                  <text x={x + 19} y={y + 6}>
                    {g}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
};
/** What the three colours stand for. */
export const RoadKey: FC = () => (
  <ul className="e-key">
    {DOMAINS.map((d) => (
      <li key={d} style={{ '--c': COLOR[d] } as React.CSSProperties}>
        {DOMAIN_NAME[d]}
      </li>
    ))}
    <li className="miss">Belum benar</li>
  </ul>
);
export const roadWords = (legs: Leg[]) => `${legs.map((l) => `Tahap ${PATH[l.node].stage}, tingkat ${PATH[l.node].name.toLowerCase()}, ${total(l)} dari 12 benar`).join('. ')}${gradeOf(legs) ? `. Predikat ${gradeOf(legs)}` : ''}.`;
