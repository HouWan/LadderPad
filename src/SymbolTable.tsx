import { useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Plus,
  Search,
  MapPin,
  TriangleAlert,
} from "lucide-react";
import {
  canonical,
  checkEdit,
  typesFor,
  type Reference,
  type Entry,
  type SymbolEntry,
} from "./symbols";
import type { Project } from "./model";
export function SymbolTable({
  project,
  index,
  locate,
  save,
  remove,
}: {
  project: Project;
  index: Map<string, Entry>;
  locate: (ref: Reference, addr: string) => void;
  save: (source: Entry | undefined, item: SymbolEntry) => void;
  remove: (addr: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("全部"),
    [key, setKey] = useState<string>(),
    [draft, setDraft] = useState<SymbolEntry>();
  const source = key ? index.get(key) : undefined;
  function edit(e?: Entry) {
    setKey(e?.addr);
    setDraft({
      addr: e?.addr ?? "",
      name: e?.name ?? "",
      note: e?.note ?? "",
      type: e?.type ?? "BOOL",
    });
  }
  const all = Array.from(index.values()),
    warnings = all.filter((e) => e.issues.length);
  const rows = all
    .filter(
      (e) =>
        (filter === "全部" ||
          (filter === "待检查" ? e.issues.length : !e.refs.length)) &&
        [e.addr, e.name, e.type, e.note].some((s) =>
          s.toUpperCase().includes(query.trim().toUpperCase()),
        ),
    )
    .sort((a, b) => a.addr.localeCompare(b.addr, "en", { numeric: true }));
  if (!draft)
    return (
      <div className="symbolPanel">
        <div className="symBar">
          <div>
            <Search />
            <input
              type="search"
              placeholder="搜索地址、名称、类型或注释"
              aria-label="搜索符号"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button className="primary" onClick={() => edit()}>
            <Plus />
            新增符号
          </button>
        </div>
        <div className="symFilters">
          {[
            ["全部", all.length],
            ["待检查", warnings.length],
            ["未使用", all.filter((e) => !e.refs.length).length],
          ].map(([label, count]) => (
            <button
              key={label}
              aria-pressed={label === filter}
              className={label === filter ? "active" : ""}
              onClick={() => setFilter(String(label))}
            >
              {label} {count}
            </button>
          ))}
        </div>
        <div className="symList">
          <div className="symRow">
            <span>地址</span>
            <span>符号名称</span>
            <span>数据类型</span>
            <span>使用次数</span>
            <span>注释</span>
          </div>
          {rows.map((e) => (
            <button key={e.addr} className="symRow" onClick={() => edit(e)}>
              <b>{e.addr}</b>
              <span>{e.name || "—"}</span>
              <span>{e.type}</span>
              <span>{e.refs.length} 次</span>
              <span className={e.note ? "" : "symEmpty"}>{e.note || "—"}</span>
              <ChevronRight />
              {!!e.issues.length && (
                <small>
                  <TriangleAlert />
                  {e.issues.join(" · ")}
                </small>
              )}
            </button>
          ))}
          {!rows.length && (
            <p>
              {all.length
                ? "没有匹配的地址"
                : "暂无地址。可先新增符号，或在画布填写元件地址。"}
            </p>
          )}
        </div>
        <p>
          点选地址查看引用、修改符号或全局替换。使用次数按元件和数据引脚统计。
        </p>
      </div>
    );
  const item = {
    ...draft,
    name: draft.name.trim(),
    addr: canonical(draft.addr),
    note: draft.note.trim(),
  };
  const types = typesFor(item.addr),
    error = checkEdit(index, source, item);
  const replace = source && source.addr !== item.addr && source.refs.length > 0;
  return (
    <div className="symbolPanel">
      <button onClick={() => setDraft(undefined)}>
        <ArrowLeft />
        返回列表
      </button>
      <div className="symDetail">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!error) save(source, item);
          }}
        >
          <h3>{source ? "编辑 " + source.addr : "新增符号"}</h3>
          <div className="symPair">
            <label>
              地址
              <input
                maxLength={40}
                placeholder="例如 Q0.0"
                value={draft.addr}
                onChange={(e) => {
                  const addr = e.target.value.toUpperCase(),
                    options = typesFor(canonical(addr));
                  setDraft({
                    ...draft,
                    addr,
                    type: options.includes(draft.type)
                      ? draft.type
                      : (options[0] ?? draft.type),
                  });
                }}
              />
            </label>
            <label>
              数据类型
              <select
                value={draft.type}
                disabled={types.length < 2}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    type: e.target.value as SymbolEntry["type"],
                  })
                }
              >
                {(types.length ? types : [draft.type]).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            符号名称
            <input
              maxLength={500}
              value={draft.name}
              placeholder="例如 启动按钮"
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            注释
            <textarea
              maxLength={500}
              placeholder="可选，仅在符号表中显示"
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </label>
          {error && draft.addr && <p role="alert">{error}</p>}
          {replace && !error && (
            <p>
              将 {source.addr} 全局替换为 {item.addr}，共 {source.refs.length}{" "}
              处。可一次撤销。
            </p>
          )}
          {!!source?.refs.length && item.name !== source.name && (
            <p>更名会同步更新该地址所有触点和线圈的名称。</p>
          )}
          <div className="symButtons">
            <button className="primary" disabled={!!error}>
              {replace ? "全局替换并保存" : "保存符号"}
            </button>
            {source?.saved && !source.refs.length && (
              <button type="button" onClick={() => remove(source.addr)}>
                删除未使用符号
              </button>
            )}
          </div>
        </form>
        {source && (
          <section>
            <h3>交叉引用 · {source.refs.length} 处</h3>
            {source.issues.map((s) => (
              <p role="alert" key={s}>
                {s}
              </p>
            ))}
            {!source.refs.length && <p>该地址尚未在图纸中使用。</p>}
            {source.refs.map((ref, j) => (
              <button key={j} onClick={() => locate(ref, source.addr)}>
                <MapPin />
                <span>
                  <b>
                    Network {ref.i + 1}　{project.nets[ref.i].title}
                  </b>
                  <br />
                  {ref.r + 1} 行 {ref.c + 1} 列 · {ref.cell.type}
                  {ref.pin ? " / " + ref.pin : ""}
                </span>
                <small>{ref.write ? "写入" : "读取"}</small>
              </button>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
