/** A reading of 25 minutes or more takes two places. */
export const LONG = 25;
const size = (minutes: number, columns: number) => (minutes >= LONG ? Math.min(2, columns) : 1);

/** How many columns every tile takes, so that each row ends at the same edge. Longer readings grow first. */
export function spans(minutes: number[], columns: number): number[] {
  const rows: number[][] = [];
  let used = columns;
  minutes.forEach((m, i) => {
    const wide = size(m, columns);
    if (used + wide > columns) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(i);
    used += wide;
  });
  // A tile alone in the last row takes a neighbour along.
  const [before, last] = [rows[rows.length - 2], rows[rows.length - 1]];
  if (last?.length === 1 && before?.length > 2 && size(minutes[last[0]], columns) + size(minutes[before[before.length - 1]], columns) <= columns) last.unshift(before.pop()!);
  const out = minutes.map((m) => size(m, columns));
  for (const row of rows) {
    const first = [...row].sort((a, b) => minutes[b] - minutes[a]);
    let rest = columns - row.reduce((sum, i) => sum + out[i], 0);
    for (let k = 0; rest > 0; k++, rest--) out[first[k % first.length]]++;
  }
  return out;
}

/** The width of every group. Small groups that follow each other share a row. */
export function widths(groups: number[][], columns: number): number[] {
  const need = groups.map((g) => g.reduce((sum, m) => sum + size(m, columns), 0));
  const out: number[] = [];
  for (let i = 0; i < need.length; ) {
    let [end, sum] = [i, 0];
    while (end < need.length && sum + need[end] <= columns) sum += need[end++];
    if (end - i < 2) {
      out.push(columns);
      i++;
      continue;
    }
    for (let k = i; k < end; k++) out.push(need[k] + (k === end - 1 ? columns - sum : 0));
    i = end;
  }
  return out;
}
