import { useState } from "react";
import { bitError, operandError, type DataType } from "./instructions";
import { increment } from "./editing";
import { typesFor } from "./symbols";

type Kind = DataType | "T" | "C";
type Props = {
  target: () => HTMLInputElement | null;
  kind: Kind;
  write: boolean;
  recent: string[];
  symbols: Map<string, string>;
  apply: (value: string, fromList: boolean) => void;
};
export function AddressPad({
  target,
  kind,
  write,
  recent,
  symbols,
  apply,
}: Props) {
  const [list, setList] = useState(false);
  const instance = kind === "T" || kind === "C";
  const prefix = instance
    ? [kind]
    : kind === "BOOL"
      ? write
        ? ["Q", "M", "V", "S", "L"]
        : ["I", "Q", "M", "SM", "V", "T", "C", "S", "L"]
      : [
          "V",
          "M",
          ...(write ? [] : ["I"]),
          "Q",
          "L",
          ...(write ? [] : ["SM"]),
          "S",
        ].map(
          (area) =>
            area +
            (kind === "BYTE"
              ? "B"
              : kind === "WORD" || kind === "INT"
                ? "W"
                : "D"),
        );
  const areas = [
    ...prefix,
    ...(!write && (kind === "INT" || kind === "WORD") ? ["T", "C"] : []),
  ];
  const suffix = [
    ...(kind === "BOOL" || kind === "REAL" ? ["."] : []),
    ...(!write && ["INT", "DINT", "REAL"].includes(kind) ? ["-"] : []),
    ...(kind === "REAL" && !write ? ["E"] : []),
  ];
  function accepts(a: string) {
    if (!typesFor(a).length || (write && a.startsWith("SM"))) return false;
    if (kind === "T" || kind === "C") return a.startsWith(kind);
    return !(kind === "BOOL"
      ? bitError(a, write)
      : operandError(a, kind, write));
  }
  function enter(key: string, fromList = false) {
    const input = target();
    if (!input) return;
    const { value } = input;
    let start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? start;
    if (key === "⌫" && start === end) start = Math.max(0, start - 1);
    const insert = key === "⌫" ? "" : key;
    const replace = fromList || key === "清空" || key === "递增";
    const next = (
      fromList
        ? key
        : key === "清空"
          ? ""
          : key === "递增"
            ? increment(value)
            : value.slice(0, start) + insert + value.slice(end)
    ).slice(0, input.maxLength);
    const caret = replace
      ? next.length
      : Math.min(start + insert.length, next.length);
    apply(next, fromList);
    setList(false);
    requestAnimationFrame(() => {
      input.setSelectionRange(caret, caret);
    });
  }
  return (
    <div
      className="addressPad"
      onPointerDown={(e) => {
        if ((e.target as Element).closest("button")) e.preventDefault();
      }}
    >
      <div className="recent">
        <button
          type="button"
          aria-expanded={list}
          onClick={() => setList(!list)}
        >
          符号表
        </button>
        <button type="button" onClick={() => enter("递增")}>
          递增
        </button>
        {recent
          .filter(accepts)
          .slice(0, 4)
          .map((a) => (
            <button
              key={a}
              type="button"
              title="最近使用"
              onClick={() => enter(a, true)}
            >
              {a}
            </button>
          ))}
      </div>
      {list ? (
        <div className="padSymbols">
          {[...symbols]
            .filter(([a]) => accepts(a))
            .map(([a, name]) => (
              <button key={a} type="button" onClick={() => enter(a, true)}>
                <b>{a}</b>
                {name}
              </button>
            ))}
          {![...symbols.keys()].some(accepts) && (
            <small>没有匹配此类型的地址</small>
          )}
        </div>
      ) : (
        <div className="keys">
          {[
            areas,
            ["1", "2", "3", "4", "5", "⌫"],
            ["6", "7", "8", "9", "0", "清空"],
          ].map((group, i) => (
            <div className={i === 0 ? "padPrefixes" : "padNumbers"} key={i}>
              {(i === 0 ? [...group, ...suffix] : group).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={/^\d$/.test(k) ? "" : "padSpecial"}
                  onClick={() => enter(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
