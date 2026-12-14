import { addBranch, part, type Network, type Part, type Cell } from "./model";
import type { Pos } from "./Diagram";
export const defaults = {
  address: true,
  label: true,
  note: true,
  gridSize: 20,
  spacing: 100,
  font: 16,
  dark: false,
  right: false,
  keys: false,
  increment: true,
  align: false,
  rail: false,
  quick: false,
};
export type Settings = typeof defaults;
export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem("ladderpad-display") || "{}");
    // Earlier versions persisted align:true even when it was never selected.
    return {
      ...defaults,
      ...saved,
      align: saved.rail !== undefined && saved.align === true,
    };
  } catch {
    return defaults;
  }
}
export function increment(value: string) {
  const bit = /^(SM|[IQMV])(\d+)\.([0-7])$/i.exec(value);
  if (bit)
    return (
      bit[1].toUpperCase() +
      (Number(bit[2]) + (bit[3] === "7" ? 1 : 0)) +
      "." +
      ((Number(bit[3]) + 1) % 8)
    );
  return value.replace(
    /^(T|C|VB|VW|VD)(\d+)$/i,
    (_, prefix, num) =>
      prefix.toUpperCase() +
      (Number(num) + ({ VW: 2, VD: 4 }[String(prefix).toUpperCase()] || 1)),
  );
}
export const coil = (type: string) => ["OUT", "S", "R"].includes(type);
export const outputBlock = (type: string) =>
  ["TON", "TOF", "TONR", "CTU", "CTD", "CTUD"].includes(type);
export const output = (type: string) => coil(type) || outputBlock(type);
export function outputColumn(n: Network, r: number, c: number, align: boolean) {
  const row = n.rows[r];
  const existing = row.findIndex((cell) => cell && output(cell.type));
  if (existing >= 0) return existing;
  if (align) return row.length - 1;
  return Math.min(row.length - 1, c + Number(occupied(row[c])));
}
export function grow(n: Network) {
  const size = n.rows[0].length;
  if (size < 40 && n.rows.some((row) => row[size - 1]))
    for (const row of n.rows) row.push(null);
}
export function occupied(cell: Cell) {
  return !!cell && cell.type !== "wire";
}
export function connect(n: Network, r: number, c: number) {
  const row = n.rows[r];
  const boundaries = [...n.links[r], ...(n.links[r - 1] || [])];
  // Stop at the nearest junction or existing cell. Empty space on the right
  // stays unconnected until another element is placed.
  let left = c;
  while (left > 0 && !boundaries.includes(left) && !row[left - 1]) left--;
  let right = c + 1;
  while (right < row.length && !boundaries.includes(right) && !row[right])
    right++;
  for (let x = left; x < c; x++) row[x] = part("wire");
  if (right < row.length || boundaries.includes(right)) {
    for (let x = c + 1; x < right; x++) row[x] = part("wire");
  }
}
export function clearCell(n: Network, r: number, c: number) {
  const row = n.rows[r];
  const boundary = Math.max(
    0,
    ...[...n.links[r], ...(n.links[r - 1] || [])].filter((x) => x <= c + 1),
  );
  if (!occupied(row[c])) {
    row[c] = null;
    return;
  }
  if (row[c + 1] || boundary === c + 1) {
    row[c] = part("wire");
    return;
  }
  row[c] = null;
  for (let x = c - 1; x >= boundary && row[x]?.type === "wire"; x--)
    row[x] = null;
}
// Expand the grid at junctions so all parallel paths keep their endpoints.
function column(n: Network, c: number) {
  n.rows.forEach((row) => row.splice(c, 0, row[c] ? part("wire") : null));
  n.links = n.links.map((xs) => xs.map((x) => (x > c ? x + 1 : x)));
}
export function insert(
  n: Network,
  r: number,
  c: number,
  p: Part,
  replace = false,
) {
  const row = n.rows[r];
  if (!replace && occupied(row[c])) {
    const stop = Math.min(
      row.length,
      ...[...n.links[r], ...(n.links[r - 1] || [])].filter((x) => x > c),
    );
    let free = c;
    while (free < stop && occupied(row[free])) free++;
    if (free === stop) column(n, c);
    else {
      row.splice(free, 1);
      row.splice(c, 0, null);
    }
  }
  row[c] = p;
  if (!replace) connect(n, r, c);
}
export function branch(
  n: Network,
  r: number,
  start: number,
  end: number,
  above = false,
) {
  const dest = above ? r : r + 1;
  if (above || n.rows[dest]?.slice(start, end).some(Boolean)) {
    const through = n.links[dest - 1]?.slice() || [];
    n.rows.splice(dest, 0, Array(n.rows[0].length).fill(null));
    n.links.splice(dest, 0, through);
  }
  addBranch(n, r, start, end);
  return dest;
}
export function branchAt(n: Network, r: number, c: number, above: boolean) {
  const level = above ? r : r - 1;
  const xs = n.links[level] || [];
  const start = Math.max(...xs.filter((x) => x <= c)),
    end = Math.min(...xs.filter((x) => x > c));
  if (!Number.isFinite(start + end)) return;
  const row = n.rows[r];
  const other = n.links[above ? r - 1 : r] || [];
  if (other.some((x) => x > start && x < end) || row[start - 1] || row[end])
    return;
  return { start, end, level };
}
export function removeBranch(n: Network, r: number, c: number, above: boolean) {
  const span = branchAt(n, r, c, above);
  if (!span) throw Error("请选择一条完整的独立支路");
  const { start, end, level } = span;
  const xs = n.links[level];
  const other = n.links[above ? r - 1 : r] || [];
  const row = n.rows[r];
  row.fill(null, start, end);
  n.links[level] = xs.filter(
    (x) => (x !== start && x !== end) || other.includes(x),
  );
  if (!row.some(Boolean)) removeRow(n, r);
}
export function removeRow(n: Network, r: number) {
  if (n.rows.length <= 1) return;
  // Only junctions crossing both sides of the removed row survive.
  if (r > 0)
    n.links[r - 1] = n.links[r - 1].filter((x) => n.links[r].includes(x));
  n.rows.splice(r, 1);
  n.links.splice(r, 1);
  n.links[n.rows.length - 1] = [];
}
export function shiftLink(n: Network, from: Pos, to: number) {
  const { r, c } = from;
  if (c === to) return;
  const xs = n.links[r];
  const low = Math.min(c, to),
    high = Math.max(c, to);
  if (xs.some((x) => x !== c && x >= low && x <= high))
    throw Error("不能跨过其他接线点");
  const row = n.rows[r + 1];
  if (row.slice(low, high).some(occupied)) throw Error("请先移动支路上的元件");
  if (n.links[r + 1].some((x) => x >= low && x <= high))
    throw Error("请先调整下层分支");
  if (row[c - 1] && row[c]) throw Error("共享接点需要先拆分支路");
  const extending = c < to ? !!row[c - 1] : !!row[c];
  for (let x = low; x < high; x++) {
    row[x] = extending ? part("wire") : null;
    n.rows[r][x] ??= part("wire");
  }
  xs[xs.indexOf(c)] = to;
}
