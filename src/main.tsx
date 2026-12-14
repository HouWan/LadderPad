/// <reference types="vite/client" />
import {
  useState,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  MousePointer2,
  Hand,
  Undo2,
  Redo2,
  Trash2,
  Plus,
  Minus,
  ChevronDown,
  ChevronRight,
  Search,
  FolderOpen,
  Check,
  Download,
  Share2,
  BookOpen,
  PanelLeft,
  SquareDashed,
  Copy,
  Clipboard,
  Pencil,
  Ellipsis,
  Maximize,
  Minimize,
  Scan,
  HelpCircle,
  X,
  Grid2x2,
  FilePlus2,
  Upload,
  TableProperties,
  Layers,
  HardDrive,
  ArrowUp,
  ArrowDown,
  Scissors,
  Settings2,
  FileImage,
  FileJson,
  Printer,
  Save,
} from "lucide-react";
import {
  groups,
  names,
  part,
  example,
  examples,
  network,
  validate,
  addBranch,
  type Part,
  type Network,
  type Project,
} from "./model";
import { Diagram, Glyph, bounds, type Pos, type Range } from "./Diagram";
import { Sheet, shareLink, exportFile } from "./files";
import LZ from "lz-string";
import "./style.css";

type Library = Record<string, Project>;
const key = "ladderpad-v1";
const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function initial() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved) {
      validate(saved.lib[saved.id]);
      return saved;
    }
  } catch {}
  return { id: "demo", lib: { demo: example(0) } };
}
const boot: { id: string; lib: Library } = initial();
const origin = { i: 0, r: 0, c: 0 };
function locate(x: number, y: number, node = false) {
  const el = document.elementFromPoint(x, y);
  const str =
    el?.getAttribute(node ? "data-node" : "data-pos") ||
    el?.getAttribute("data-node");
  if (!str) return;
  let [i, r, c] = str.split(",").map(Number);
  if (!node && el?.hasAttribute("data-node")) c = Math.max(0, c - 1);
  return { i, r, c };
}
function IconButton({
  name,
  children,
  active,
  disabled,
  onClick,
}: {
  name: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      title={name}
      aria-label={name}
      className={active ? "active" : ""}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function App() {
  const [id, setId] = useState(boot.id),
    [lib, setLib] = useState(boot.lib);
  const p = lib[id];
  const [past, setPast] = useState<Project[]>([]),
    [future, setFuture] = useState<Project[]>([]);
  const [sel, select] = useState<Range>(),
    [tool, setTool] = useState("select"),
    [grid, setGrid] = useState(true);
  const [fold, setFold] = useState<number[]>([]),
    [zoom, setZoom] = useState(100),
    [width, setWidth] = useState(900);
  const [sidebar, setSidebar] = useState(innerWidth > 900),
    [full, setFull] = useState(false);
  const [search, searchFor] = useState(""),
    [modal, open] = useState(""),
    [ni, setNi] = useState(0);
  const [draft, setDraft] = useState<Part>(part("NO")),
    [message, notify] = useState(""),
    [saved, setSaved] = useState(true);
  const [clip, setClip] = useState<Network>(),
    [pending, setPending] = useState<Project>();
  useEffect(() => {
    const tablet = matchMedia("(max-width:900px)");
    const adapt = () => setSidebar(!tablet.matches);
    tablet.addEventListener("change", adapt);
    return () => tablet.removeEventListener("change", adapt);
  }, []);
  const view = useRef<HTMLDivElement>(null),
    file = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const addr = useRef<HTMLInputElement>(null);
  const n = p.nets[ni],
    current = sel && p.nets[sel.i]?.rows[sel.r]?.[sel.c];
  const symbols = new Map<string, string>();
  for (const net of p.nets)
    for (const row of net.rows)
      for (const cell of row)
        if (cell?.addr)
          symbols.set(cell.addr, cell.label || symbols.get(cell.addr) || "");
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ id, lib }));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [id, lib]);
  useEffect(() => {
    const ob = new ResizeObserver(() => setWidth(view.current!.clientWidth));
    ob.observe(view.current!);
    return () => ob.disconnect();
  }, []);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(""), 2300);
      return () => clearTimeout(t);
    }
  }, [message]);
  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      if (modal === "元件属性") addr.current?.focus();
    } else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    function receive() {
      if (!location.hash.startsWith("#p=")) return;
      try {
        setPending(
          validate(
            JSON.parse(
              LZ.decompressFromEncodedURIComponent(location.hash.slice(3)),
            ),
          ),
        );
        open("打开分享工程");
      } catch {
        notify("无法读取分享链接");
      }
      history.replaceState(null, "", location.pathname + location.search);
    }
    receive();
    window.addEventListener("hashchange", receive);
    return () => window.removeEventListener("hashchange", receive);
  }, []);
  function switchTo(next: string, project?: Project) {
    if (project) setLib({ ...lib, [next]: project });
    setId(next);
    setPast([]);
    setFuture([]);
    select(undefined);
    setNi(0);
    setFold([]);
    setTool("select");
    open("");
    view.current?.scrollTo(0, 0);
  }
  function change(fn: (q: Project) => void, focus?: Range) {
    const q = structuredClone(p);
    fn(q);
    try {
      validate(q);
    } catch (e) {
      notify(String(e));
      return;
    }
    setPast([...past.slice(-79), p]);
    setFuture([]);
    setLib({ ...lib, [id]: q });
    select(focus);
    open("");
  }
  function undo(back = true) {
    const stack = back ? past : future;
    if (!stack.length) return;
    setLib({ ...lib, [id]: stack.at(-1)! });
    select(undefined);
    setFold([]);
    setNi(0);
    setPast(back ? past.slice(0, -1) : [...past, p]);
    setFuture(back ? [...future, p] : future.slice(0, -1));
  }
  function each(s: Range, fn: (r: number, c: number) => void) {
    for (let r = s.r; r <= s.endR; r++)
      for (let c = s.c; c <= s.endC; c++) fn(r, c);
  }
  function place(t: string, s = sel) {
    if (innerWidth <= 900) setSidebar(false);
    if (!s) {
      setTool(tool === t ? "select" : t);
      return;
    }
    const { i, r, c, endC } = s;
    const net = p.nets[i];
    if (
      t === "branch" &&
      net.rows[r + 1]
        ?.slice(c, endC + 1)
        .some((cell) => cell && cell.type !== "wire")
    ) {
      change(
        (q) => {
          const a = q.nets[i];
          a.rows.splice(r + 1, 0, Array(a.rows[0].length).fill(null));
          a.links.splice(r + 1, 0, a.links[r].slice());
          addBranch(a, r, c, endC + 1);
        },
        bounds({ i, r: r + 1, c }),
      );
      setTool("select");
      return;
    }
    if (t === "branch" || t === "down") {
      change(
        (q) => {
          const a = q.nets[i];
          if (t === "branch") addBranch(a, r, c, endC + 1);
          else {
            if (!a.rows[r + 1]) {
              a.rows.push(Array(a.rows[0].length).fill(null));
              a.links.push([]);
            }
            const x = c + 1;
            a.links[r] = a.links[r].includes(x)
              ? a.links[r].filter((v) => v !== x)
              : [...a.links[r], x];
          }
        },
        bounds({ i, r: r + 1, c }),
      );
      setTool("select");
      return;
    }
    change(
      (q) =>
        each(s, (y, x) => {
          const row = q.nets[i].rows[y],
            old = row[x];
          if (t === "erase")
            row[x] = old && old.type !== "wire" ? part("wire") : null;
          else if (t === "wire") row[x] = part(t);
          else row[x] = old ? { ...old, type: t } : part(t);
        }),
      s,
    );
    if (t !== "erase" && t !== "wire" && r === s.endR && c === endC) {
      setDraft({ ...(net.rows[r][c] || part(t)), type: t });
      open("元件属性");
    }
  }
  function edit(s: Range) {
    select(s);
    const a = p.nets[s.i].rows[s.r][s.c];
    if (a && a.type !== "wire") {
      setDraft(a);
      open("元件属性");
    } else open("选择指令");
  }
  function copy(cut = false) {
    if (!sel) return;
    const { i, c, r, endR, endC } = sel,
      a = p.nets[i];
    setClip({
      ...a,
      rows: a.rows.slice(r, endR + 1).map((row) => row.slice(c, endC + 1)),
      links: a.links
        .slice(r, endR + 1)
        .map((xs, j) =>
          r + j === endR
            ? []
            : xs.filter((x) => x >= c && x <= endC + 1).map((x) => x - c),
        ),
    });
    if (cut)
      change((q) => {
        each(sel, (y, x) => (q.nets[i].rows[y][x] = null));
        for (let y = r; y < endR; y++)
          q.nets[i].links[y] = q.nets[i].links[y].filter(
            (x) => x < c || x > endC + 1,
          );
      }, sel);
    notify(cut ? "已剪切" : "已复制");
    open("");
  }
  function paste() {
    if (!clip || !sel) return;
    const { i, r, c } = sel;
    if (c + clip.rows[0].length > p.nets[i].rows[0].length)
      return notify("请先增加列数");
    change((q) => {
      const a = q.nets[i];
      clip.rows.forEach((row, j) => {
        if (!a.rows[r + j]) {
          a.rows.push(Array(a.rows[0].length).fill(null));
          a.links.push([]);
        }
        a.rows[r + j].splice(c, row.length, ...structuredClone(row));
        a.links[r + j] = Array.from(
          new Set([...a.links[r + j], ...clip.links[j].map((x) => x + c)]),
        );
      });
    }, sel);
  }
  function resize(axis: string, remove = false) {
    if (!sel) return;
    const { i, r, c } = sel;
    change((q) => {
      const a = q.nets[i];
      if (axis === "行") {
        if (remove && a.rows.length === 1) return;
        a.rows.splice(
          remove ? r : r + 1,
          +remove,
          ...(remove ? [] : [Array(a.rows[0].length).fill(null)]),
        );
        a.links.splice(
          remove ? r : r + 1,
          +remove,
          ...(remove ? [] : [a.links[r].slice()]),
        );
        a.links[a.links.length - 1] = [];
      } else {
        if (remove && a.rows[0].length <= 2) return;
        a.rows.forEach((row, y) =>
          row.splice(
            c,
            +remove,
            ...(remove ? [] : [row[c] ? part("wire") : null]),
          ),
        );
        a.links = a.links.map((xs) =>
          Array.from(
            new Set(xs.map((x) => (x > c ? x + (remove ? -1 : 1) : x))),
          ),
        );
      }
    });
  }
  function scale(z: number) {
    setZoom(Math.max(40, Math.min(240, Math.round(z))));
  }
  function renameNetwork(i: number, menu = false) {
    setNi(i);
    open(menu ? "网络操作" : "编辑网络");
  }
  function addNet() {
    change((q) => q.nets.push(network()));
    requestAnimationFrame(() =>
      view.current?.scrollTo({
        top: view.current.scrollHeight,
        behavior: "smooth",
      }),
    );
  }
  function action(t: string) {
    setTool(t);
    select(undefined);
  }
  function move(dx: number, dy: number, extend = false) {
    const a = sel || bounds(origin),
      net = p.nets[a.i];
    const c = Math.max(
      0,
      Math.min(net.rows[0].length - 1, (extend ? a.endC : a.c) + dx),
    );
    const r = Math.max(
      0,
      Math.min(net.rows.length - 1, (extend ? a.endR : a.r) + dy),
    );
    const b = { i: a.i, r, c };
    select(bounds(extend ? a : b, b));
    document
      .querySelector('[data-pos="' + [a.i, r, c].join(",") + '"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        modal ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      const k = e.key.toLowerCase(),
        cmd = e.metaKey || e.ctrlKey;
      if (cmd) {
        if (k === "z") undo(!e.shiftKey);
        else if (k === "y") undo(false);
        else if (k === "c") copy();
        else if (k === "x") copy(true);
        else if (k === "v") paste();
        else if (k === "s") exportFile(p, "json");
        else if (k === "a") {
          const i = sel?.i || 0,
            net = p.nets[i];
          select(
            bounds(
              { i, r: 0, c: 0 },
              { i, r: net.rows.length - 1, c: net.rows[0].length - 1 },
            ),
          );
        } else return;
      } else if (k === "escape") {
        action("select");
        setFull(false);
      } else if (k.startsWith("arrow"))
        move(
          Number(k === "arrowright") - Number(k === "arrowleft"),
          Number(k === "arrowdown") - Number(k === "arrowup"),
          e.shiftKey,
        );
      else if (k === "enter" && sel) edit(sel);
      else if (k === "delete" || k === "backspace") {
        if (sel) place("erase");
      } else if (k === "b") place("branch");
      else if (k === "v") action("select");
      else if (k === "h") action("hand");
      else if (/^[1-5]$/.test(k)) place(groups["位逻辑"][+k - 1]);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const points = useRef(new Map<number, number[]>()).current;
  const gesture = useRef<
    | {
        x: number;
        y: number;
        left: number;
        top: number;
        start?: Pos;
        node?: Pos;
        timer?: number;
        moved?: boolean;
        cancel?: boolean;
        dist?: number;
        z: number;
      }
    | undefined
  >(undefined);
  const last = useRef({ time: 0, key: "" });
  function distance() {
    const [a, b] = Array.from(points.values());
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  function down(e: ReactPointerEvent) {
    if ((e.target as Element).closest("button,header") || e.button === 2)
      return;
    const x = e.clientX,
      y = e.clientY;
    points.set(e.pointerId, [x, y]);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (points.size > 1) {
      const g = gesture.current!;
      clearTimeout(g.timer);
      g.cancel = true;
      g.dist = distance();
      return;
    }
    const start = locate(x, y),
      node = locate(x, y, true);
    gesture.current = {
      x,
      y,
      start,
      node,
      left: view.current!.scrollLeft,
      top: view.current!.scrollTop,
      z: zoom,
    };
    if (start && tool === "select" && e.pointerType !== "mouse")
      gesture.current.timer = window.setTimeout(() => {
        gesture.current!.cancel = true;
        select(bounds(start));
        open("编辑选区");
      }, 560);
  }
  function drag(e: ReactPointerEvent) {
    const g = gesture.current;
    if (!g || !points.has(e.pointerId)) return;
    const x = e.clientX,
      y = e.clientY;
    points.set(e.pointerId, [x, y]);
    if (points.size === 2 && g.dist) return scale((g.z * distance()) / g.dist);
    if (g.cancel || Math.hypot(x - g.x, y - g.y) < 6) return;
    g.moved = true;
    clearTimeout(g.timer);
    const to = locate(x, y);
    if (
      tool === "hand" ||
      !g.start ||
      (!g.node && e.pointerType === "touch" && tool !== "box")
    ) {
      view.current!.scrollTo(g.left + g.x - x, g.top + g.y - y);
      return;
    }
    if (to && to.i === g.start.i) select(bounds(g.start, to));
  }
  function up(e: ReactPointerEvent) {
    points.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    clearTimeout(g.timer);
    if (points.size === 0) gesture.current = undefined;
    if (g.cancel || e.type === "pointercancel" || tool === "hand") return;
    const a = g.start,
      b = locate(e.clientX, e.clientY);
    if (!a || !b) {
      if (!g.moved) select(undefined);
      return;
    }
    if (g.moved) {
      if (g.node) {
        const end = locate(e.clientX, e.clientY, true),
          from = g.node;
        if (end && end.i === from.i) {
          if (from.r === end.r && from.c !== end.c)
            place(
              "branch",
              bounds(
                { ...from, c: Math.min(from.c, end.c) },
                { ...from, c: Math.max(from.c, end.c) - 1 },
              ),
            );
          else if (from.c === end.c)
            change((q) => {
              for (
                let row = Math.min(from.r, end.r);
                row < Math.max(from.r, end.r);
                row++
              ) {
                const xs = q.nets[from.i].links[row];
                if (xs.includes(from.c)) xs.splice(xs.indexOf(from.c), 1);
                else xs.push(from.c);
              }
            });
        }
      } else if (a.i === b.i && tool === "wire") place(tool, bounds(a, b));
      else if (tool === "select" && e.pointerType === "mouse" && !e.shiftKey) {
        const source = p.nets[a.i].rows[a.r][a.c];
        const target = p.nets[b.i].rows[b.r][b.c];
        if (
          source &&
          source.type !== "wire" &&
          (!target || target.type === "wire")
        ) {
          change((q) => {
            q.nets[a.i].rows[a.r][a.c] = part("wire");
            q.nets[b.i].rows[b.r][b.c] = source;
          }, bounds(b));
        }
      }
      return;
    }
    const s = bounds(e.shiftKey && sel?.i === a.i ? sel : a, b);
    if (!["select", "box"].includes(tool)) return place(tool, s);
    const key = JSON.stringify(s);
    if (last.current.key === key && Date.now() - last.current.time < 380)
      edit(s);
    else select(s);
    last.current = { time: Date.now(), key };
  }
  function palette(t: string, compact = false) {
    return (
      <button
        key={t}
        title={names[t] || t}
        className={tool === t ? "active" : ""}
        draggable
        onDragStart={(e) => e.dataTransfer.setData("application/ladder", t)}
        onClick={() => {
          if (modal) open("");
          place(t);
        }}
      >
        <svg width="50" height="32" viewBox="-25 -17 50 34">
          <Glyph type={t} small />
        </svg>
        {!compact && (names[t] || t)}
      </button>
    );
  }
  function library() {
    return Object.entries(groups).map(([group, list], j) => {
      const items = (j === 0 ? [...list, "wire"] : list).filter((t) =>
        (t + (names[t] || "")).toLowerCase().includes(search.toLowerCase()),
      );
      return items.length ? (
        <details key={group + !!search} open={j === 0 || !!search}>
          <summary>
            <ChevronRight />
            {group}
          </summary>
          <div className="cards">{items.map((t) => palette(t))}</div>
        </details>
      ) : null;
    });
  }
  function close() {
    open("");
  }
  function savePart() {
    if (!sel) return;
    const address = draft.addr.trim();
    change(
      (q) =>
        (q.nets[sel.i].rows[sel.r][sel.c] = {
          ...draft,
          addr: address,
          label: draft.label || symbols.get(address) || "",
        }),
      sel,
    );
  }
  const focus = sel
    ? "第 " + (sel.r + 1) + " 行，第 " + (sel.c + 1) + " 列"
    : "";
  const link = modal === "分享工程" ? shareLink(p) : "";
  const mode =
    ({ select: "选择", box: "框选", hand: "平移" } as Record<string, string>)[
      tool
    ] ||
    names[tool] ||
    tool;
  return (
    <>
      <div className={"app " + (full ? "full" : "")}>
        <div className="top">
          <img src="./icon.svg" width="36" />
          <strong>LadderPad</strong>
          <i />
          <button className="project" onClick={() => open("我的工程")}>
            <FolderOpen />
            <b>{p.name}</b>
            <ChevronDown />
          </button>
          <small className="saved">
            {saved ? (
              <>
                <Check />
                已保存
              </>
            ) : (
              "存储失败，请导出"
            )}
          </small>
          <div className="grow" />
          <button title="示例工程" onClick={() => open("示例工程")}>
            <BookOpen />
            <span>示例</span>
          </button>
          <IconButton name="使用帮助" onClick={() => open("使用帮助")}>
            <HelpCircle />
          </IconButton>
          <i />
          <button aria-label="导出" className="border" onClick={() => open("导出工程")}>
            <Download />
            <span>导出</span>
          </button>
          <button aria-label="分享" className="primary" onClick={() => open("分享工程")}>
            <Share2 />
            <span>分享</span>
          </button>
        </div>
        <div className="layout">
          {sidebar && !full && (
            <>
              <div className="shade" onClick={() => setSidebar(false)} />
              <aside>
                <div className="asideHead">
                  <Layers />
                  指令库
                  <div className="grow" />
                  <IconButton
                    name="收起指令库"
                    onClick={() => setSidebar(false)}
                  >
                    <PanelLeft />
                  </IconButton>
                </div>
                <label className="search">
                  <Search />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => searchFor(e.target.value)}
                    placeholder="搜索指令"
                  />
                </label>
                <div className="library">{library()}</div>
                <button className="symbols" onClick={() => open("符号表")}>
                  <TableProperties />
                  符号表
                  <div className="grow" />
                  <ChevronRight />
                </button>
              </aside>
            </>
          )}
          <main>
            <nav>
              {!sidebar && !full && (
                <IconButton name="指令库" onClick={() => setSidebar(true)}>
                  <PanelLeft />
                </IconButton>
              )}
              <IconButton
                name="选择 (V)"
                active={tool === "select"}
                onClick={() => action("select")}
              >
                <MousePointer2 />
              </IconButton>
              <IconButton
                name="平移 (H)"
                active={tool === "hand"}
                onClick={() => action("hand")}
              >
                <Hand />
              </IconButton>
              <IconButton
                name="框选"
                active={tool === "box"}
                onClick={() => action("box")}
              >
                <SquareDashed />
              </IconButton>
              <i />
              <IconButton
                name="撤销"
                disabled={!past.length}
                onClick={() => undo()}
              >
                <Undo2 />
              </IconButton>
              <IconButton
                name="重做"
                disabled={!future.length}
                onClick={() => undo(false)}
              >
                <Redo2 />
              </IconButton>
              <i />
              {["wire", "down", "branch"].map((t) => palette(t, true))}
              <i />
              <IconButton name="复制" disabled={!sel} onClick={() => copy()}>
                <Copy />
              </IconButton>
              <IconButton name="粘贴" disabled={!sel || !clip} onClick={paste}>
                <Clipboard />
              </IconButton>
              <IconButton
                name="删除"
                disabled={!sel}
                onClick={() => place("erase")}
              >
                <Trash2 />
              </IconButton>
              <IconButton
                name="选区操作 / 行列"
                disabled={!sel}
                onClick={() => open("编辑选区")}
              >
                <Settings2 />
              </IconButton>
              <div className="grow" />
              <IconButton
                name="网格"
                active={grid}
                onClick={() => setGrid(!grid)}
              >
                <Grid2x2 />
              </IconButton>
              <IconButton name="专注模式" onClick={() => setFull(!full)}>
                {full ? <Minimize /> : <Maximize />}
              </IconButton>
            </nav>
            <div
              className="view"
              ref={view}
              onPointerDown={down}
              onPointerMove={drag}
              onPointerUp={up}
              onPointerCancel={up}
              onContextMenu={(e) => {
                const pos = locate(e.clientX, e.clientY);
                if (pos) {
                  e.preventDefault();
                  if (
                    !sel ||
                    sel.i !== pos.i ||
                    pos.c < sel.c ||
                    pos.c > sel.endC ||
                    pos.r < sel.r ||
                    pos.r > sel.endR
                  )
                    select(bounds(pos));
                  open("编辑选区");
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const t = e.dataTransfer.getData("application/ladder"),
                  a = locate(e.clientX, e.clientY);
                if (a && [...Object.values(groups).flat(), "wire"].includes(t))
                  place(t, bounds(a));
              }}
              style={{ cursor: tool === "hand" ? "grab" : "default" }}
            >
              <div
                className="paper"
                style={{
                  width:
                    (Math.max(
                      width,
                      ...p.nets.map((a) => a.rows[0].length * 80 + 80),
                    ) *
                      zoom) /
                    100,
                }}
              >
                {p.nets.map((a, i) => (
                  <section key={i}>
                    <header>
                      <button
                        className="net"
                        onClick={() =>
                          setFold(
                            fold.includes(i)
                              ? fold.filter((x) => x !== i)
                              : [...fold, i],
                          )
                        }
                      >
                        {fold.includes(i) ? <ChevronRight /> : <ChevronDown />}
                        Network {i + 1}
                      </button>
                      <i />
                      <button
                        className="title"
                        onClick={() => renameNetwork(i)}
                      >
                        {a.title || "添加网络标题"}
                        <Pencil />
                      </button>
                      <div className="grow" />
                      <IconButton
                        name="网络操作"
                        onClick={() => renameNetwork(i, true)}
                      >
                        <Ellipsis />
                      </IconButton>
                    </header>
                    {!fold.includes(i) && (
                      <>
                        {a.note && <div className="note">{a.note}</div>}
                        <Diagram
                          n={a}
                          i={i}
                          selection={sel}
                          grid={grid}
                          width={Math.max(
                            width - (width < 700 ? 30 : 58),
                            a.rows[0].length * 80 + 80,
                          )}
                        />
                      </>
                    )}
                  </section>
                ))}
                <button className="add" onClick={addNet}>
                  <Plus />
                  添加网络
                </button>
              </div>
            </div>
            <footer>
              <span className="status">
                <em />
                {mode}
              </span>
              <i />
              <span>
                {sel
                  ? "Network " + (sel.i + 1) + "　" + focus
                  : p.nets.length + " 个网络"}
              </span>
              <div className="grow" />
              {sel && (
                <button className="edit" onClick={() => edit(sel)}>
                  <Pencil />
                  {current && current.type !== "wire" ? "编辑元件" : "插入元件"}
                </button>
              )}
              <IconButton name="缩小" onClick={() => scale(zoom - 10)}>
                <Minus />
              </IconButton>
              <button onClick={() => scale(100)}>{zoom}%</button>
              <IconButton name="放大" onClick={() => scale(zoom + 10)}>
                <Plus />
              </IconButton>
              <i />
              <IconButton
                name="适应宽度"
                onClick={() =>
                  scale(
                    Math.floor(
                      (100 * width) /
                        Math.max(
                          width,
                          ...p.nets.map((a) => a.rows[0].length * 80 + 80),
                        ),
                    ),
                  )
                }
              >
                <Scan />
              </IconButton>
            </footer>
          </main>
        </div>
      </div>
      <input
        hidden
        ref={file}
        type="file"
        accept=".json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            try {
              switchTo(uid(), validate(JSON.parse(await f.text())));
            } catch {
              notify("无法打开，请选择有效的 LadderPad 工程");
            }
        }}
      />
      <dialog
        ref={dialog}
        onCancel={close}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <article>
          <div className="dialogHead">
            {modal}
            <div className="grow" />
            <button onClick={close}>
              <X />
            </button>
          </div>
          <div className="body" key={modal}>
            {modal === "我的工程" && (
              <>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => switchTo(uid(), example(-1))}
                  >
                    <FilePlus2 />
                    新建工程
                  </button>
                  <button onClick={() => file.current?.click()}>
                    <Upload />
                    导入 JSON
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    change(
                      (q) =>
                        (q.name =
                          String(
                            new FormData(e.currentTarget).get("name"),
                          ).trim() || p.name),
                    );
                  }}
                >
                  <label>
                    当前工程名称
                    <input name="name" defaultValue={p.name} maxLength={64} />
                  </label>
                  <div className="actions">
                    <button>
                      <Pencil />
                      重命名
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        switchTo(uid(), { ...p, name: p.name + " 副本" })
                      }
                    >
                      <Copy />
                      另存副本
                    </button>
                  </div>
                </form>
                <h4>本机工程</h4>
                {Object.entries(lib)
                  .reverse()
                  .map(([k, q]) => (
                    <div className="row" key={k}>
                      <button
                        className={id === k ? "active" : ""}
                        onClick={() => (k === id ? close() : switchTo(k))}
                      >
                        <HardDrive />
                        {q.name}
                      </button>
                      <button
                        disabled={Object.keys(lib).length === 1}
                        onClick={() => {
                          if (confirm("删除工程「" + q.name + "」？")) {
                            const a = { ...lib };
                            delete a[k];
                            setLib(a);
                            if (k === id) switchTo(Object.keys(a)[0]);
                          }
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
              </>
            )}
            {modal === "打开分享工程" && pending && (
              <>
                <p>
                  {pending.name} · {pending.nets.length} 个网络
                </p>
                <button
                  className="primary"
                  onClick={() => switchTo(uid(), pending)}
                >
                  保存到本机并打开
                </button>
              </>
            )}
            {modal === "示例工程" &&
              examples.map((title, i) => (
                <button
                  className="item"
                  key={i}
                  onClick={() => switchTo(uid(), example(i))}
                >
                  <BookOpen />
                  {title}
                  <div className="grow" />
                  <ChevronRight />
                </button>
              ))}
            {modal === "分享工程" && (
              <>
                <p>同学打开链接后，可以保存一份独立的工程继续编辑。</p>
                {link.length > 8000 ? (
                  <button onClick={() => open("导出工程")}>
                    工程较大，请导出 JSON 分享
                  </button>
                ) : (
                  <>
                    <textarea
                      readOnly
                      value={link}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      className="primary"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(link);
                          close();
                          notify("链接已复制");
                        } catch {
                          dialog.current?.querySelector("textarea")?.select();
                          notify("请手动复制链接");
                        }
                      }}
                    >
                      <Copy />
                      复制链接
                    </button>
                  </>
                )}
              </>
            )}
            {modal === "导出工程" &&
              [
                "PNG 高清图片",
                "SVG 矢量图",
                "PDF 打印 / 存为 PDF",
                "JSON 可编辑工程",
              ].map((s, i) => (
                <button
                  className="item"
                  key={s}
                  onClick={() => {
                    close();
                    setTimeout(
                      () =>
                        exportFile(p, s.split(" ")[0].toLowerCase()).catch(() =>
                          notify("导出失败，请尝试 SVG"),
                        ),
                      100,
                    );
                  }}
                >
                  {i === 3 ? (
                    <FileJson />
                  ) : i === 2 ? (
                    <Printer />
                  ) : (
                    <FileImage />
                  )}
                  {s}
                </button>
              ))}
            {modal === "选择指令" && library()}
            {modal === "符号表" && (
              <>
                {!symbols.size && "填写元件地址后即可编辑符号。"}
                {Array.from(symbols).map(([a, l]) => (
                  <form
                    key={a}
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const label = String(
                        new FormData(e.currentTarget).get("label"),
                      );
                      change((q) =>
                        q.nets.forEach((net) =>
                          net.rows.flat().forEach((cell) => {
                            if (cell?.addr === a) cell.label = label;
                          }),
                        ),
                      );
                    }}
                  >
                    <b>{a}</b>
                    <input name="label" defaultValue={l} maxLength={40} />
                    <button title="同步此地址的全部名称">
                      <Save />
                    </button>
                  </form>
                ))}
              </>
            )}
            {modal === "编辑选区" && sel && (
              <div className="actions">
                <button onClick={() => edit(sel)}>
                  <Pencil />
                  编辑元件
                </button>
                <button onClick={() => open("选择指令")}>替换指令</button>
                <button onClick={() => copy()}>
                  <Copy />
                  复制
                </button>
                <button onClick={() => copy(true)}>
                  <Scissors />
                  剪切
                </button>
                <button disabled={!clip} onClick={paste}>
                  <Clipboard />
                  粘贴
                </button>
                <button onClick={() => place("erase")}>
                  <Trash2 />
                  删除
                </button>
                <button onClick={() => place("branch")}>添加并联</button>
                <button
                  onClick={() =>
                    change((q) => {
                      const a = q.nets[sel.i];
                      a.links = a.links.map((xs, y) =>
                        y >= sel.r - 1 && y <= sel.endR
                          ? xs.filter((x) => x < sel.c || x > sel.endC + 1)
                          : xs,
                      );
                    }, sel)
                  }
                >
                  移除选区竖线
                </button>
                {["行", "列"].map((axis) => (
                  <button key={axis} onClick={() => resize(axis)}>
                    插入{axis}
                  </button>
                ))}
                {["行", "列"].map((axis) => (
                  <button key={axis} onClick={() => resize(axis, true)}>
                    删除{axis}
                  </button>
                ))}
              </div>
            )}
            {modal === "网络操作" && n && (
              <div className="actions">
                <button onClick={() => open("编辑网络")}>
                  <Pencil />
                  编辑网络
                </button>
                <button
                  onClick={() => {
                    setFold([]);
                    change((q) => q.nets.splice(ni + 1, 0, structuredClone(n)));
                  }}
                >
                  <Copy />
                  复制网络
                </button>
                {[-1, 1].map((d) => (
                  <button
                    key={d}
                    disabled={!p.nets[ni + d]}
                    onClick={() => {
                      setFold([]);
                      change((q) =>
                        q.nets.splice(ni + d, 0, ...q.nets.splice(ni, 1)),
                      );
                    }}
                  >
                    {d < 0 ? (
                      <>
                        <ArrowUp />
                        上移
                      </>
                    ) : (
                      <>
                        <ArrowDown />
                        下移
                      </>
                    )}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setFold([]);
                    change((q) => {
                      q.nets.splice(ni, 1);
                      if (!q.nets.length) q.nets.push(network());
                    });
                  }}
                >
                  <Trash2 />
                  删除网络
                </button>
              </div>
            )}
            {modal === "编辑网络" && n && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  change((q) => {
                    q.nets[ni].title = String(data.get("title"));
                    q.nets[ni].note = String(data.get("note"));
                  });
                }}
              >
                <label>
                  标题
                  <input name="title" defaultValue={n.title} maxLength={50} />
                </label>
                <label>
                  注释
                  <textarea name="note" defaultValue={n.note} maxLength={200} />
                </label>
                <button className="primary">保存</button>
              </form>
            )}
            {modal === "元件属性" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  savePart();
                }}
              >
                <label>
                  指令
                  <select
                    value={draft.type}
                    onChange={(e) =>
                      setDraft({ ...draft, type: e.target.value })
                    }
                  >
                    {Object.values(groups)
                      .flat()
                      .map((t) => (
                        <option key={t} value={t}>
                          {names[t] || t}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {draft.type === "BLOCK" ? "功能块名称" : "地址 / 操作数"}
                  <input
                    ref={addr}
                    list="known"
                    maxLength={40}
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    value={draft.addr}
                    onChange={(e) =>
                      setDraft({ ...draft, addr: e.target.value })
                    }
                    placeholder="例如 I0.0、Q0.0、T37"
                  />
                </label>
                <datalist id="known">
                  {Array.from(symbols.keys()).map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </datalist>
                {/^[IQM]\d+$/i.test(draft.addr) && (
                  <small>位地址可补充 .0 至 .7</small>
                )}
                <div className="keys">
                  {"I Q M V T C SM 1 2 3 4 5 6 7 8 9 0 . ⌫ 清空"
                    .split(" ")
                    .map((k) => (
                      <button
                        key={k}
                        type="button"
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => {
                          const a = addr.current!,
                            start = a.selectionStart ?? 0,
                            end = a.selectionEnd ?? 0;
                          const text =
                            k === "清空"
                              ? ""
                              : a.value.slice(
                                  0,
                                  k === "⌫" && start === end
                                    ? Math.max(0, start - 1)
                                    : start,
                                ) +
                                (k === "⌫" ? "" : k) +
                                a.value.slice(end);
                          setDraft({ ...draft, addr: text.slice(0, 40) });
                          requestAnimationFrame(() =>
                            a.setSelectionRange(text.length, text.length),
                          );
                        }}
                      >
                        {k}
                      </button>
                    ))}
                </div>
                <label>
                  {groups["位逻辑"].includes(draft.type)
                    ? "符号名称"
                    : "参数 / 输入与输出"}
                  <input
                    value={draft.label}
                    maxLength={60}
                    onChange={(e) =>
                      setDraft({ ...draft, label: e.target.value })
                    }
                    placeholder={symbols.get(draft.addr) || "可选"}
                  />
                </label>
                <label>
                  注释
                  <input
                    value={draft.note}
                    maxLength={100}
                    onChange={(e) =>
                      setDraft({ ...draft, note: e.target.value })
                    }
                  />
                </label>
                <div className="actions">
                  <button type="button" onClick={close}>
                    关闭
                  </button>
                  <button className="primary">确定</button>
                </div>
              </form>
            )}
            {modal === "使用帮助" && (
              <>
                <h4>LadderPad · 梯形图画板</h4>
                <p>
                  点击顶部工程名可新建、重命名或导入。工程保存在当前浏览器，请用
                  JSON 备份。
                </p>
                <p>
                  选中格子，再点指令库插入或替换。先点指令可连续放置，按 V
                  或点选择箭头退出。双击修改，右键或长按管理行列。
                </p>
                <p>
                  选中一个或多个格子，点并联图标即可在下方添加支路。也可在同一行的两个接线点之间拖动。竖线工具切换右侧连接，删除元件恢复导线，再删除可断线。
                </p>
                <p>
                  单指平移，双指缩放。鼠标可拖动元件到导线上。拖动空格或使用框选工具选择多个格子。功能块的参数写在下方，供绘图标注。
                </p>
                <h4>键盘操作</h4>
                <p>
                  方向键移动 · Shift + 方向键扩选 · Enter 编辑
                  <br />
                  1–5 常开、常闭、输出、置位、复位
                  <br />B 并联 · V 选择 · H 平移 · Delete 删除
                  <br />
                  Ctrl / ⌘ + Z 撤销 · Shift + Z 配合 Ctrl / ⌘ 重做
                  <br />
                  Ctrl / ⌘ + C、X、V 复制、剪切、粘贴
                  <br />
                  Ctrl / ⌘ + S 导出 JSON
                </p>
              </>
            )}
          </div>
        </article>
      </dialog>
      {message && <div className="toast">{message}</div>}
      <div className="print">
        <Sheet p={p} />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js");
