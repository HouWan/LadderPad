export const groups: Record<string, string[]> = {
  位逻辑: ["NO", "NC", "OUT", "S", "R", "P", "N", "NOT", "NOP"],
  定时器: ["TON", "TOF", "TONR"],
  计数器: ["CTU", "CTD", "CTUD"],
  比较指令: ["==", "<>", ">", "<", ">=", "<="],
  传送指令: ["MOV_B", "MOV_W", "MOV_D", "MOV_R"],
  数学运算: ["ADD", "SUB", "MUL", "DIV"],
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
  reset?: string;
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
export type Project = { name: string; nets: Network[] };
// Each link is a column boundary joining this row to the next one.
export interface Simulator {
  scan(
    project: Project,
    inputs: ReadonlyMap<string, boolean>,
    elapsedMs: number,
  ): ReadonlyMap<string, boolean | number>;
}
export function part(type: string, addr = "", label = ""): Part {
  return { type, addr, label, note: "" };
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
];
export function example(i: number, align = false): Project {
  const nets: Network[] = [];
  function rung(title: string, inputs: string[], out: string, hold = false) {
    const n = network(title);
    const parse = (s: string) => {
      const [type, a, l] = s.split(" ");
      return part(type, a, l);
    };
    inputs.forEach((input, c) => (n.rows[0][c] = parse(input)));
    const target = align ? n.rows[0].length - 1 : inputs.length;
    for (let j = inputs.length; j < target; j++) n.rows[0][j] = part("wire");
    n.rows[0][target] = parse(out);
    if (hold) {
      addBranch(n, 0, 0, 1);
      n.rows[1][0] = part("NO", parse(out).addr, "自锁触点");
    }
    nets.push(n);
    return n;
  }
  const start = "NO I0.0 启动按钮",
    stop = "NC I0.1 停止按钮",
    motor = "OUT Q0.0 电机",
    running = "NO Q0.0 电机运行";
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
      const count = rung("计数", ["NO I0.0 脉冲"], "CTU C0 PV=10");
      count.rows[0].find((cell) => cell?.type === "CTU")!.reset = "I0.1";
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
    default:
      nets.push(network());
  }
  return { name: examples[i] || "未命名工程", nets };
}
export function validate(p: Project) {
  const str = (v: unknown) => typeof v === "string" && v.length <= 500;
  if (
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
                  (c.reset === undefined || str(c.reset))),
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
  return p;
}
