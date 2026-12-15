import { instruction, operandError, pinType } from "./instructions";
import { indexProject, canonical, addressError } from "./symbols";
import type { Part, Project } from "./model";

export const tick = 50;
export function initial() {
  return {
    ms: 0,
    scans: 0,
    bits: new Map<string, boolean>(),
    numbers: new Map<string, number>(),
    previous: new Map<Part, boolean[]>(),
    times: new Map<Part, number>(),
    lit: new Set<Part>(),
    links: new Set<string>(),
  };
}
type State = ReturnType<typeof initial>;
// A new simulation or reset models power-up. Pause preserves the scan count.
const systemBits = new Map<string, (state: State) => boolean>([
  ["SM0.0", () => true],
  ["SM0.1", (s) => s.scans === 1],
  ["SM0.3", (s) => s.scans === 1],
  ["SM0.5", (s) => s.ms % 1000 >= 500],
  ["SM0.6", (s) => s.scans % 2 === 1],
]);
type Op = { cell: Part; inputs: number[]; out: number; where: string };
const coils = ["OUT", "S", "R"];
// Vertical segments join row boundaries into a single node. Each column
// reads the preceding nodes and ORs parallel paths into the next column.
export function compile(project: Project) {
  const index = indexProject(project);
  const networks = project.nets.map((n, i) => {
    const ops: Op[] = [];
    let next = 1;
    const nodes = n.rows.map(() => [0]);
    const connected = new Set([0]),
      used = new Set<number>();
    const vertical: [string, number][] = [];
    for (let c = 0; c < n.rows[0].length; c++) {
      n.rows.forEach((_, r) => {
        const join = r > 0 && n.links[r - 1].includes(c + 1);
        const node = join ? nodes[r - 1][c + 1] : next++;
        nodes[r].push(node);
        if (join) vertical.push([[i, r - 1, c + 1].join(), node]);
        if (c === 0 && n.links[r].includes(0))
          vertical.push([[i, r, 0].join(), 0]);
      });
      n.rows.forEach((row, r) => {
        const cell = row[c];
        if (!cell) return;
        const where = `Network ${i + 1} · 第 ${r + 1} 行第 ${c + 1} 列`;
        function fail(reason: string): never {
          throw Error(where + " · " + reason);
        }
        const t = cell.type,
          def = instruction(t);
        if (
          !def &&
          !["NO", "NC", "wire", "P", "N", "NOT", "NOP", ...coils].includes(t)
        )
          fail(t + " 暂不支持模拟");
        if (def?.prefix || coils.includes(t) || ["NO", "NC"].includes(t)) {
          if (!cell.addr.trim()) fail("请填写 " + t + " 地址");
          const error = addressError(cell.addr, t);
          if (error) fail(error);
        }
        if (def)
          for (const pin of def.pins) {
            if (pin.type === "BOOL") continue;
            const v = cell.params?.[pin.key]?.trim();
            if (!v) return fail("请填写 " + pin.key);
            const problem = operandError(
              v,
              pinType(def, pin, cell.dataType),
              pin.side === "out",
            );
            if (problem) fail(pin.key + " · " + problem);
            if (def.prefix && Number(v) < 0) fail(pin.key + " 不能为负数");
          }
        const inputs = def
          ? def.pins
              .filter((p) => p.side === "in" && p.type === "BOOL")
              .map((p) => nodes[r + cell.lanes![p.row]][c])
          : [nodes[r][c]];
        for (const input of inputs) {
          if (!connected.has(input)) fail("输入未接通路，请检查左侧接线");
          used.add(input);
        }
        const out = nodes[r][c + 1];
        if (!coils.includes(t) && !def?.prefix) connected.add(out);
        ops.push({ cell, inputs, out, where });
      });
    }
    for (const op of ops) {
      const t = op.cell.type;
      if ((coils.includes(t) || instruction(t)?.prefix) && used.has(op.out))
        throw Error(op.where + " · 输出后不能串接元件");
      if (
        !used.has(op.out) &&
        !coils.includes(t) &&
        (!instruction(t) || compare[t])
      )
        throw Error(op.where + " · 线路没有连接输出");
    }
    return { ops, vertical };
  });
  if (!networks.some((n) => n.ops.length)) throw Error("请先绘制梯形图");
  for (const e of index.values()) {
    if (!e.refs.length) continue;
    if (
      e.issues.some((s) => s.startsWith("重复输出")) &&
      ["BOOL", "TIMER", "COUNTER"].includes(e.type)
    )
      throw Error(e.addr + " 重复输出，请检查符号表");
    if (["TIMER", "COUNTER"].includes(e.type) && !e.refs.some((r) => r.write))
      throw Error(e.addr + " 缺少对应功能块");
    if (e.addr.startsWith("SM") && e.refs.some((r) => r.write))
      throw Error(e.addr + " 为模拟时钟或系统位，不能写入");
    if (e.addr.startsWith("SM") && !systemBits.has(e.addr))
      throw Error(e.addr + " 暂不支持模拟");
  }
  return { networks, index };
}
export type Program = ReturnType<typeof compile>;
const compare: Record<string, (a: number, b: number) => boolean> = {
  "==": (a, b) => a === b,
  "<>": (a, b) => a !== b,
  "<": (a, b) => a < b,
  ">": (a, b) => a > b,
  "<=": (a, b) => a <= b,
  ">=": (a, b) => a >= b,
};
const math: Record<string, (a: number, b: number) => number> = {
  ADD: (a, b) => a + b,
  SUB: (a, b) => a - b,
  MUL: (a, b) => a * b,
  DIV: (a, b) => a / b,
};
function execute(s: State, op: Op, signals: boolean[], dt: number) {
  const { cell, where } = op,
    t = cell.type,
    a = canonical(cell.addr);
  const { bits, numbers, previous, times } = s;
  const [on, second, third] = signals,
    old = previous.get(cell) ?? [];
  const value = (key: string) => {
    const raw = cell.params![key];
    return numbers.get(canonical(raw)) ?? (Number(raw) || 0);
  };
  switch (t) {
    case "wire":
    case "NOP":
      return on;
    case "NO":
      return on && !!bits.get(a);
    case "NC":
      return on && !bits.get(a);
    case "NOT":
      return !on;
    case "P":
    case "N":
      previous.set(cell, signals);
      return t === "P" ? on && !old[0] : !on && !!old[0];
    case "OUT":
      bits.set(a, on);
      return on;
    case "S":
    case "R":
      if (on) bits.set(a, t === "S");
      return on;
  }
  const def = instruction(t)!;
  if (def.prefix) {
    previous.set(cell, signals);
    const limit = value(def.prefix === "T" ? "PT" : "PV");
    if (limit < 0) throw Error(where + " · 预设值不能为负数");
    let done = false;
    if (def.prefix === "T") {
      const off = t === "TOF";
      let ms = times.get(cell) ?? 0;
      if (off) {
        if (on) ms = 0;
        else if (bits.get(a)) ms += dt;
        done = on || (!!bits.get(a) && ms < limit * 100);
      } else {
        if (on) ms += dt;
        else if (t === "TON") ms = 0;
        done = (on || t === "TONR") && ms >= limit * 100;
      }
      ms = Math.min(ms, limit * 100);
      times.set(cell, ms);
      numbers.set(a, Math.floor(ms / 100));
    } else {
      let count = numbers.get(a) ?? 0;
      const rise = on && !old[0];
      if (t === "CTD") {
        count = second ? limit : Math.max(0, count - Number(rise));
        done = count === 0;
      } else {
        const both = t === "CTUD";
        count = (both ? third : second)
          ? 0
          : count + Number(rise) - Number(both && second && !old[1]);
        count = Math.max(-32768, Math.min(count, 32767));
        done = count >= limit;
      }
      numbers.set(a, count);
    }
    bits.set(a, done);
    return done;
  }
  if (!on) return false;
  const move = t.startsWith("MOV_"),
    x = value(move ? "IN" : "IN1"),
    y = move ? 0 : value("IN2");
  if (compare[t]) return compare[t](x, y);
  if (t === "DIV" && y === 0) throw Error(where + " · 除数为零");
  if (!t.startsWith("MOV_") && !math[t]) throw Error(where + " · 不支持 " + t);
  const kind = pinType(
    def,
    def.pins.find((p) => p.key === "OUT")!,
    cell.dataType,
  );
  const raw = move ? x : math[t](x, y);
  const result = kind === "REAL" ? Math.fround(raw) : Math.trunc(raw);
  if (!Number.isFinite(result) || operandError(String(result), kind, false))
    throw Error(where + " · 运算结果超出 " + kind + " 范围");
  numbers.set(canonical(cell.params!.OUT), result);
  return true;
}
export function scan(program: Program, prior: State, dt = tick) {
  const s = initial();
  s.ms = prior.ms + dt;
  s.bits = new Map(prior.bits);
  s.numbers = new Map(prior.numbers);
  s.previous = new Map(prior.previous);
  s.times = new Map(prior.times);
  s.scans = prior.scans + 1;
  for (const [addr, read] of systemBits) s.bits.set(addr, read(s));
  for (const { ops, vertical } of program.networks) {
    const hot = new Set([0]);
    for (const op of ops) {
      const on = execute(
        s,
        op,
        op.inputs.map((node) => hot.has(node)),
        dt,
      );
      if (on) {
        s.lit.add(op.cell);
        hot.add(op.out);
      }
    }
    for (const [key, node] of vertical) if (hot.has(node)) s.links.add(key);
  }
  return s;
}
