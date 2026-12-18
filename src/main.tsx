/// <reference types="vite/client" />
import {
  useState,
  useMemo,
  useLayoutEffect,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { version } from "../package.json";
import { AddressPad } from "./AddressPad";
import { RefreshApp } from "./RefreshApp";
import { Simulation } from "./Simulation";
import { Play, SlidersHorizontal, Expand, ZoomOut } from "lucide-react";
import {
  branch,
  removeRow,
  insertRow,
  wireBlock,
  removeBranch,
  branchAt,
  shiftLink,
  insert,
  connect,
  occupied,
  canDrop,
  coil,
  output,
  outputBlock,
  outputColumn,
  clearCell,
  grow,
  loadSettings,
  increment,
} from "./editing";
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
  SquarePen,
  CopyPlus,
  Replace,
  Rows3,
  Columns3,
  Unplug,
  FileImage,
  FileJson,
  Printer,
} from "lucide-react";
import {
  groups,
  names,
  part,
  network,
  validate,
  type Part,
  type Network,
  type Project,
} from "./model";
import { Gallery } from "./Gallery";
import { lessons, createExample } from "./examples";
import { SymbolTable } from "./SymbolTable";
import {
  repeatedWrite,
  addressError,
  indexProject,
  applyEdit,
  canonical,
} from "./symbols";
import { Diagram, Glyph, bounds, type Pos, type Range } from "./Diagram";
import { ensureSpace, blockAt, depth } from "./model";
import { instruction, type Pin } from "./instructions";
import { BlockForm, type Bindings } from "./Block";
import { Sheet, shareLink, exportFile } from "./files";
import LZ from "lz-string";
import "./style.css";

type Library = Record<string, Project>;
const key = "ladderpad-v1.2";
const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const initialPrefs = loadSettings();
function initial() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (saved) {
      for (const project of Object.values(saved.lib as Library))
        validate(project);
      validate(saved.lib[saved.id]);
      return saved;
    }
  } catch {}
  return {
    id: "demo",
    lib: { demo: createExample(lessons[0], initialPrefs.align) },
  };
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
function BranchPreview({
  above = false,
  output = false,
  rail = false,
  remove = false,
}: {
  above?: boolean;
  output?: boolean;
  rail?: boolean;
  remove?: boolean;
}) {
  const base = above ? 44 : 14;
  const target = 58 - base;
  const accent = remove ? "#c94743" : "#2368ec";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 124 58"
      className="branchPreview"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={
          output
            ? "M5 14H62" + (rail ? "M80 14H114M114 4V54" : "")
            : `M5 ${base}H56M68 ${base}H119`
        }
      />
      <g
        transform={
          output
            ? "translate(71 14) scale(.66)"
            : `translate(62 ${base}) scale(.66)`
        }
      >
        <Glyph type={output ? "OUT" : "NO"} />
      </g>
      <g stroke={accent} color={accent}>
        <path
          d={
            output
              ? "M26 14V44H62" + (rail ? "M80 44H114" : "")
              : `M23 ${base}V${target}H50 M74 ${target}H101V${base}`
          }
        />
        {output ? (
          <g transform="translate(71 44) scale(.66)" strokeDasharray="4 4">
            <Glyph type="OUT" />
          </g>
        ) : (
          <g transform={`translate(62 ${target})`}>
            <circle
              r="10"
              fill={remove ? "#fff1f0" : "#e8f1ff"}
              stroke="none"
            />
            <path d={remove ? "M-4 -4L4 4M4 -4L-4 4" : "M-5 0H5M0 -5V5"} />
          </g>
        )}
        <circle
          cx={output ? 26 : 23}
          cy={base}
          r="3.5"
          fill={accent}
          stroke="none"
        />
        {!output && (
          <circle cx="101" cy={base} r="3.5" fill={accent} stroke="none" />
        )}
      </g>
    </svg>
  );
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
type Snapshot = {
  project: Project;
  fold: number[];
  ni: number;
  sel?: Range;
  top: number;
  left: number;
};
function App() {
  const [id, setId] = useState(boot.id),
    [lib, setLib] = useState(boot.lib);
  const p = lib[id];
  const [past, setPast] = useState<Snapshot[]>([]),
    [future, setFuture] = useState<Snapshot[]>([]);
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
  const [pinFocus, setPinFocus] = useState("");
  useEffect(() => {
    const el = view.current!;
    // A tap can dispatch a synthetic click on the dialog opened by pointerup.
    function guardPin(e: TouchEvent) {
      if (
        e.cancelable &&
        e.target instanceof Element &&
        e.target.closest(".pinHit")
      )
        e.preventDefault();
    }
    el.addEventListener("touchend", guardPin, { passive: false });
    return () => el.removeEventListener("touchend", guardPin);
  }, []);

  const n = p.nets[ni],
    current = sel && p.nets[sel.i]?.rows[sel.r]?.[sel.c];
  const index = useMemo(() => indexProject(p), [p]);
  const symbols = useMemo(
    () => new Map([...index.values()].map((e) => [e.addr, e.name])),
    [index],
  );
  const warnings = [...index.values()].filter((e) => e.issues.length).length;
  const [located, setLocated] = useState<{ range: Range; addr: string }>();
  const active =
    located && located.range === sel
      ? located.addr
      : current && sel?.c === sel?.endC && sel?.r === sel?.endR
        ? canonical(current.addr)
        : "";
  const matches = new Set(index.get(active)?.refs.map((ref) => ref.cell));
  const existingWrites =
    index
      .get(canonical(draft.addr))
      ?.refs.filter((ref) => ref.write && ref.cell !== current)
      .map((ref) => ref.cell.type) ?? [];
  const draftIssue =
    addressError(draft.addr, draft.type) ||
    (["OUT", "S", "R"].includes(draft.type) &&
    repeatedWrite([...existingWrites, draft.type])
      ? "重复输出，已有其他元件写入此地址"
      : "");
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
      if (modal === "功能块属性") {
        const input =
          dialog.current?.querySelector<HTMLInputElement>(
            "input[data-active]",
          ) || dialog.current?.querySelector<HTMLInputElement>("input[name]");
        input?.focus();
        input?.select();
      }
      if (modal === "元件属性") {
        addr.current?.focus();
        addr.current?.select();
      }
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
    setRecent([]);
    lastAddr.current = {};
    setInline(undefined);
    setPast([]);
    setFuture([]);
    select(undefined);
    setNi(0);
    setFold([]);
    setTool("select");
    open("");
    view.current?.scrollTo(0, 0);
  }
  const restoring = useRef<Snapshot | null>(null);
  const snapshot = (): Snapshot => ({
    project: p,
    sel,
    fold,
    ni,
    top: view.current?.scrollTop ?? 0,
    left: view.current?.scrollLeft ?? 0,
  });
  useLayoutEffect(() => {
    const entry = restoring.current;
    if (!entry) return;
    restoring.current = null;
    view.current?.scrollTo(entry.left, entry.top);
  }, [p]);
  function change(fn: (q: Project) => void, focus?: Range) {
    const q = structuredClone(p);
    try {
      fn(q);
      q.nets.forEach(ensureSpace);
      validate(q);
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
      return;
    }
    last.current.time = 0;
    setPast([...past.slice(-79), snapshot()]);
    setFuture([]);
    setLib({ ...lib, [id]: q });
    select(focus);
    open("");
    return true;
  }
  function undo(back = true) {
    const stack = back ? past : future;
    if (!stack.length) return;
    const entry = stack.at(-1)!;
    const now = snapshot();
    restoring.current = entry;
    last.current.time = 0;
    setLib({ ...lib, [id]: entry.project });
    select(entry.sel);
    setFold(entry.fold);
    setNi(Math.min(entry.ni, entry.project.nets.length - 1));
    setPast(back ? past.slice(0, -1) : [...past, now]);
    setFuture(back ? [...future, now] : future.slice(0, -1));
  }
  function each(s: Range, fn: (r: number, c: number) => void) {
    for (let r = s.r; r <= s.endR; r++)
      for (let c = s.c; c <= s.endC; c++) fn(r, c);
  }
  const [prefs, setPrefs] = useState(initialPrefs);
  const [recent, setRecent] = useState<string[]>([]);
  const [inline, setInline] = useState<Pos>();
  const [preview, showPreview] = useState<
    Pos & { mode: "press" | "hold" | "valid" | "invalid"; rows: number }
  >();
  const [ghost, setGhost] = useState<{ type: string; x: number; y: number }>();
  const [touch, setTouch] = useState(false);
  const space = useRef(false);
  const lastAddr = useRef<Record<string, string>>({});
  useEffect(() => {
    try {
      localStorage.setItem("ladderpad-display", JSON.stringify(prefs));
    } catch {}
    document.documentElement.classList.toggle("night", prefs.dark);
  }, [prefs]);
  function remember(type: string, value: string) {
    if (!value) return;
    lastAddr.current[type] = value;
    setRecent((list) =>
      [value, ...list.filter((x) => x !== value)].slice(0, 6),
    );
  }
  function nextCell(a: Pos, step = 1, net = p.nets[a.i]) {
    const count = net.rows[0].length;
    let index = a.r * count + a.c + step;
    while (index >= 0 && index < count * net.rows.length) {
      const row = Math.floor(index / count);
      const owner = blockAt(net, row, index % count);
      if (!owner || owner.r === row) break;
      index += step;
    }
    if (index >= 0 && index < count * net.rows.length)
      return bounds({ i: a.i, r: Math.floor(index / count), c: index % count });
    const i = a.i + step;
    const other = p.nets[i];
    if (!other) return bounds(a);
    return bounds({
      i,
      r: step > 0 ? 0 : other.rows.length - 1,
      c: step > 0 ? 0 : other.rows[0].length - 1,
    });
  }
  function reveal(a: Pos) {
    setFold((old) => old.filter((i) => i !== a.i));
    requestAnimationFrame(() =>
      document
        .querySelector('[data-pos="' + [a.i, a.r, a.c].join(",") + '"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
  }
  function place(t: string, s = sel, replace = false) {
    if (innerWidth <= 900) setSidebar(false);
    if (!s) {
      setTool(tool === t ? "select" : t);
      return;
    }
    const { i, r, c, endC } = s;
    const net = p.nets[i];
    const reservation = blockAt(net, r, c);
    if (reservation && reservation.r !== r && r === s.endR && c === endC)
      return notify("此格由功能块占用，请选择旁边的空格");
    if (!occupied(net.rows[r][c])) replace = false;
    if (t === "branch" || t === "above" || t === "down") {
      const dest = t === "above" ? r : r + 1;
      change(
        (q) => {
          const a = q.nets[i];
          if (t !== "down") branch(a, r, c, endC + 1, t === "above");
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
        bounds({ i, r: dest, c }),
      );
      setTool("select");
      return;
    }
    if ((r !== s.endR || c !== endC) && outputBlock(t))
      return notify("请选一个格子作为功能块起点");
    if (t === "erase" || t === "wire" || r !== s.endR || c !== endC) {
      change(
        (q) =>
          each(s, (y, x) => {
            const row = q.nets[i].rows[y],
              old = row[x];
            if (t === "erase") clearCell(q.nets[i], y, x);
            else if (t === "wire") {
              if (!occupied(old) || (r === s.endR && c === endC))
                row[x] = part(t);
            } else row[x] = old && !old.lanes ? { ...old, type: t } : part(t);
          }),
        s,
      );
      return;
    }
    const target =
      output(t) && prefs.align && !replace
        ? net.rows[r].length - 1
        : outputBlock(t) &&
            !replace &&
            c === 0 &&
            !occupied(net.rows[r][0]) &&
            !occupied(net.rows[r][1])
          ? 1
          : c;
    const old = net.rows[r][target];
    if (output(t) && prefs.align && !replace && occupied(old)) {
      notify("末格已有元件，可添加并联输出或在选区菜单中替换");
      return;
    }
    const previous = lastAddr.current[t] || "";
    const suggestion = increment(previous);
    const value = prefs.increment && suggestion !== previous ? suggestion : "";
    const item =
      replace && old && !outputBlock(t) && !old.lanes
        ? { ...old, type: t }
        : part(
            t,
            value,
            outputBlock(t) ? "" : symbols.get(canonical(value)) || "",
          );
    const pos = { i, r, c: target };
    const focus = bounds(pos);

    let next = focus;
    if (
      !change((q) => {
        insert(q.nets[i], r, target, item, replace);
        if (
          !prefs.align ||
          instruction(t)?.pins.some((pin) => pin.side === "out")
        )
          grow(q.nets[i]);
        next = nextCell(pos, 1, q.nets[i]);
      }, focus)
    )
      return;
    reveal(pos);
    if (["P", "N", "NOT", "NOP", "RET"].includes(t)) {
      select(next);
      return;
    }
    if (prefs.quick && !replace) {
      remember(t, item.addr);
      select(next);
      reveal(next);
      return;
    }
    setDraft(item);
    setPinFocus("");
    open(item.lanes ? "功能块属性" : "元件属性");
  }
  function duplicate() {
    if (!sel || !current || !occupied(current)) return;
    const { i, r, c } = sel;
    if (current.lanes) {
      const dest = r + depth(current);
      change(
        (q) => {
          const a = q.nets[i];
          for (let j = 0; j < depth(current); j++) insertRow(a, dest);
          a.rows[dest][c] = structuredClone(current);
        },
        bounds({ i, r: dest, c }),
      );
      return;
    }
    if (coil(current.type)) {
      change(
        (q) => {
          const a = q.nets[i];
          branch(a, r, c, c + 1);
          a.rows[r + 1][c] = { ...current };
        },
        bounds({ i, r: r + 1, c }),
      );
      return;
    }
    const target = Math.min(c + 1, p.nets[i].rows[r].length - 1);
    change(
      (q) => insert(q.nets[i], r, target, { ...current }),
      bounds({ i, r, c: target }),
    );
  }
  function saveBlock(item: Part, bindings: Bindings, pin?: Pin) {
    if (!sel) return;
    const { i, r, c } = sel;
    const net = p.nets[i];
    const left = pin?.side === "in";
    const target = pin
      ? bounds({
          i,
          r: r + item.lanes![pin.row],
          c: Math.max(0, c + (left ? -1 : 1)),
        })
      : nextCell(sel);
    if (
      pin &&
      (target.c >= 40 || (left && c === 0 && net.rows[0].length === 40))
    ) {
      close();
      return notify("已到 40 列上限，请先移动功能块");
    }
    for (const value of [
      ...Object.values(item.params ?? {}),
      ...Object.values(bindings),
    ]) {
      if (value && /^[A-Z]/i.test(value))
        setRecent((list) =>
          [value, ...list.filter((x) => x !== value)].slice(0, 6),
        );
    }
    remember(item.type, item.addr);
    if (
      change((q) => {
        const n = q.nets[i];
        n.rows[r][c] = item;
        for (const entry of instruction(item.type)!.pins) {
          const value = bindings[entry.key];
          if (value === undefined || entry.type !== "BOOL") continue;
          const input = entry.side === "in";
          const y = r + item.lanes![entry.row],
            x = c + (input ? -1 : 1);
          const previous = n.rows[y][x];
          if (previous && previous.type !== "wire") {
            previous.addr = value;
            previous.label = symbols.get(canonical(value)) || previous.label;
          } else if (value) {
            n.rows[y][x] = part(
              input ? "NO" : "OUT",
              value,
              symbols.get(canonical(value)) || "",
            );
            connect(n, y, x);
          }
        }
        if (pin && left && c === 0) {
          n.rows.forEach((row) => row.unshift(null));
          n.links = n.links.map((xs) => xs.map((x) => x + 1));
        }
        if (pin && !left && c === net.rows[0].length - 1)
          n.rows.forEach((row) => row.push(null));
      }, target)
    ) {
      setTool("select");
      reveal(target);
      if (pin)
        notify(
          pin.key +
            " · 在选中格放置" +
            (left ? "触点或导线" : "线圈或后续指令"),
        );
    }
  }
  function edit(s: Range, pin = "") {
    select(s);
    const owner = blockAt(p.nets[s.i], s.r, s.c);
    if (owner && owner.r !== s.r) {
      edit(bounds({ i: s.i, r: owner.r, c: s.c }));
      return;
    }
    const a = p.nets[s.i].rows[s.r][s.c];
    if (a && a.type !== "wire") {
      setDraft(a);
      setPinFocus(pin);
      open(a.lanes ? "功能块属性" : "元件属性");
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
    if (c + clip.rows[0].length > 40) return notify("请先增加列数");
    change((q) => {
      const a = q.nets[i];
      while (a.rows[0].length < c + clip.rows[0].length)
        for (const row of a.rows) row.push(null);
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
      clip.rows.forEach((row, j) =>
        row.forEach((item, k) => {
          if (item?.lanes) wireBlock(a, r + j, c + k);
        }),
      );
    }, sel);
  }
  function resize(axis: string, remove = false) {
    if (!sel) return;
    const { i, r, c } = sel;
    change((q) => {
      const a = q.nets[i];
      if (axis === "行") {
        if (remove) removeRow(a, r);
        else {
          insertRow(a, r + 1);
        }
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
  function scale(z: number, x?: number, y?: number) {
    const el = view.current!,
      rect = el.getBoundingClientRect();
    const dx = (x ?? rect.left + rect.width / 2) - rect.left,
      dy = (y ?? rect.top + rect.height / 2) - rect.top;
    const next = Math.max(5, Math.min(240, Math.round(z)));
    const left = ((el.scrollLeft + dx) * next) / zoom - dx,
      top = ((el.scrollTop + dy) * next) / zoom - dy;
    setZoom(next);
    requestAnimationFrame(() => el.scrollTo(left, top));
  }
  function fit() {
    const el = view.current!,
      paper = el.querySelector<HTMLElement>(".paper")!;
    const last = paper.querySelector<HTMLElement>(".add")!;
    const h =
      ((last.getBoundingClientRect().bottom -
        paper.getBoundingClientRect().top) *
        100) /
        zoom +
      20;
    setZoom(
      Math.max(
        1,
        Math.floor(
          100 *
            Math.min(el.clientWidth / paper.offsetWidth, el.clientHeight / h),
        ),
      ),
    );
    el.scrollTo(0, 0);
  }
  useEffect(() => {
    const el = view.current!;
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        scale(zoom * Math.exp(-e.deltaY * 0.003), e.clientX, e.clientY);
      }
    }
    function reset() {
      space.current = false;
    }
    function release(e: KeyboardEvent) {
      if (e.code === "Space") reset();
    }
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keyup", release);
    window.addEventListener("blur", reset);
    return () => {
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", reset);
    };
  }, [zoom]);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFull(!full);
      notify("浏览器限制全屏，已切换专注模式");
    }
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
    const block = blockAt(net, r, c);
    const beyond = block ? block.r + depth(block.cell) : r;
    const y =
      block && !extend
        ? dy > 0 && beyond < net.rows.length
          ? beyond
          : block.r
        : r;
    const b = { i: a.i, r: y, c };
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
        if (k === "d" && sel) duplicate();
        else if (k === "k") open("符号表");
        else if (k === "enter") addNet();
        else if (k === "z") undo(!e.shiftKey);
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
      } else if (k === " ") {
        space.current = true;
      } else if (k === "tab" && sel) {
        const pos = nextCell(sel, e.shiftKey ? -1 : 1);
        select(pos);
        reveal(pos);
      } else if (prefs.keys && /^f[4-8]$/.test(k)) {
        place(
          ["NO", "NC", "OUT", "wire", "down"][+k[1] - 4],
          sel || bounds(origin),
        );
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
      else if (/^[1-5]$/.test(k))
        place(groups["位逻辑"][+k - 1], sel || bounds(origin));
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
        link?: Pos;
        hold?: boolean;
        pan?: boolean;
        address?: boolean;
        pin?: string;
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
      showPreview(undefined);
      setGhost(undefined);
      const g = gesture.current!;
      clearTimeout(g.timer);
      g.cancel = true;
      g.dist = distance();
      return;
    }
    const start = locate(x, y),
      node = locate(x, y, true);
    setTouch(e.pointerType !== "mouse");
    const target = e.target as Element;
    const link = target.getAttribute("data-link")?.split(",").map(Number);
    gesture.current = {
      link: link ? { i: link[0], r: link[1], c: link[2] } : undefined,
      pan: space.current || tool === "hand",
      address: target.classList.contains("addrHit"),
      pin: target.getAttribute("data-pin") || undefined,
      x,
      y,
      start,
      node,
      left: view.current!.scrollLeft,
      top: view.current!.scrollTop,
      z: zoom,
    };
    if (
      start &&
      !gesture.current.pan &&
      tool === "select" &&
      e.pointerType !== "mouse"
    ) {
      showPreview({
        ...start,
        mode: "press",
        rows: depth(p.nets[start.i].rows[start.r][start.c]),
      });
      gesture.current.timer = window.setTimeout(() => {
        if (!gesture.current) return;
        gesture.current.hold = true;
        showPreview({
          ...start,
          mode: "hold",
          rows: depth(p.nets[start.i].rows[start.r][start.c]),
        });
        select(bounds(start));
      }, 380);
    }
  }
  function drag(e: ReactPointerEvent) {
    const g = gesture.current;
    if (!g || !points.has(e.pointerId)) return;
    const x = e.clientX,
      y = e.clientY;
    points.set(e.pointerId, [x, y]);
    if (points.size === 2 && g.dist) {
      const [a, b] = Array.from(points.values());
      return scale(
        (g.z * distance()) / g.dist,
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
      );
    }
    if (g.cancel || Math.hypot(x - g.x, y - g.y) < 6) return;
    g.moved = true;
    showPreview(undefined);
    clearTimeout(g.timer);
    const to = locate(x, y);
    if (
      g.pan ||
      !g.start ||
      (!g.link &&
        !g.node &&
        !g.hold &&
        e.pointerType === "touch" &&
        tool !== "box" &&
        tool !== "wire")
    ) {
      view.current!.scrollTo(g.left + g.x - x, g.top + g.y - y);
      return;
    }
    const item = p.nets[g.start.i].rows[g.start.r][g.start.c];
    if (
      g.link ||
      (!g.node && tool === "select" && item && occupied(item) && !e.shiftKey)
    ) {
      if (!g.link && item && to)
        showPreview({
          ...to,
          mode: canDrop(p.nets[to.i], to.r, to.c, item) ? "valid" : "invalid",
          rows: depth(item),
        });
      setGhost({ type: g.link ? "down" : item!.type, x, y });
      if (to) select(bounds(to));
      return;
    }
    if (to && to.i === g.start.i) select(bounds(g.start, to));
  }
  function up(e: ReactPointerEvent) {
    setGhost(undefined);
    showPreview(undefined);
    points.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    clearTimeout(g.timer);
    if (points.size === 0) gesture.current = undefined;
    if (g.cancel || e.type === "pointercancel" || g.pan) return;
    const a = g.start,
      b = locate(e.clientX, e.clientY);
    if (g.moved && g.link) {
      const from = g.link;
      const svg = view.current!.querySelector<SVGSVGElement>(
        'svg[data-net="' + from.i + '"]',
      );
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const cols = p.nets[from.i].rows[0].length;
      const unit = rect.width / svg.viewBox.baseVal.width;
      const x = Math.round(((e.clientX - rect.left) / unit - 40) / cellWidth);
      if (x >= 0 && x <= cols && x !== from.c)
        change((q) => shiftLink(q.nets[from.i], from, x));
      return;
    }
    if (!a || !b) {
      if (!g.moved) select(undefined);
      return;
    }
    if (g.moved) {
      if (g.node && tool !== "wire") {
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
      else if (
        tool === "select" &&
        (g.hold || e.pointerType !== "touch") &&
        !e.shiftKey
      ) {
        const source = p.nets[a.i].rows[a.r][a.c];

        if (
          source &&
          source.type !== "wire" &&
          canDrop(p.nets[b.i], b.r, b.c, source)
        ) {
          change((q) => {
            clearCell(q.nets[a.i], a.r, a.c);
            q.nets[b.i].rows[b.r][b.c] = source;
            connect(q.nets[b.i], b.r, b.c);
            if (!prefs.align) grow(q.nets[b.i]);
          }, bounds(b));
        }
      }
      return;
    }
    const s = bounds(e.shiftKey && sel?.i === a.i ? sel : a, b);
    if (!["select", "box"].includes(tool)) return place(tool, s);
    if (g.hold) {
      select(s);
      open("编辑选区");
      return;
    }
    if (g.pin && tool === "select") {
      edit(bounds(b), g.pin);
      return;
    }
    if (g.address && tool === "select") {
      select(s);
      setInline(b);
      return;
    }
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
        aria-label={instruction(t)?.title || names[t] || t}
        title={instruction(t)?.help || names[t] || t}
        className={tool === t ? "active" : ""}
        draggable
        onDragStart={(e) => e.dataTransfer.setData("application/ladder", t)}
        onClick={() => {
          if (modal) open("");
          place(t, sel, modal === "选择指令");
        }}
      >
        <svg width="50" height="32" viewBox="-25 -17 50 34">
          <Glyph type={t} small />
        </svg>
        {!compact && (instruction(t)?.title || names[t] || t)}
      </button>
    );
  }
  function library() {
    return Object.entries(groups).map(([group, list], j) => {
      const items = (j === 0 ? [...list, "wire"] : list).filter((t) =>
        (t + (names[t] || "") + (instruction(t)?.title || ""))
          .toLowerCase()
          .includes(search.toLowerCase()),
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
  function savePart(advance = true) {
    if (!sel) return;
    const address =
      draft.type === "BLOCK"
        ? draft.addr.trim()
        : draft.addr.trim().toUpperCase();
    remember(draft.type, address);
    const focus = advance ? nextCell(sel) : sel;
    const autoLabel =
      current?.addr !== address &&
      draft.label === symbols.get(canonical(current?.addr || "")) &&
      symbols.get(canonical(address));

    change(
      (q) =>
        (q.nets[sel.i].rows[sel.r][sel.c] = {
          ...draft,
          addr: address,
          label: outputBlock(draft.type)
            ? draft.label
            : autoLabel || draft.label || symbols.get(canonical(address)) || "",
        }),
      focus,
    );
    reveal(focus);
  }
  function commitInline(value: string) {
    if (!inline) return;
    const { i, r, c } = inline;
    setInline(undefined);
    const cell = p.nets[i].rows[r][c];
    const addr =
      cell?.type === "BLOCK" ? value.trim() : value.trim().toUpperCase();
    if (!cell || addr === cell.addr) return;
    const issue = addressError(addr, cell.type);
    if (issue) notify(issue + "，已保留草稿");
    remember(cell.type, addr);
    change(
      (q) =>
        (q.nets[i].rows[r][c] = {
          ...cell,
          addr,
          label: outputBlock(cell.type)
            ? cell.label
            : symbols.get(canonical(addr)) || cell.label,
        }),
      bounds(inline),
    );
  }
  const cellWidth = Math.max(
    p.nets.some((net) =>
      net.rows.some((row) => row.some((cell) => cell?.lanes)),
    )
      ? 116
      : 84,
    (Math.min(116, (width - (innerWidth <= 1050 ? 112 : 138)) / 8) *
      prefs.spacing) /
      100,
  );
  const paperWidth = Math.max(
    width,
    ...p.nets.map(
      (a) => a.rows[0].length * cellWidth + (innerWidth <= 1050 ? 112 : 138),
    ),
  );
  const selectedNet = sel && modal === "编辑选区" ? p.nets[sel.i] : undefined;
  const single = sel && sel.r === sel.endR && sel.c === sel.endC;
  const hasLinks =
    selectedNet &&
    sel &&
    selectedNet.links.some(
      (xs, y) =>
        y >= sel.r - 1 &&
        y <= sel.endR &&
        xs.some((x) => x >= sel.c && x <= sel.endC + 1),
    );
  const removable =
    selectedNet && sel
      ? [false, true].flatMap((above) => {
          const span = branchAt(selectedNet, sel.r, sel.c, above);
          return span ? [{ above, span }] : [];
        })
      : [];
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
      {ghost && (
        <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>
          <svg width="56" height="36" viewBox="-25 -17 50 34">
            <Glyph type={ghost.type} small />
          </svg>
          {names[ghost.type] || ghost.type}
        </div>
      )}
      <div
        className={
          "app " + (full ? "full" : "") + (prefs.right ? " rightSide" : "")
        }
      >
        <div className="top">
          <div className="brand">
            <img src="./icon.svg" width="36" alt="" />
            <strong>LadderPad</strong>
            <span className="version" title="当前版本">
              v{version}
            </span>
          </div>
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
          <button
            className="simulate"
            aria-label="模拟"
            title="模拟"
            onClick={() => open("逻辑模拟")}
          >
            <Play />
            模拟
          </button>
          <button title="示例工程" onClick={() => open("示例工程")}>
            <BookOpen />
            <span>示例</span>
          </button>
          <IconButton name="使用帮助" onClick={() => open("使用帮助")}>
            <HelpCircle />
          </IconButton>
          <i />
          <button
            aria-label="导出"
            className="border"
            onClick={() => open("导出工程")}
          >
            <Download />
            <span>导出</span>
          </button>
          <button
            aria-label="分享"
            className="primary"
            onClick={() => open("分享工程")}
          >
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
                <button
                  title="符号表 (Ctrl / ⌘ + K)"
                  className="symbols"
                  onClick={() => open("符号表")}
                >
                  <TableProperties />
                  符号表{" "}
                  {warnings > 0 && (
                    <small className="symWarning">{warnings} 待检查</small>
                  )}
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
                name="编辑选区"
                disabled={!sel}
                onClick={() => open("编辑选区")}
              >
                <SquarePen />
              </IconButton>
              <div className="grow" />
              <IconButton
                name="网格"
                active={grid}
                onClick={() => setGrid(!grid)}
              >
                <Grid2x2 />
              </IconButton>
              <IconButton name="显示设置" onClick={() => open("显示设置")}>
                <SlidersHorizontal />
              </IconButton>
              <IconButton name="适应整个工程" onClick={fit}>
                <ZoomOut />
              </IconButton>
              <IconButton name="浏览器全屏" onClick={fullscreen}>
                <Expand />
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
                if (points.size && touch) {
                  e.preventDefault();
                  return;
                }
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
              onDragOver={(e) => {
                e.preventDefault();
                const pos = locate(e.clientX, e.clientY);
                if (pos) select(bounds(pos));
              }}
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
                  width: paperWidth,
                  zoom: zoom / 100,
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
                        {prefs.note && a.note && (
                          <div className="note">{a.note}</div>
                        )}
                        <Diagram
                          n={a}
                          i={i}
                          selection={sel}
                          matches={matches}
                          preview={preview}
                          grid={grid}
                          cellWidth={cellWidth}
                          options={prefs}
                          inline={inline}
                          onCommit={commitInline}
                          width={Math.max(
                            paperWidth - (innerWidth <= 1050 ? 32 : 58),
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
            {touch && sel && !inline && !modal && (
              <div
                className="quick"
                style={{ bottom: prefs.shortcuts ? 110 : 60 }}
              >
                <button onClick={() => edit(sel)}>
                  <Pencil />
                  编辑
                </button>
                <button onClick={() => place("branch")}>并联</button>
                <button
                  onClick={duplicate}
                  disabled={!current || !occupied(current)}
                >
                  复制
                </button>
                <button onClick={() => place("erase")}>
                  <Trash2 />
                </button>
                <button onClick={() => open("编辑选区")}>
                  <Ellipsis />
                </button>
              </div>
            )}
            {prefs.shortcuts && (
              <div className="shortcuts" role="group" aria-label="常用指令">
                {["NO", "NC", "OUT", "S", "R", "wire", "branch"].map((t) =>
                  palette(t, true),
                )}
              </div>
            )}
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
                onClick={() => scale(Math.floor((100 * width) / paperWidth))}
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
        className={
          modal === "示例工程"
            ? "gallery"
            : modal === "逻辑模拟"
              ? "simDialog"
              : modal === "符号表"
                ? "symbolDialog"
                : modal === "功能块属性"
                  ? "blockDialog"
                  : modal === "编辑选区"
                    ? "selectionDialog"
                    : undefined
        }
        aria-label={modal}
        ref={dialog}
        onCancel={close}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <article>
          <div className="dialogHead">
            {modal}
            {modal === "编辑选区" && sel && (
              <small>
                Network {sel.i + 1} · 第 {sel.r + 1}
                {sel.r !== sel.endR ? "–" + (sel.endR + 1) : ""} 行 · 第{" "}
                {sel.c + 1}
                {sel.c !== sel.endC ? "–" + (sel.endC + 1) : ""} 列
              </small>
            )}
            <div className="grow" />
            <button aria-label="关闭" onClick={close}>
              <X />
            </button>
          </div>
          <div className="body" key={modal}>
            {modal === "逻辑模拟" && <Simulation project={p} options={prefs} />}
            {modal === "显示设置" && (
              <div className="preferences">
                {(
                  [
                    ["address", "显示地址"],
                    ["label", "显示符号名称"],
                    ["note", "显示注释"],
                    ["dark", "深色模式"],
                    ["right", "指令库靠右"],
                    ["shortcuts", "显示常用指令快捷栏"],
                    ["quick", "快速绘制（跳过属性弹窗）"],
                    ["align", "新插入的线圈与定时、计数块靠右"],
                    ["rail", "显示右母线"],
                    ["increment", "同类元件地址自动递增"],
                    ["keys", "启用 F4–F8 绘图快捷键"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k}>
                    {label}
                    <input
                      type="checkbox"
                      checked={prefs[k]}
                      onChange={(e) =>
                        setPrefs({ ...prefs, [k]: e.target.checked })
                      }
                    />
                  </label>
                ))}
                {(
                  [
                    ["gridSize", "网格大小", 12, 36],
                    ["spacing", "元件间距 (%)", 80, 160],
                    ["font", "地址字号", 12, 20],
                  ] as const
                ).map(([k, label, min, max]) => (
                  <label key={k}>
                    {label} · {prefs[k]}
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={prefs[k]}
                      onChange={(e) =>
                        setPrefs({ ...prefs, [k]: +e.target.value })
                      }
                    />
                  </label>
                ))}
                <p>
                  F4–F8
                  依次对应常开、常闭、线圈、水平线和竖线。启用后会占用浏览器的部分功能键。
                </p>
                <button className="primary" onClick={close}>
                  完成
                </button>
              </div>
            )}
            {modal === "我的工程" && (
              <>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() =>
                      switchTo(uid(), {
                        format: 2,
                        name: "未命名工程",
                        nets: [network()],
                      })
                    }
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
            {modal === "示例工程" && (
              <Gallery align={prefs.align} choose={(p) => switchTo(uid(), p)} />
            )}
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
              <SymbolTable
                project={p}
                index={index}
                locate={(ref, addr) => {
                  const range = bounds({ i: ref.i, r: ref.r, c: ref.c });
                  close();
                  setNi(ref.i);
                  setTool("select");
                  select(range);
                  setLocated({ range, addr });
                  if (innerWidth <= 900) setSidebar(false);
                  reveal(range);
                }}
                save={(source, item) => {
                  if (change((q) => applyEdit(q, source, item))) {
                    if (source && source.addr !== item.addr) {
                      setRecent([]);
                      lastAddr.current = {};
                    }
                    notify(
                      source && source.addr !== item.addr
                        ? "已替换 " + source.refs.length + " 处引用"
                        : "已保存符号",
                    );
                  }
                }}
                remove={(addr) =>
                  change((q) => {
                    q.symbols = q.symbols?.filter((e) => e.addr !== addr);
                  })
                }
              />
            )}
            {selectedNet && sel && (
              <div className="selectionTools">
                <h3>
                  添加并联 <small>蓝色表示新增支路</small>
                </h3>
                <div className="branchChoices">
                  <button onClick={() => place("above")}>
                    <BranchPreview above />
                    向上并联
                  </button>
                  <button onClick={() => place("branch")}>
                    <BranchPreview />
                    向下并联
                  </button>
                  <button
                    title="在输出位置下方创建支路，再放置线圈"
                    onClick={() =>
                      place(
                        "branch",
                        bounds({
                          ...sel,
                          c: outputColumn(
                            selectedNet,
                            sel.r,
                            sel.c,
                            prefs.align,
                          ),
                        }),
                      )
                    }
                  >
                    <BranchPreview output rail={prefs.rail} />
                    并联输出
                  </button>
                </div>
                <h3>元件与选区</h3>
                <div className="elementChoices">
                  <button onClick={() => edit(sel)} disabled={!single}>
                    <Pencil />
                    {occupied(current ?? null) ? "编辑元件" : "插入元件"}
                  </button>
                  <button onClick={() => open("选择指令")}>
                    <Replace />
                    替换指令
                  </button>
                  <button
                    onClick={duplicate}
                    disabled={!single || !occupied(current ?? null)}
                  >
                    <CopyPlus />
                    快速复制
                  </button>
                </div>
                <div className="selectionRow">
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
                  <button className="danger" onClick={() => place("erase")}>
                    <Trash2 />
                    删除
                  </button>
                </div>
                <h3>行与列</h3>
                <div className="selectionRow">
                  <button
                    onClick={() => resize("行")}
                    disabled={selectedNet.rows.length >= 60}
                  >
                    <Rows3 />
                    下方插行
                  </button>
                  <button
                    onClick={() => resize("列")}
                    disabled={selectedNet.rows[0].length >= 40}
                  >
                    <Columns3 />
                    左侧插列
                  </button>
                  <button
                    className="danger"
                    onClick={() => resize("行", true)}
                    disabled={selectedNet.rows.length <= 1}
                  >
                    <Minus />
                    删除行
                  </button>
                  <button
                    className="danger"
                    onClick={() => resize("列", true)}
                    disabled={selectedNet.rows[0].length <= 2}
                  >
                    <Minus />
                    删除列
                  </button>
                </div>
                {(hasLinks || removable.length > 0) && (
                  <>
                    <h3>移除接线</h3>
                    <div className="removeChoices">
                      {removable.map(({ above, span }) => {
                        return (
                          <button
                            className="danger"
                            key={String(above)}
                            onClick={() =>
                              change((q) =>
                                removeBranch(
                                  q.nets[sel.i],
                                  sel.r,
                                  sel.c,
                                  above,
                                ),
                              )
                            }
                          >
                            <BranchPreview above={above} remove />
                            <span>
                              删除{above ? "上" : "下"}支路
                              <small>
                                第 {sel.r + 1} 行 · {span.end - span.start} 格
                              </small>
                            </span>
                          </button>
                        );
                      })}
                      {hasLinks && (
                        <button
                          className="danger"
                          onClick={() =>
                            change((q) => {
                              const a = q.nets[sel.i];
                              a.links = a.links.map((xs, y) =>
                                y >= sel.r - 1 && y <= sel.endR
                                  ? xs.filter(
                                      (x) => x < sel.c || x > sel.endC + 1,
                                    )
                                  : xs,
                              );
                            }, sel)
                          }
                        >
                          <Unplug />
                          移除选区竖线
                        </button>
                      )}
                    </div>
                  </>
                )}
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
            {modal === "功能块属性" && sel && draft.lanes && (
              <BlockForm
                key={draft.type}
                item={draft}
                net={p.nets[sel.i]}
                pos={sel}
                focus={pinFocus}
                recent={recent}
                symbols={symbols}
                onSave={saveBlock}
                onClose={close}
              />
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
                      .filter((t) => !instruction(t))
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
                    inputMode={
                      ["NO", "NC", "OUT", "S", "R"].includes(draft.type)
                        ? "none"
                        : "text"
                    }
                    list="known"
                    maxLength={40}
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    value={draft.addr}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        addr:
                          draft.type === "BLOCK"
                            ? e.target.value
                            : e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="例如 I0.0、Q0.0、T37"
                  />
                </label>
                <datalist id="known">
                  {Array.from(symbols.keys()).map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </datalist>
                {draftIssue && (
                  <small role="alert">{draftIssue}，仍可保存草稿</small>
                )}
                {["NO", "NC", "OUT", "S", "R"].includes(draft.type) && (
                  <AddressPad
                    target={() => addr.current}
                    kind="BOOL"
                    write={coil(draft.type)}
                    recent={recent}
                    symbols={symbols}
                    apply={(value, picked) =>
                      setDraft({
                        ...draft,
                        addr: value,
                        label: picked
                          ? symbols.get(canonical(value)) || ""
                          : draft.label,
                      })
                    }
                  />
                )}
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
                    placeholder={symbols.get(canonical(draft.addr)) || "可选"}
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
                  <button type="button" onClick={() => savePart(false)}>
                    留在本格
                  </button>
                  <button className="primary">保存并下一格</button>
                </div>
              </form>
            )}
            {modal === "使用帮助" && (
              <>
                <h4>LadderPad · 梯形图画板 v{version}</h4>
                <RefreshApp saved={saved} />
                <p>
                  点击顶部工程名可新建、重命名或导入。工程保存在当前浏览器，请用
                  JSON 备份。
                </p>
                <p>
                  选中格子，再点指令库插入或替换。先点指令可连续放置，按 V
                  或点选择箭头退出。双击修改，右键或长按管理行列。
                </p>
                <p>
                  选中一个或多个格子，点并联图标即可在下方添加支路。也可在同一行的两个接线点之间拖动。竖线工具切换右侧连接，删除中间元件恢复导线，删除末端元件清理尾线。
                </p>
                <p>
                  单指平移，双指缩放。拖动空格或使用框选工具选择多个格子。默认按选中位置紧凑绘制，显示设置可开启靠右及右母线。
                </p>
                <p>
                  单击地址直接输入，双击元件编辑属性。已有元件前插入会腾出位置，选区菜单可以替换。拖动支路竖线中段可调整端点。长按后拖动可移动元件，长按松开进入菜单。
                </p>
                <h4>地址与符号表</h4>
                <p>
                  在指令库底部点「符号表」或按 Ctrl / ⌘ +
                  K。点选地址可改名、全局替换或查看交叉引用。点击引用定位到画布，金色边框标出相同地址。
                </p>
                <h4>功能块接线</h4>
                <p>
                  点击引脚可编辑参数。BOOL
                  地址将写入旁边的触点或线圈；需串并联时点接线按钮，在对应行添加元件。空参数以问号保留。数据引脚使用常数或地址，输出需要可写地址。
                </p>
                <h4>键盘操作</h4>
                <p>
                  Tab / Shift + Tab 前后移动 · 空格拖动平移
                  <br />
                  Ctrl / ⌘ + 滚轮缩放 · D 配合 Ctrl / ⌘ 复制元件
                  <br />
                  Ctrl / ⌘ + Enter 新建网络 · 显示设置中可开启 F4–F8
                </p>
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
        <Sheet p={p} rail={prefs.rail} />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js");
