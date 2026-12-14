export type DataType =
  "BOOL" | "BYTE" | "WORD" | "DWORD" | "INT" | "DINT" | "REAL";
export type Pin = {
  key: string;
  title: string;
  side: "in" | "out";
  type: DataType;
  row: number;
};
export type Instruction = {
  group: string;
  title: string;
  help: string;
  pins: Pin[];
  prefix?: "T" | "C";
  types?: DataType[];
  check?: (key:string,value:string)=>string;
};
const pin = (
  key: string,
  title: string,
  type: DataType,
  row: number,
  side: Pin["side"] = "in",
): Pin => ({ key, title, type, row, side });
const logic = (key: string, title: string, row = 0) =>
  pin(key, title, "BOOL", row);
const enable = logic("EN", "使能");
const enabled = pin("ENO", "使能输出", "BOOL", 0, "out");
const source = (type: DataType) => pin("IN", "源操作数", type, 1);
const destination = (type: DataType) => pin("OUT", "目标地址", type, 1, "out");
const operands = [
  pin("IN1", "操作数 1", "INT", 1),
  pin("IN2", "操作数 2", "INT", 2),
];
const instructions = new Map<string, Instruction>();
export const blockGroups: Record<string, string[]> = {};
function define(code: string, def: Instruction) {
  if (
    !def.pins.length || def.pins.some(p=>!Number.isInteger(p.row)||p.row<0||p.row>=60) ||
    instructions.has(code) ||
    new Set(def.pins.map((p) => p.key)).size !== def.pins.length ||
    new Set(def.pins.map((p) => p.side + p.row)).size !== def.pins.length
  )
    throw Error("指令重复或引脚定义无效 " + code);
  instructions.set(code, def);
  (blockGroups[def.group] ??= []).push(code);
}
export function instruction(code: string) {
  return instructions.get(code);
}
export function span(def: Instruction) {
  return Math.max(...def.pins.map((p) => p.row)) + 1;
}
export function pinType(def: Instruction, p: Pin, selected?: DataType) {
  return p.type !== "BOOL" && selected && def.types?.includes(selected)
    ? selected
    : p.type;
}
for (const [code, title, help] of [
  ["TON", "通电延时", "IN 接通后开始计时，达到 PT 时定时器位变为 1。"],
  ["TOF", "断电延时", "IN 从接通变为断开后开始延时，达到 PT 时清除定时器位。"],
  ["TONR", "保持型通电延时", "IN 断开时保留累计值，使用复位指令清零。"],
]) {
  define(code, {
    group: "定时器",
    title,
    help: help + " PT 填时间基数的倍数，时间基数由定时器编号决定。",
    prefix: "T",
    pins: [logic("IN", "计时输入"), pin("PT", "预置时间", "INT", 1)],
  });
}
const up = logic("CU", "加计数脉冲");
const down = logic("CD", "减计数脉冲");
function counter(code: string, title: string, help: string, inputs: Pin[]) {
  define(code, {
    group: "计数器",
    title,
    help,
    prefix: "C",
    pins: [...inputs, pin("PV", "预置值", "INT", inputs.length)],
  });
}
counter("CTU", "加计数", "CU 上升沿加一，R 接通时清零。", [
  up,
  logic("R", "复位", 1),
]);
counter("CTD", "减计数", "LD 接通时装入预置值，CD 上升沿减一。", [
  down,
  logic("LD", "装载", 1),
]);
counter("CTUD", "加减计数", "CU 和 CD 分别接加、减计数信号，R 接通时清零。", [
  up,
  { ...down, row: 1 },
  logic("R", "复位", 2),
]);
for (const [code, type] of [
  ["MOV_B", "BYTE"],
  ["MOV_W", "WORD"],
  ["MOV_D", "DWORD"],
  ["MOV_R", "REAL"],
] as const) {
  define(code, {
    group: "传送指令",
    title: "传送 " + type,
    help: "EN 接通时将 IN 的值复制到 OUT。ENO 可连接后续逻辑。",
    pins: [enable, enabled, source(type), destination(type)],
  });
}
for (const [code, title] of [
  ["==", "等于"],
  ["<>", "不等于"],
  [">", "大于"],
  ["<", "小于"],
  [">=", "大于等于"],
  ["<=", "小于等于"],
]) {
  define(code, {
    group: "比较指令",
    title,
    help: "比较 IN1 和 IN2。条件成立时，右侧逻辑通路导通。",
    types: ["INT", "BYTE", "DINT", "REAL"],
    pins: [enable, pin("Q", "比较结果", "BOOL", 0, "out"), ...operands],
  });
}
for (const [code, title, op] of [
  ["ADD", "加法", "+"],
  ["SUB", "减法", "−"],
  ["MUL", "乘法", "×"],
  ["DIV", "除法", "÷"],
]) {
  define(code, {
    group: "数学运算",
    title,
    help:
      "EN 接通时，OUT = IN1 " +
      op +
      " IN2。" +
      (code === "DIV" ? "除数不能为零。" : ""),
    types: ["INT", "DINT", "REAL"],
    pins: [enable, enabled, ...operands, destination("INT")],
    check:code==="DIV"?(key,value)=>key==="IN2"&&value&&Number(value)===0?"除数不能为零":"":undefined,
  });
}

const formats: Record<DataType, [string, number, number]> = {
  BOOL: ["I0.0", 0, 1],
  BYTE: ["VB0", 0, 255],
  WORD: ["VW0", 0, 65535],
  DWORD: ["VD0", 0, 4294967295],
  INT: ["VW0", -32768, 32767],
  DINT: ["VD0", -2147483648, 2147483647],
  REAL: ["VD0", -3.4028235e38, 3.4028235e38],
};
export function hint(type: DataType, write: boolean) {
  const [addr] = formats[type];
  return write ? "例如 " + addr : "常数或 " + addr;
}
export function bitError(value: string, write: boolean) {
  if (!value) return "";
  const v = value.toUpperCase();
  if (!write && /^[TC]\d{1,3}$/.test(v) && Number(v.slice(1)) <= 255) return "";
  if (!/^(SM|[IQMVLS])\d+\.[0-7]$/.test(v))
    return "请填写位地址，例如 " + (write ? "Q0.0" : "I0.0");
  return write && v.startsWith("I") ? "输出端需要可写位地址" : "";
}
export function operandError(value: string, type: DataType, write: boolean) {
  const v = value.trim().toUpperCase();
  if (!v) return "";
  const [, min, max] = formats[type];
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?$/.test(v)) {
    if (write) return "输出需要可写地址";
    if (type !== "REAL" && !/^[+-]?\d+$/.test(v)) return "需要整数";
    return Number(v) < min || Number(v) > max ? "超出 " + type + " 范围" : "";
  }
  const size = {
    BYTE: "B",
    WORD: "W",
    INT: "W",
    DWORD: "D",
    DINT: "D",
    REAL: "D",
    BOOL: "",
  }[type];
  const address = /^(SM|[IQMVLS])([BWD])(\d+)$/.exec(v);
  if (address) {
    if (write && address[1] === "I") return "请选择可写目标地址";
    return address[2] === size
      ? ""
      : "需要 " + type + " 地址，例如 " + formats[type][0];
  }
  if (!write && size === "W" && /^[TC]\d+$/.test(v)) return "";
  return "请填写" + hint(type, write);
}
