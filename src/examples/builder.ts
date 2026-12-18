import {
  part,
  network,
  addBranch,
  ensureSpace,
  type Project,
  type Part,
} from "../model";
import { indexProject } from "../symbols";
import { instruction } from "../instructions";

export type Lesson = {
  id: string;
  name: string;
  level: number;
  tags: string;
  goal: string;
  steps: string;
  inputs: string;
  build: (b: Builder) => void;
};
export function lesson(
  id: string,
  name: string,
  level: number,
  tags: string,
  goal: string,
  steps: string,
  inputs: string,
  build: Lesson["build"],
): Lesson {
  return { id, name, level, tags, goal, steps, inputs, build };
}

export function bit(prefix: string, i: number) {
  return prefix + Math.floor(i / 8) + "." + (i % 8);
}

// Generate ordinary editable cells. Spaces join series contacts, | joins parallel paths.
// ! marks NC, P is an edge and e.g. >=:VW0:50 is a comparison.
export class Builder {
  project: Project;
  labels: Record<string, string> = {
    "SM0.0": "常通",
    "SM0.1": "首次扫描",
    "SM0.5": "秒时钟",
  };
  constructor(
    public lesson: Lesson,
    private align: boolean,
  ) {
    this.project = { format: 2, name: lesson.name, nets: [] };
    lesson.inputs
      .split(" ")
      .filter(Boolean)
      .forEach((s, i) => (this.labels[bit("I", i)] = s));
  }
  private contact(token: string) {
    if (token === "P") return part("P");
    if (token.includes(":")) {
      const [op, IN1, IN2] = token.split(":");
      return { ...part(op), params: { IN1, IN2 } };
    }
    return part(token.startsWith("!") ? "NC" : "NO", token.replace(/^!/, ""));
  }
  private rung(title: string, test: string, end: Part, extra: string[] = []) {
    const paths = test.split("|").map((path) => path.trim().split(/ +/));
    const lanes = extra.map((line) => line.split(" "));
    // Put shared permissives after the branch so stop and overload appear once.
    const common: string[] = [];
    while (
      paths.length > 1 &&
      paths.every((path) => path.length > 1 && path.at(-1) === paths[0].at(-1))
    ) {
      common.unshift(paths[0].at(-1)!);
      for (const path of paths) path.pop();
    }
    const size = Math.max(...[...paths, ...lanes].map((path) => path.length));
    const output = size + common.length;
    const n = network(title, Math.max(8, output + 1));
    const col =
      this.align &&
      !instruction(end.type)?.pins.some((pin) => pin.side === "out")
        ? n.rows[0].length - 1
        : output;
    paths.forEach((path, r) => {
      if (r) addBranch(n, r - 1, 0, size);
      path.forEach((t, c) => (n.rows[r][c] = this.contact(t)));
      for (let c = path.length; c < (r ? size : col); c++)
        n.rows[r][c] = part("wire");
    });
    common.forEach((t, i) => (n.rows[0][size + i] = this.contact(t)));
    n.rows[0][col] = end;
    ensureSpace(n);
    lanes.forEach((path, r) => {
      for (let c = 0; c < col; c++)
        n.rows[r + 1][c] = path[c] ? this.contact(path[c]) : part("wire");
    });
    this.project.nets.push(n);
  }
  out(addr: string, title: string, test: string, kind = "OUT") {
    this.labels[addr] ??= title;
    this.rung(title, test, part(kind, addr));
  }
  timer(addr: string, title: string, test: string, pt: number, kind = "TON") {
    this.labels[addr] = title;
    this.rung(title, test, { ...part(kind, addr), params: { PT: String(pt) } });
  }
  count(
    addr: string,
    title: string,
    cu: string,
    pv: number,
    reset: string,
    cd?: string,
  ) {
    this.labels[addr] = title;
    this.rung(
      title,
      cu,
      { ...part(cd ? "CTUD" : "CTU", addr), params: { PV: String(pv) } },
      cd ? [cd, reset] : [reset],
    );
  }
  math(
    dest: string,
    title: string,
    test: string,
    op: string,
    IN1: string,
    IN2: string,
  ) {
    this.labels[dest] = title;
    this.rung(title, test, { ...part(op), params: { IN1, IN2, OUT: dest } });
  }
  // Snapshot transitions first so one scan cannot skip several steps.
  sequence(start: string, steps: [string, string][], loop = false, stop = "") {
    const step = (i: number) => bit("M", 16 + i),
      done = (i: number) => bit("M", 32 + i);
    steps.forEach(([name, condition], i) =>
      this.out(done(i), name + "完成", step(i) + " " + condition),
    );
    steps.forEach(([name], i) => {
      const enter = i
        ? done(i - 1)
        : start + (loop ? "|" + done(steps.length - 1) : "");
      const guard = stop ? " !" + stop : "";
      this.out(
        step(i),
        name,
        enter
          .split("|")
          .map((s) => s + guard)
          .join("|") +
          "|" +
          step(i) +
          " !" +
          done(i) +
          guard,
      );
    });
  }
  finish() {
    this.lesson.build(this);
    const p = this.project;
    p.symbols = Array.from(indexProject(p).values(), ({ addr, type, refs }) => {
      const name = this.labels[addr];
      if (!name) throw Error(this.lesson.id + " 未命名地址 " + addr);
      for (const ref of refs) if (!ref.pin) ref.cell.label = name;
      return { addr, type, name, note: "" };
    });
    p.nets[0].note = this.lesson.goal + " 操作：" + this.lesson.steps;
    return p;
  }
}
