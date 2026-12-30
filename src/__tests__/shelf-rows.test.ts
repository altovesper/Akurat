import { describe, expect, it } from 'vitest';
import { spans, widths } from '@/features/classroom/ui/rows';

/** Sums of the rows the tiles really fall into, in order. */
const rows = (all: number[], columns: number) => {
  const out: number[] = [];
  let sum = 0;
  for (const s of all) {
    if (sum + s > columns) (out.push(sum), (sum = 0));
    sum += s;
  }
  return [...out, sum];
};

describe('rows of readings', () => {
  it('gives a reading of 25 minutes or more two places', () => {
    expect(spans([20, 20, 25, 30, 25], 4)).toEqual([1, 1, 2, 2, 2]);
  });

  it('ends every row at the same edge, whatever the lengths', () => {
    for (const columns of [2, 4])
      for (let n = 1; n <= 13; n++) {
        const minutes = Array.from({ length: n }, (_, i) => 12 + ((i * 17 + n * 5) % 25));
        expect(rows(spans(minutes, columns), columns)).toEqual(rows(spans(minutes, columns), columns).map(() => columns));
      }
  });

  it('does not leave one tile alone below a full row', () => {
    expect(spans([20, 20, 20, 20, 20], 4)).toEqual([2, 1, 1, 2, 2]);
  });

  it('lets small groups share a row and gives the rest a row of their own', () => {
    expect(widths([[20, 20, 25, 30, 25], [20], [22, 18, 22], [22, 22, 22]], 4)).toEqual([4, 1, 3, 4]);
    expect(widths([[20], [20]], 4)).toEqual([1, 3]);
    expect(widths([[20]], 4)).toEqual([4]);
  });
});
