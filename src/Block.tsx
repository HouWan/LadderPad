import { AddressPad } from "./AddressPad";
import { useState } from "react";
import { Cable, ArrowRight, ArrowLeft } from "lucide-react";
import {
  bitError,
  instruction,
  hint,
  pinType,
  operandError,
  type Pin,
  type DataType,
} from "./instructions";
import { blockAt, depth, type Part, type Network } from "./model";
import type { Pos } from "./Diagram";

export const pitch = 104;
function pinRow(p: Part, pin: Pin) {
  return p.lanes![pin.row];
}
export function BlockShape({
  p,
  w,
  pos,
  editing,
  address,
  label,
  note,
}: {
  p: Part;
  w: number;
  pos: Pos;
  editing: boolean;
  address: boolean;
  label: boolean;
  note: boolean;
}) {
  const def = instruction(p.type)!;
  const half = w / 2 - 9;
  const bottom = (depth(p) - 1) * pitch + 34;
  const hit = editing
    ? { "data-pos": [pos.i, pos.r, pos.c].join(",") }
    : undefined;
  const title = p.type + (p.dataType ? " · " + p.dataType : "");
  return (
    <g className="blockShape" textAnchor="middle" fontSize="13" fill="#233959">
      <g pointerEvents="none">
        <rect
          x={-half}
          y="-32"
          width={half * 2}
          height={bottom + 32}
          rx="5"
          fill="white"
          stroke="#2d4767"
          strokeWidth="2"
        />
        <path
          d={`M${-half + 1} -10v-17q0 -4 4 -4H${half - 5}q4 0 4 4v17Z`}
          fill="#eaf2ff"
        />
        <path d={`M${-half} -10H${half}`} stroke="#647b97" />
        <text y="-16" fontSize={title.length > 8 ? 11 : 13} fontWeight="700">
          {title}
        </text>
        {address && def.prefix && (
          <text y="-38" fill="#2160d9" fontWeight="600">
            {p.addr || "???"}
          </text>
        )}
        {note && p.note && (
          <text
            y={bottom + 14}
            fontSize="12"
            {...(p.note.length * 12 > w
              ? { textLength: w - 5, lengthAdjust: "spacingAndGlyphs" }
              : {})}
          >
            {p.note}
          </text>
        )}
      </g>
      {editing && (
        <rect
          {...hit}
          x={-half}
          y="-51"
          width={half * 2}
          height={bottom + 51}
          fill="transparent"
          cursor="move"
        />
      )}
      {def.pins.map((pin) => {
        const input = pin.side === "in",
          dir = input ? -1 : 1;
        const y = pinRow(p, pin) * pitch;
        const value = p.params![pin.key] || "?";
        const logic = pin.type === "BOOL";
        const paired = def.pins.some(
          (other) => other !== pin && other.row === pin.row,
        );
        const size = paired ? half - 6 : half * 2 - 12;
        const x = paired ? (dir * half) / 2 : 0;
        return (
          <g key={pin.key} transform={`translate(0 ${y})`} pointerEvents="none">
            <path
              d={`M${dir * half} 0H${dir * (logic ? w / 2 : half + 4)}`}
              stroke={logic ? "#273e59" : "#7491b2"}
              strokeWidth="2.3"
            />
            <circle
              cx={dir * half}
              r="3"
              fill={input ? "#2464dc" : "#008479"}
            />
            <text
              x={dir * (half - 7)}
              y="6"
              textAnchor={input ? "start" : "end"}
              fontSize={w < 100 ? 11 : 13}
              fontWeight="600"
            >
              {pin.key}
            </text>
            {!logic && label && (
              <>
                <rect
                  x={x - size / 2}
                  width={size}
                  y="10"
                  height="20"
                  rx="4"
                  fill={input ? "#edf4ff" : "#e2f5f1"}
                />
                <text
                  x={x}
                  y="24"
                  fontSize="12"
                  fontFamily="monospace"
                  fill={input ? "#1b56c1" : "#00685f"}
                  {...(value.length * 7 > size - 3
                    ? { textLength: size - 3, lengthAdjust: "spacingAndGlyphs" }
                    : {})}
                >
                  {value}
                </text>
              </>
            )}
            {editing && (
              <rect
                {...hit}
                data-pin={pin.key}
                pointerEvents="all"
                className="pinHit"
                x={input ? -w / 2 : 0}
                y="-9"
                width={paired ? w / 2 : w}
                height={logic ? 33 : 42}
                fill="transparent"
              >
                <title>
                  {pin.title} · {pinType(def, pin, p.dataType)}
                </title>
              </rect>
            )}
          </g>
        );
      })}
    </g>
  );
}

export type Bindings = Record<string, string>;
function adjacent(net: Network, pos: Pos, p: Part, pin: Pin) {
  const r = pos.r + pinRow(p, pin);
  const c = pos.c + (pin.side === "in" ? -1 : 1);
  if (c < 0 || c >= net.rows[0].length || blockAt(net, r, c)) return null;
  const cell = net.rows[r][c];
  if (!cell || cell.type === "wire") return "";
  return (pin.side === "in" ? ["NO", "NC"] : ["OUT", "S", "R"]).includes(
    cell.type,
  )
    ? cell.addr
    : null;
}
export function BlockForm({
  item,
  net,
  pos,
  focus,
  recent,
  symbols,
  onSave,
  onClose,
}: {
  item: Part;
  net: Network;
  pos: Pos;
  focus: string;
  recent: string[];
  symbols: Map<string, string>;
  onSave: (p: Part, bindings: Bindings, pin?: Pin) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(item);
  const def = instruction(draft.type)!;
  const [bindings, setBindings] = useState<Bindings>({});
  const errors: Record<string, string> = {};
  if (
    def.prefix &&
    draft.addr &&
    (!new RegExp("^" + def.prefix + "[0-9]{1,3}$").test(draft.addr) ||
      Number(draft.addr.slice(1)) > 255)
  )
    errors.addr = "请填写 " + def.prefix + "0 至 " + def.prefix + "255";
  for (const pin of def.pins) {
    if (pin.type === "BOOL") {
      const v = bindings[pin.key];
      if (v !== undefined) {
        const msg = bitError(v, pin.side === "out");
        if (msg) errors[pin.key] = msg;
      }
      continue;
    }
    const v = draft.params![pin.key] || "";
    const error = operandError(
      v,
      pinType(def, pin, draft.dataType),
      pin.side === "out",
    );
    const issue = error || def.check?.(pin.key, v);
    if (issue) errors[pin.key] = issue;
  }
  const invalid = Object.keys(errors).length > 0;
  const first = def.pins.find((pin) => pin.type !== "BOOL")?.key;
  const active = focus || (def.prefix ? "addr" : first);
  const [field, setField] = useState<HTMLInputElement | null>(null);
  const pin = def.pins.find((p) => p.key === field?.name);
  const kind = pin ? pinType(def, pin, draft.dataType) : def.prefix;
  const padProps = {
    inputMode: "none" as const,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) =>
      setField(e.currentTarget),
  };

  return (
    <form
      className="blockForm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) onSave(draft, bindings);
      }}
    >
      <div className="blockIntro">
        <b>{draft.type}</b>
        <strong>{def.title}</strong>
      </div>
      <p>{def.help}</p>
      {def.prefix && (
        <label>
          元件编号
          <input
            aria-label="元件编号"
            {...padProps}
            data-active={active === "addr" || undefined}
            name="addr"
            placeholder={def.prefix === "T" ? "T37" : "C0"}
            maxLength={12}
            value={draft.addr}
            onChange={(e) =>
              setDraft({ ...draft, addr: e.target.value.trim().toUpperCase() })
            }
          />
          {errors.addr && <small role="alert">{errors.addr}</small>}
        </label>
      )}
      {def.types && (
        <label>
          数据类型
          <select
            value={draft.dataType}
            onChange={(e) =>
              setDraft({ ...draft, dataType: e.target.value as DataType })
            }
          >
            {def.types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      )}
      {(["in", "out"] as const).map((side) => {
        const pins = def.pins.filter((pin) => pin.side === side);
        const input = side === "in";
        if (!pins.length) return null;
        return (
          <div key={side} className={"pinGroup " + side}>
            <h4>
              {input ? <ArrowRight /> : <ArrowLeft />}
              {input ? "输入" : "输出"}
            </h4>
            {pins.map((pin) => {
              const type = pinType(def, pin, draft.dataType);
              const r = pos.r + pinRow(draft, pin);
              const c = pos.c + (input ? -1 : 1);
              const direct = adjacent(net, pos, draft, pin);
              const connected =
                !!net.rows[r]?.[c] ||
                c < 0 ||
                [net.links[r], net.links[r - 1]].some((xs) =>
                  xs?.includes(input ? pos.c : pos.c + 1),
                );
              return (
                <div
                  className={
                    "pinField " +
                    ((field?.name ?? focus) === pin.key ? "focused" : "")
                  }
                  key={pin.key}
                >
                  <div>
                    <b>{pin.key}</b>
                    <span>{pin.title}</span>
                  </div>
                  <code>{type}</code>
                  {type === "BOOL" ? (
                    <div className="pinBinding">
                      {direct !== null && (
                        <input
                          {...padProps}
                          data-active={active === pin.key || undefined}
                          name={pin.key}
                          aria-label={pin.key}
                          maxLength={24}
                          placeholder={input ? "I0.0" : "Q0.0"}
                          value={bindings[pin.key] ?? direct}
                          onChange={(e) =>
                            setBindings({
                              ...bindings,
                              [pin.key]: e.target.value.toUpperCase().trim(),
                            })
                          }
                        />
                      )}
                      <button
                        type="button"
                        disabled={invalid}
                        onClick={() => onSave(draft, bindings, pin)}
                      >
                        <Cable />
                        {connected ? "接线" : "去接线"}
                      </button>
                    </div>
                  ) : (
                    <input
                      aria-label={pin.key}
                      {...padProps}
                      data-active={active === pin.key || undefined}
                      name={pin.key}
                      placeholder={hint(type, !input)}
                      maxLength={40}
                      value={draft.params![pin.key] || ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          params: {
                            ...draft.params,
                            [pin.key]: e.target.value.toUpperCase().trim(),
                          },
                        })
                      }
                    />
                  )}
                  {errors[pin.key] && (
                    <small role="alert">{errors[pin.key]}</small>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {field && kind && (
        <div className="blockPad">
          <b>
            {pin?.key ?? "元件编号"} ·{" "}
            {field.name === "addr"
              ? draft.addr
              : kind === "BOOL"
                ? (bindings[field.name] ?? field.value)
                : draft.params![field.name]}
          </b>
          <AddressPad
            key={field.name}
            target={() => field}
            kind={kind}
            write={pin?.side === "out"}
            recent={recent}
            symbols={symbols}
            apply={(value) => {
              if (!pin) setDraft({ ...draft, addr: value });
              else if (kind === "BOOL")
                setBindings({ ...bindings, [pin.key]: value });
              else
                setDraft({
                  ...draft,
                  params: { ...draft.params, [pin.key]: value },
                });
            }}
          />
        </div>
      )}
      <small className="bindHint">
        BOOL 地址对应引脚旁的触点或线圈。点接线按钮可保存并定位到画布。
      </small>
      <label>
        注释
        <input
          value={draft.note}
          maxLength={100}
          placeholder="可选"
          onChange={(e) => setDraft({ ...draft, note: e.target.value })}
        />
      </label>
      <div className="blockFooter">
        <button type="button" onClick={onClose}>
          取消
        </button>
        <button className="primary" disabled={invalid}>
          保存
        </button>
      </div>
    </form>
  );
}
