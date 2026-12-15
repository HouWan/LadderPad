import {
  bitError,
  instruction,
  operandError,
  pinType,
  type DataType,
} from "./instructions";
import type { Project, Part } from "./model";

export type SymbolEntry = {
  addr: string;
  name: string;
  type: DataType | "TIMER" | "COUNTER";
  note: string;
};
export type Reference = {
  i: number;
  r: number;
  c: number;
  cell: Part;
  pin?: string;
  write: boolean;
  expected: SymbolEntry["type"];
};
export type Entry = SymbolEntry & {
  refs: Reference[];
  issues: string[];
  saved: boolean;
};
export function canonical(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/^([A-Z]+)0+(?=\d)/, "$1");
}
export function typesFor(addr: string): SymbolEntry["type"][] {
  if (/^T\d{1,3}$/.test(addr) && Number(addr.slice(1)) <= 255) return ["TIMER"];
  if (/^C\d{1,3}$/.test(addr) && Number(addr.slice(1)) <= 255)
    return ["COUNTER"];
  if (/^(SM|[IQMVLS])\d+\.[0-7]$/.test(addr)) return ["BOOL"];
  const size = /^(?:SM|[IQMVLS])([BWD])\d+$/.exec(addr)?.[1];
  return size === "B"
    ? ["BYTE"]
    : size === "W"
      ? ["WORD", "INT"]
      : size === "D"
        ? ["DWORD", "DINT", "REAL"]
        : [];
}
export function addressError(raw: string, code: string) {
  const a = canonical(raw);
  if (!a) return "";
  const prefix = instruction(code)?.prefix;
  if (prefix)
    return a.startsWith(prefix) && typesFor(a).length
      ? ""
      : `编号范围为 ${prefix}0 至 ${prefix}255`;
  if (!["NO", "NC", "OUT", "S", "R"].includes(code)) return "";
  if (/^[TC]\d+$/.test(a) && !typesFor(a).length)
    return "定时器或计数器编号应在 0 至 255 之间";
  if (/^(SM|[IQMVLS])\d+\.?\d*$/.test(a) && !typesFor(a).length)
    return "位号应为 .0 至 .7，例如 I0.0";
  return bitError(a, ["OUT", "S", "R"].includes(code));
}
function mismatch(a: string, ref: Reference) {
  if (!ref.pin) return addressError(a, ref.cell.type);
  const kind = ref.expected as DataType;
  return operandError(a, kind, ref.write);
}
export function validSymbols(entries: SymbolEntry[]) {
  if (!Array.isArray(entries)) return false;
  const keys = new Set<string>(),
    names = new Set<string>();
  for (const e of entries) {
    if (
      !e ||
      ![e.addr, e.name, e.note].every(
        (s) => typeof s === "string" && s.length <= 500,
      ) ||
      e.addr.length > 40 ||
      e.name !== e.name.trim() ||
      canonical(e.addr) !== e.addr ||
      !typesFor(e.addr).includes(e.type) ||
      keys.has(e.addr) ||
      (e.name && names.has(e.name.toUpperCase()))
    )
      return false;
    keys.add(e.addr);
    names.add(e.name.toUpperCase());
  }
  return true;
}
export function repeatedWrite(codes: string[]) {
  return (
    codes.length > 1 &&
    !(codes.length === 2 && codes.includes("S") && codes.includes("R"))
  );
}
export function indexProject(p: Project) {
  const entries = new Map<string, Entry>();
  for (const item of p.symbols ?? [])
    entries.set(item.addr, { ...item, refs: [], issues: [], saved: true });
  function add(value: string, ref: Reference) {
    const addr = canonical(value);
    if (!addr) return;
    const types = typesFor(addr);
    const entry: Entry = entries.get(addr) ?? {
      addr,
      name: "",
      type: types.includes(ref.expected)
        ? ref.expected
        : (types[0] ?? ref.expected),
      note: "",
      refs: [],
      issues: [],
      saved: false,
    };
    if (
      !entry.saved &&
      !ref.pin &&
      ref.cell.label &&
      (!entry.name || ref.write)
    )
      entry.name = ref.cell.label;
    entry.refs.push(ref);
    entries.set(addr, entry);
  }
  p.nets.forEach((net, i) =>
    net.rows.forEach((row, r) =>
      row.forEach((cell, c) => {
        if (!cell) return;
        const pos = { i, r, c, cell },
          def = instruction(cell.type);
        if (def?.prefix)
          add(cell.addr, {
            ...pos,
            write: true,
            expected: def.prefix === "T" ? "TIMER" : "COUNTER",
          });
        else if (["NO", "NC", "OUT", "S", "R"].includes(cell.type))
          add(cell.addr, {
            ...pos,
            write: !["NO", "NC"].includes(cell.type),
            expected: "BOOL",
          });
        if (def)
          for (const pin of def.pins) {
            const value = cell.params?.[pin.key]?.trim();
            if (
              !value ||
              pin.type === "BOOL" ||
              /^[+-]?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?$/i.test(value)
            )
              continue;
            add(value, {
              ...pos,
              pin: pin.key,
              write: pin.side === "out",
              expected: pinType(def, pin, cell.dataType),
            });
          }
      }),
    ),
  );
  const names = new Map<string, Entry[]>();
  for (const e of entries.values()) {
    const error = e.refs.map((ref) => mismatch(e.addr, ref)).find(Boolean);
    if (error || !typesFor(e.addr).length)
      e.issues.push(error || "地址格式错误");
    const writes = e.refs.filter((r) => r.write);
    if (repeatedWrite(writes.map((ref) => ref.cell.type)))
      e.issues.push(`重复输出 · ${writes.length} 处写入`);
    if (e.name) {
      const key = e.name.toUpperCase(),
        group = names.get(key) ?? [];
      group.push(e);
      names.set(key, group);
    }
  }
  for (const group of names.values())
    if (group.length > 1) for (const e of group) e.issues.push("符号名称重复");
  return entries;
}
export function checkEdit(
  index: Map<string, Entry>,
  source: Entry | undefined,
  item: SymbolEntry,
) {
  if (item.addr.length > 40) return "地址最多 40 个字符";
  if (!item.addr || !typesFor(item.addr).includes(item.type))
    return "请输入有效地址，例如 I0.0、T37 或 VW10";
  if (item.addr !== source?.addr && index.has(item.addr))
    return "目标地址已存在，请选择其他地址";
  if (!item.name && !source) return "请填写符号名称";
  if (item.name && (!source?.saved || item.name !== source.name)) {
    for (const e of index.values())
      if (
        e !== source &&
        (e.saved || item.name !== source?.name) &&
        e.name.toUpperCase() === item.name.toUpperCase()
      )
        return "符号名称已用于 " + e.addr;
  }
  for (const ref of source?.refs ?? []) {
    const error = mismatch(item.addr, ref);
    if (error)
      return `Network ${ref.i + 1} · ${ref.cell.type} ${ref.pin ?? ""} ${error}`;
  }
  return "";
}
// Replacements use the exact fields collected from the original project, never text search.
export function applyEdit(
  p: Project,
  source: Entry | undefined,
  item: SymbolEntry,
) {
  const entries = (p.symbols ?? []).filter((e) => e.addr !== source?.addr);
  entries.push(item);
  p.symbols = entries;
  for (const ref of source?.refs ?? []) {
    const cell = p.nets[ref.i].rows[ref.r][ref.c]!;
    if (ref.pin) cell.params![ref.pin] = item.addr;
    else {
      cell.addr = item.addr;
      if (!cell.lanes && source?.name !== item.name) cell.label = item.name;
    }
  }
}
