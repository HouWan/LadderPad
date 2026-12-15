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
export const examples = [
  "电机启停控制",
  "单按钮点动",
  "电机正反转互锁",
  "多地启停",
  "通电延时",
  "断电延时",
  "定时闪烁",
  "计数控制",
  "顺序控制",
  "星三角启动示意",
  "保持延时",
  "减计数",
  "双向计数",
  "数据传送",
  "数值比较",
  "四则运算",
];
export function example(i: number, align = false): Project {
  const nets: Network[] = [];
  function rung(title: string, inputs: string[], out: string, hold = false) {
    const n = network(title);
    const parse = (s: string) => {
      const [type, a, l] = s.split(" ");
      const def = instruction(type);
      if (!def) return part(type, a, l);
      const item = part(type, def.prefix ? a : "");
      for (const entry of s.split(" ").slice(def.prefix ? 2 : 1)) {
        const [key, value] = entry.split("=");
        item.params![key] = value;
      }
      return item;
    };
    inputs.forEach((input, c) => (n.rows[0][c] = parse(input)));
    const target =
      align &&
      !instruction(out.split(" ")[0])?.pins.some((pin) => pin.side === "out")
        ? n.rows[0].length - 1
        : inputs.length;
    for (let j = inputs.length; j < target; j++) n.rows[0][j] = part("wire");
    n.rows[0][target] = parse(out);
    if (hold) {
      addBranch(n, 0, 0, 1);
      n.rows[1][0] = part("NO", parse(out).addr, "自锁触点");
    }
    ensureSpace(n);
    nets.push(n);
    return n;
  }
  const start = "NO I0.0 启动按钮",
    stop = "NC I0.1 停止按钮",
    motor = "OUT Q0.0 电机",
    running = "NO Q0.0 电机运行";
  function counterRung(title: string, out: string, inputs: string[]) {
    const n = rung(title, [inputs[0]], out);
    const col = n.rows[0].findIndex((p) => p?.lanes);
    inputs.slice(1).forEach((line, index) => {
      const [type, addr, label] = line.split(" ");
      n.rows[index + 1][0] = part(type, addr, label);
      for (let c = 1; c < col; c++) n.rows[index + 1][c] = part("wire");
    });
  }
  switch (i) {
    case 0:
      rung("电机启停与自锁", [start, stop, "NC I0.2 过载保护"], motor, true);
      rung("运行指示灯", [running], "OUT Q0.1 运行灯");
      break;
    case 1:
      rung("点动", [start], motor);
      break;
    case 2:
      rung("正转", [start, stop, "NC Q0.1 反转互锁"], "OUT Q0.0 正转", true);
      rung(
        "反转",
        ["NO I0.2 反转按钮", stop, "NC Q0.0 正转互锁"],
        "OUT Q0.1 反转",
        true,
      );
      break;
    case 3: {
      const n = rung("两地控制", [start, stop, "NC I0.3 停止二"], motor, true);
      addBranch(n, 1, 0, 1);
      n.rows[2][0] = part("NO", "I0.2", "启动二");
      break;
    }
    case 4:
    case 5:
      rung("延时", [start], (i === 4 ? "TON" : "TOF") + " T37 PT=50");
      rung("输出", ["NO T37"], motor);
      break;
    case 6:
      rung("周期信号", ["NO SM0.5 时钟位"], "OUT Q0.0 指示灯");
      break;
    case 7:
      counterRung("计数", "CTU C0 PV=10", ["NO I0.0 脉冲", "NO I0.1 复位"]);
      rung("到达预设值", ["NO C0"], "OUT Q0.0 指示灯");
      break;
    case 8:
      rung("第一步", [start, stop], motor, true);
      rung("延时", [running], "TON T37 PT=50");
      rung("第二步", [running, "NO T37"], "OUT Q0.1 电机二");
      break;
    case 9:
      rung("主接触器", [start, stop], motor, true);
      rung("切换延时", [running], "TON T37 PT=50");
      rung("星形", [running, "NC T37", "NC Q0.2"], "OUT Q0.1 星形");
      rung("三角形", [running, "NO T37", "NC Q0.1"], "OUT Q0.2 三角形");
      break;
    case 10:
      rung("累计运行时间", [running], "TONR T1 PT=100");
      break;
    case 11:
      counterRung("库存递减", "CTD C1 PV=20", ["NO I0.0 出库", "NO I0.1 装载"]);
      break;
    case 12:
      counterRung("进出计数", "CTUD C2 PV=15", [
        "NO I0.0 进入",
        "NO I0.1 离开",
        "NO I0.2 复位",
      ]);
      break;
    case 13:
      for (const [code, from, to] of [
        ["MOV_B", "VB0", "VB10"],
        ["MOV_W", "VW2", "VW12"],
        ["MOV_D", "VD4", "VD14"],
        ["MOV_R", "VD8", "VD18"],
      ]) {
        rung(code, [start], code + " IN=" + from + " OUT=" + to);
      }
      break;
    case 14: {
      const n = rung("达到目标值", ["NO M0.0 启用"], ">= IN1=VW0 IN2=100");
      n.rows[0][2] = part("OUT", "Q0.0", "达标");
      break;
    }
    case 15:
      for (const [index, code] of ["ADD", "SUB", "MUL", "DIV"].entries())
        rung(code, [start], code + " IN1=VW0 IN2=2 OUT=VW" + (10 + index * 2));
      break;
    default:
      nets.push(network());
  }
  return { format: 2, name: examples[i] || "未命名工程", nets };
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
