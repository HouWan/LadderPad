import { validSymbols, type SymbolEntry } from "./symbols";
import { blockGroups, instruction, span, type DataType } from "./instructions";
export const groups: Record<string, string[]> = {
  位逻辑: ["NO", "NC", "OUT", "S", "R", "P", "N", "NOT", "NOP"],
  ...blockGroups,
  程序控制: ["JMP", "LBL", "CALL", "RET"],
  自定义: ["BLOCK"],
};
export const names: Record<string, string> = {
  NO: "常开触点",
  NC: "常闭触点",
  OUT: "输出线圈",
  S: "置位线圈",
  R: "复位线圈",
  P: "上升沿",
  N: "下降沿",
  NOT: "取反",
  BLOCK: "功能块",
  wire: "水平线",
  down: "垂直线",
  branch: "并联分支",
};
export const kinds = Object.values(groups).flat();
export type Part = {
  params?: Record<string, string>;
  dataType?: DataType;
  // Relative row of each pin pair. Branches may insert intermediate rows.
  lanes?: number[];
  type: string;
  addr: string;
  label: string;
  note: string;
};
export type Cell = Part | null;
export type Network = {
  title: string;
  note: string;
  rows: Cell[][];
  links: number[][];
};
export type Project = {
  format: 2;
  symbols?: SymbolEntry[];
  name: string;
  nets: Network[];
};
// Each link is a column boundary joining this row to the next one.
export interface Simulator {
  scan(
    project: Project,
    inputs: ReadonlyMap<string, boolean>,
    elapsedMs: number,
  ): ReadonlyMap<string, boolean | number>;
}
export function part(type: string, addr = "", label = ""): Part {
  const def = instruction(type);
  const p: Part = { type, addr, label, note: "" };
  if (def) {
    p.params = {};
    p.lanes = Array.from({ length: span(def) }, (_, i) => i);
    if (def.types) p.dataType = def.types[0];
  }
  return p;
}
export function depth(cell: Cell) {
  return (cell?.lanes?.at(-1) ?? 0) + 1;
}
export function blockAt(n: Network, r: number, c: number) {
  for (let y = r; y >= 0; y--) {
    const cell = n.rows[y]?.[c];
    if (!cell) continue;
    if (cell.lanes && y + depth(cell) > r) return { cell, r: y, c };
    break;
  }
}
export function ensureSpace(n: Network) {
  let required = n.rows.length;
  n.rows.forEach((row, r) =>
    row.forEach((cell) => {
      required = Math.max(required, r + depth(cell));
    }),
  );
  if (required > 60) throw Error("功能块超出 60 行上限");
  while (n.rows.length < required) {
    n.rows.push(Array(n.rows[0].length).fill(null));
    n.links.push([]);
  }
}
export function network(title = "", cols = 8): Network {
  return {
    title,
    note: "",
    rows: [Array(cols).fill(null)],
    links: [[]],
  };
}
export function addBranch(n: Network, r: number, start: number, end: number) {
  if (!n.rows[r + 1]) {
    n.rows.push(Array(n.rows[0].length).fill(null));
    n.links.push([]);
  }
  for (let i = start; i < end; i++) n.rows[r + 1][i] ??= part("wire");
  for (const x of [start, end]) if (!n.links[r].includes(x)) n.links[r].push(x);
}
export function validate(p: Project) {
  if (p.symbols !== undefined && !validSymbols(p.symbols))
    throw Error("符号表格式错误或地址、名称重复");
  const str = (v: unknown) => typeof v === "string" && v.length <= 500;
  if (
    p.format !== 2 ||
    !str(p.name) ||
    !Array.isArray(p.nets) ||
    !p.nets.length ||
    p.nets.length > 100 ||
    !p.nets.every(
      (n) =>
        str(n.title) &&
        str(n.note) &&
        Array.isArray(n.rows) &&
        n.rows.length > 0 &&
        n.rows.length <= 60 &&
        Array.isArray(n.links) &&
        n.links.length === n.rows.length &&
        n.rows.every(
          (row, r) =>
            Array.isArray(row) &&
            row.length === n.rows[0].length &&
            row.length >= 2 &&
            row.length <= 40 &&
            row.every(
              (c) =>
                c === null ||
                ([...kinds, "wire"].includes(c.type) &&
                  [c.addr, c.label, c.note].every(str) &&
                  validBlock(c)),
            ) &&
            Array.isArray(n.links[r]) &&
            n.links[r].every(
              (x) =>
                Number.isInteger(x) &&
                x >= 0 &&
                x <= row.length &&
                r < n.rows.length - 1,
            ),
        ),
    )
  )
    throw Error("工程格式错误或超过限制（100 个网络，每个最多 60 行、40 列）");
  for (const n of p.nets) {
    n.rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (!cell?.lanes) return;
        for (let k = 1; k < depth(cell); k++) {
          if (n.rows[r + k]?.[c] !== null)
            throw Error("功能块需要连续的空格，请先移开下方元件");
        }
      }),
    );
  }
  return p;
}
function validBlock(p: Part) {
  const def = instruction(p.type);
  if (!def) return !p.lanes && !p.params;
  const lanes = p.lanes;
  return (
    Array.isArray(lanes) &&
    lanes.length === span(def) &&
    lanes[0] === 0 &&
    lanes.every(
      (x, i) => Number.isInteger(x) && x < 60 && (!i || x > lanes[i - 1]),
    ) &&
    (!def.types || def.types.includes(p.dataType!)) &&
    p.params &&
    typeof p.params === "object" &&
    !Array.isArray(p.params) &&
    Object.entries(p.params).every(
      ([key, v]) =>
        def.pins.some((pin) => pin.key === key && pin.type !== "BOOL") &&
        typeof v === "string" &&
        v.length <= 40,
    )
  );
}
