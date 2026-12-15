import { useEffect, useMemo, useState } from "react";
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { compile, initial, scan, tick, type Program } from "./simulator";
import { Diagram } from "./Diagram";
import { canonical, type Entry } from "./symbols";
import type { Project } from "./model";
import type { Settings } from "./editing";
import { operandError } from "./instructions";

type Props = { project: Project; options: Settings };
export function Simulation(props: Props) {
  const result = useMemo(() => {
    try {
      return compile(props.project);
    } catch (e) {
      return String(e).replace(/^Error: /, "");
    }
  }, [props.project]);
  if (typeof result === "string")
    return (
      <div className="simError" role="alert">
        <b>暂时无法运行</b>
        <p>{result}</p>关闭模拟，修改图纸后再试。
      </div>
    );
  return <Running {...props} program={result} />;
}
function editable(e: Entry) {
  return !e.refs.some((r) => r.write) && !e.addr.startsWith("SM");
}
function Running({ project, options, program }: Props & { program: Program }) {
  function advance(state: ReturnType<typeof initial>, dt: number) {
    try {
      return { state: scan(program, state, dt), error: "" };
    } catch (e) {
      return { state, error: String(e).replace(/^Error: /, "") };
    }
  }
  const [frame, setFrame] = useState(() => advance(initial(), 0));
  const [paused, pause] = useState(false);
  const { state, error } = frame;
  const running = !paused && !error;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      if (!document.hidden)
        setFrame((f) => (f.error ? f : advance(f.state, tick)));
    }, tick);
    return () => clearInterval(id);
  }, [running, program]);
  const { entries, diagrams } = useMemo(() => {
    const cols = project.nets.reduce(
      (size, n) =>
        n.rows.reduce(
          (width, row) =>
            row.reduce((max, p, c) => (p ? Math.max(c + 1, max) : max), width),
          size,
        ),
      3,
    );
    return {
      entries: [...program.index.values()].filter((e) => e.refs.length),
      diagrams: project.nets.map((n) => ({
        ...n,
        rows: n.rows.map((row) => row.slice(0, cols)),
      })),
    };
  }, [project, program]);
  const [resetKey, resetInputs] = useState(0);
  const inputs = entries.filter(editable);
  function change(addr: string, v: boolean | number) {
    setFrame((f) => {
      const next = {
        ...f.state,
        bits: new Map(f.state.bits),
        numbers: new Map(f.state.numbers),
      };
      if (typeof v === "boolean") next.bits.set(addr, v);
      else next.numbers.set(addr, v);
      return running ? advance(next, 0) : { state: next, error: f.error };
    });
  }
  function toggle(addr: string) {
    if (
      program.index.get(addr)?.type === "BOOL" &&
      editable(program.index.get(addr)!)
    )
      change(addr, !state.bits.get(addr));
  }
  return (
    <div className="sim">
      <div className="simControls">
        <b>{error ? "运行中断" : paused ? "已暂停" : "● 运行中"}</b>
        <button
          className="primary"
          disabled={!!error}
          onClick={() => pause(!paused)}
        >
          {paused ? (
            <>
              <Play />
              继续
            </>
          ) : (
            <>
              <Pause />
              暂停
            </>
          )}
        </button>
        <button
          disabled={running || !!error}
          onClick={() => setFrame(advance(state, tick))}
        >
          <StepForward />
          单步
        </button>
        <button
          onClick={() => {
            pause(true);
            resetInputs((k) => k + 1);
            setFrame({ state: initial(), error: "" });
          }}
        >
          <RotateCcw />
          复位
        </button>
        <small>教学模拟 · 每步 50 ms · 定时器每格 100 ms</small>
      </div>
      {error && (
        <div role="alert" className="simError">
          {error}，请复位或修改图纸。
        </div>
      )}
      <div className="simLayout">
        <div className="simMonitor">
          <h4>输入 · 点击切换</h4>
          {!inputs.length && <small>无手动输入</small>}
          {inputs.map((e) =>
            e.type === "BOOL" ? (
              <button
                key={e.addr}
                aria-pressed={!!state.bits.get(e.addr)}
                onClick={() => toggle(e.addr)}
              >
                <span>
                  <b>{e.addr}</b> {e.name}
                </span>
                <strong>{state.bits.get(e.addr) ? "ON" : "OFF"}</strong>
              </button>
            ) : (
              <label key={e.addr}>
                {e.addr} {e.name}
                <input
                  key={resetKey}
                  type="number"
                  aria-label={e.addr}
                  step="any"
                  defaultValue="0"
                  onChange={(ev) => {
                    const v = ev.target.value;
                    const invalid =
                      !v ||
                      e.type === "TIMER" ||
                      e.type === "COUNTER" ||
                      operandError(v, e.type, false);
                    ev.target.setCustomValidity(
                      invalid ? "请输入有效的 " + e.type + " 数值" : "",
                    );
                    if (!invalid) change(e.addr, Number(v));
                  }}
                  onBlur={(ev) => {
                    ev.target.value = String(state.numbers.get(e.addr) ?? 0);
                    ev.target.setCustomValidity("");
                  }}
                />
              </label>
            ),
          )}
          <h4>输出与监控</h4>
          {entries
            .filter((e) => !editable(e))
            .map((e) => {
              const on = !!state.bits.get(e.addr),
                instance = e.refs.find((r) => r.write && !r.pin)?.cell;
              const preset = instance?.params?.PT ?? instance?.params?.PV;
              return (
                <div key={e.addr} className={on ? "powered" : ""}>
                  <span>
                    <b>{e.addr}</b> {e.name}
                  </span>
                  <strong>
                    {preset !== undefined && (
                      <>
                        {state.numbers.get(e.addr) ?? 0} /{" "}
                        {state.numbers.get(canonical(preset)) ?? preset} ·{" "}
                      </>
                    )}
                    {preset !== undefined || e.type === "BOOL"
                      ? on
                        ? "ON"
                        : "OFF"
                      : (state.numbers.get(e.addr) ?? 0)}
                  </strong>
                </div>
              );
            })}
        </div>
        <div className="simSheet">
          {diagrams.map((n, i) => {
            const width = 80 + n.rows[0].length * 116;
            return (
              <section
                key={i}
                style={{
                  width: "100%",
                  maxWidth: width * 1.25,
                  minWidth: width * 0.82,
                }}
              >
                <header>
                  <b>Network {i + 1}</b>　{n.title}
                </header>
                <Diagram
                  n={n}
                  i={i}
                  width={width}
                  editing={false}
                  options={{ ...options, address: true }}
                  live={state}
                  toggle={toggle}
                />
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
