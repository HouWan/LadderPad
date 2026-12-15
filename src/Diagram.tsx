import { canonical } from "./symbols";
import { BlockShape, pitch } from "./Block";
import { defaults, coil, type Settings } from "./editing";
import { depth, blockAt, type Network, type Part } from "./model";
export const ink = "#253750",
  blue = "#2160d9";
export function Glyph({
  type: t,
  small = false,
}: {
  type: string;
  small?: boolean;
}) {
  const isCoil = coil(t);
  const contact = ["NO", "NC", "P", "N"].includes(t);
  const gap = isCoil ? 14 : contact ? 9 : small ? 21 : 36;
  return (
    <g
      stroke="currentColor"
      strokeWidth={small ? 2 : 2.5}
      fill="none"
      strokeLinecap="round"
    >
      {t === "wire" ? (
        <path d="M-22 0H22" />
      ) : t === "down" ? (
        <path d="M0 -14V14" />
      ) : t === "branch" ? (
        <path d="M-21 -8H21M-13 -8V9H13V-8" />
      ) : (
        <>
          {small && <path d={`M-23 0H${-gap} M${gap} 0H23`} />}
          {isCoil ? (
            <path d="M-8 -14 Q-20 0 -8 14 M8 -14 Q20 0 8 14" />
          ) : contact ? (
            <path d="M-9 -14V14 M9 -14V14" />
          ) : (
            <rect x={-gap} y="-14" width={gap * 2} height="28" rx="2" />
          )}
          {t === "NC" ? (
            <path d="M-15 14L15 -14" />
          ) : (
            !["OUT", "NO"].includes(t) && (
              <text
                y="5"
                fill="currentColor"
                stroke="none"
                fontSize={small ? 12 : 14}
                fontWeight="600"
                textAnchor="middle"
              >
                {t === "BLOCK" ? "FB" : t}
              </text>
            )
          )}
        </>
      )}
    </g>
  );
}
export type Pos = { i: number; r: number; c: number };
export type Range = Pos & { endR: number; endC: number };
export function bounds(a: Pos, b: Pos = a): Range {
  return {
    i: a.i,
    r: Math.min(a.r, b.r),
    c: Math.min(a.c, b.c),
    endR: Math.max(a.r, b.r),
    endC: Math.max(a.c, b.c),
  };
}
export const height = (n: Network) => pitch * n.rows.length + 30;
// Parallel outputs share a closing edge in the model. Hide it only when
// the whole vertical run ends at coils and has no outgoing connections.
function visibleLinks(n: Network) {
  const links = n.links.map((xs) => new Set(xs));
  for (const [r, xs] of n.links.entries()) {
    for (const x of xs) {
      if (x === 0 || n.links[r - 1]?.includes(x)) continue;
      let end = r;
      while (n.links[end]?.includes(x)) end++;
      const outputs = n.rows
        .slice(r, end + 1)
        .every(
          (row, j) =>
            coil(row[x - 1]?.type ?? "") && !row[x] && !blockAt(n, r + j, x),
        );
      if (outputs) {
        for (let y = r; y < end; y++) links[y].delete(x);
      }
    }
  }
  return links;
}

function Element({
  p,
  w,
  options: o,
  indicator,
  right,
}: {
  p: Part;
  w: number;
  options: Settings;
  indicator: boolean;
  right: number | null;
}) {
  const gap = coil(p.type)
    ? 14
    : ["NO", "NC", "P", "N"].includes(p.type)
      ? 9
      : 36;
  const addressWidth = w - (indicator ? 36 : 8);
  const caption = o.label ? p.label : "";
  const note = o.note ? p.note : "";
  return (
    <g>
      <path
        d={
          `M${-w / 2} 0H${-gap}` + (right === null ? "" : `M${gap} 0H${right}`)
        }
        pointerEvents="none"
        stroke={ink}
        strokeWidth="2.2"
      />
      <Glyph type={p.type} />
      <text
        y="-25"
        fill={blue}
        fontSize={o.font}
        fontFamily="Menlo,Consolas,monospace"
        fontWeight="600"
        {...(p.addr.length * o.font * 0.63 > addressWidth
          ? { textLength: addressWidth, lengthAdjust: "spacingAndGlyphs" }
          : {})}
      >
        {o.address &&
          (p.addr ||
            (["P", "N", "NOT", "NOP", "RET"].includes(p.type) ? "" : "???"))}
      </text>
      <text
        y="34"
        fill="#63748b"
        fontSize={o.font - 3}
        {...(caption.length * (o.font - 3) > w - 6
          ? { textLength: w - 6, lengthAdjust: "spacingAndGlyphs" }
          : {})}
      >
        {caption}
      </text>
      {note && (
        <text
          y={caption ? 50 : 34}
          fill="#74849c"
          fontSize={o.font - 4}
          {...(note.length * (o.font - 4) > w - 6
            ? { textLength: w - 6, lengthAdjust: "spacingAndGlyphs" }
            : {})}
        >
          {note}
        </text>
      )}
      <title>{[p.addr, p.label, p.note].filter(Boolean).join(" · ")}</title>
    </g>
  );
}
export function Diagram({
  n,
  i,
  width,
  live,
  controls,
  preview,
  matches,
  selection,
  cellWidth,
  grid = true,
  editing = true,
  options = defaults,
  inline,
  onCommit,
}: {
  n: Network;
  i: number;
  width: number;
  live?: { bits: Map<string, boolean>; lit: Set<Part>; links: Set<string> };
  controls?: (a: string) => React.DOMAttributes<Element>;
  preview?: Pos & { mode: string; rows: number };
  matches?: Set<Part>;
  selection?: Range;
  cellWidth?: number;
  grid?: boolean;
  editing?: boolean;
  options?: Settings;
  inline?: Pos;
  onCommit?: (value: string) => void;
}) {
  const h = height(n),
    cols = n.rows[0].length,
    w = cellWidth ?? (width - 80) / cols;
  const links = visibleLinks(n);
  function rightEnd(r: number, c: number, type: string) {
    if (
      !coil(type) ||
      n.rows[r][c + 1] ||
      blockAt(n, r, c + 1) ||
      links[r].has(c + 1) ||
      links[r - 1]?.has(c + 1)
    )
      return w / 2;
    if (
      !options.rail ||
      n.rows[r].slice(c + 1).some((cell, j) => cell || blockAt(n, r, c + 1 + j))
    )
      return null;
    // Do not bridge an isolated junction further down the row.
    if ([...links[r], ...(links[r - 1] ?? [])].some((x) => x > c)) return null;
    return (cols - c - 0.5) * w;
  }
  const offsets = [0];
  for (let r = 1; r <= n.rows.length; r++) offsets.push(r * pitch);
  return (
    <svg
      data-net={i}
      viewBox={`0 0 ${width} ${h}`}
      width="100%"
      style={{ display: "block", color: ink }}
      textAnchor="middle"
      fontFamily="system-ui,sans-serif"
    >
      {grid && (
        <>
          <defs>
            <pattern
              id={"grid" + i}
              width={options.gridSize}
              height={options.gridSize}
              x="40"
              y="15"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.2" cy="1.2" r="1" fill="#dce4ee" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={"url(#grid" + i + ")"} />
        </>
      )}
      <g transform="translate(40,15)">
        {selection?.i === i && (
          <rect
            x={selection.c * w + 1}
            y={offsets[selection.r] + 1}
            width={(selection.endC - selection.c + 1) * w - 2}
            height={offsets[selection.endR + 1] - offsets[selection.r] - 2}
            rx="5"
            fill="#eaf2ff"
            stroke="#3981ff"
            strokeWidth="2"
          />
        )}
        <path
          d={
            `M0 2V${h - 32}` + (options.rail ? `M${cols * w} 2V${h - 32}` : "")
          }
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
        />
        {n.rows.map((row, r) => (
          <g key={r} transform={`translate(0,${52 + offsets[r]})`}>
            {row.map((p, c) => (
              <g
                className={p && live?.lit.has(p) ? "simLive" : undefined}
                {...(controls && p && ["NO", "NC"].includes(p.type)
                  ? controls(canonical(p.addr))
                  : {})}
                key={c}
                transform={`translate(${w * (c + 0.5)},0)`}
              >
                {live && p && (
                  <rect
                    x={-w / 2}
                    y={-51}
                    width={w}
                    height={102}
                    fill="transparent"
                  />
                )}
                {p &&
                  (p.type === "wire" ? (
                    <path
                      d={`M${-w / 2} 0h${w}`}
                      stroke={ink}
                      strokeWidth="2.2"
                    />
                  ) : p.lanes ? null : (
                    <Element
                      p={p}
                      w={w}
                      options={options}
                      indicator={!!live}
                      right={rightEnd(r, c, p.type)}
                    />
                  ))}
                {live &&
                  p &&
                  p.addr &&
                  !p.lanes &&
                  (coil(p.type) || ["NO", "NC"].includes(p.type)) && (
                    <BitDot
                      addr={p.addr}
                      bits={live.bits}
                      x={
                        -Math.min(
                          w / 2 - 9,
                          p.addr.length * options.font * 0.315 + 10,
                        )
                      }
                      y={-31}
                    />
                  )}
                {editing && (
                  <rect
                    className="cell"
                    x={-w / 2}
                    y="-52"
                    width={w}
                    height={offsets[r + 1] - offsets[r]}
                    fill="transparent"
                    data-pos={[i, r, c].join(",")}
                  />
                )}
                {editing &&
                  options.address &&
                  p &&
                  !p.lanes &&
                  p.type !== "wire" &&
                  (inline?.i === i && inline.r === r && inline.c === c ? (
                    <foreignObject x={-w / 2} y="-52" width={w} height="36">
                      <input
                        className="inlineAddr"
                        autoFocus
                        defaultValue={p.addr}
                        placeholder="地址"
                        maxLength={40}
                        onFocus={(e) => e.target.select()}
                        onPointerDown={(e) => e.stopPropagation()}
                        onBlur={(e) => onCommit?.(e.currentTarget.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") e.currentTarget.blur();
                          if (e.key === "Escape") {
                            e.currentTarget.value = p.addr;
                            e.currentTarget.blur();
                          }
                        }}
                      />
                    </foreignObject>
                  ) : (
                    <rect
                      className="addrHit"
                      data-pos={[i, r, c].join(",")}
                      fill="transparent"
                      x={-w / 2 + 3}
                      y="-50"
                      width={w - 6}
                      height="32"
                    />
                  ))}
              </g>
            ))}
            {[...links[r]].map((x) => (
              <g
                className={
                  live?.links.has([i, r, x].join()) ? "simLive" : undefined
                }
                key={x}
                transform={`translate(${w * x},0)`}
                pointerEvents="none"
              >
                <path
                  d={`M0 0V${offsets[r + 1] - offsets[r]}`}
                  stroke={ink}
                  strokeWidth="2.4"
                />
                <circle r="4.3" fill={ink} />
                <circle cy={offsets[r + 1] - offsets[r]} r="4.3" fill={ink} />
              </g>
            ))}
            {editing &&
              Array.from({ length: cols + 1 }, (_, x) => (
                <circle
                  key={x}
                  cx={x * w}
                  r="16"
                  className="node"
                  fill="transparent"
                  data-node={[i, r, x].join(",")}
                />
              ))}
          </g>
        ))}
        {editing &&
          links.flatMap((xs, r) =>
            [...xs].map((x) => (
              <rect
                key={[r, x].join(",")}
                data-link={[i, r, x].join(",")}
                data-pos={[i, r, Math.max(0, x - 1)].join(",")}
                className="linkHit"
                x={x * w - 15}
                y={(offsets[r] + offsets[r + 1]) / 2 + 22}
                width="30"
                height="60"
                rx="8"
                fill="transparent"
              >
                <title>横向拖动调整支路</title>
              </rect>
            )),
          )}
        {n.rows.map((row, r) =>
          row.map(
            (cell, c) =>
              cell?.lanes && (
                <g
                  className={live?.lit.has(cell) ? "simActiveBlock" : undefined}
                  key={r + "-" + c}
                  transform={`translate(${w * (c + 0.5)},${52 + offsets[r]})`}
                >
                  <BlockShape
                    p={cell}
                    w={w}
                    pos={{ i, r, c }}
                    editing={editing}
                    address={options.address}
                    label={options.label}
                    note={options.note}
                  />
                  {live && cell.addr && (
                    <BitDot
                      addr={cell.addr}
                      bits={live.bits}
                      x={-w / 2 + 12}
                      y={-43}
                    />
                  )}
                </g>
              ),
          ),
        )}
        {editing &&
          !!matches?.size &&
          n.rows.map((row, r) =>
            row.map(
              (cell, c) =>
                cell &&
                matches.has(cell) && (
                  <rect
                    key={r + "-" + c}
                    className="addressMatch"
                    pointerEvents="none"
                    x={w * c + 5}
                    y={offsets[r] + 5}
                    width={w - 10}
                    height={pitch * depth(cell) - 10}
                    rx={5}
                    stroke="#d18a12"
                    strokeWidth={2}
                    fill="#fbbf2415"
                  />
                ),
            ),
          )}
        {preview?.i === i && (
          <rect
            className={"dropPreview " + preview.mode}
            pointerEvents="none"
            x={preview.c * w + 4}
            y={offsets[preview.r] + 4}
            width={w - 8}
            height={
              pitch * Math.min(preview.rows, n.rows.length - preview.r) - 8
            }
            rx={6}
          />
        )}
      </g>
    </svg>
  );
}

function BitDot({
  addr,
  bits,
  x,
  y,
}: {
  addr: string;
  bits: Map<string, boolean>;
  x: number;
  y: number;
}) {
  const on = bits.get(canonical(addr)) ?? false;
  return (
    <circle
      className="bitDot"
      data-state={on ? "ON" : "OFF"}
      cx={x}
      cy={y}
      r={5}
      stroke="white"
      strokeWidth={1.5}
      fill={on ? "#059669" : "#a7b4c7"}
    >
      <title>
        {addr} · {on ? "ON" : "OFF"}
      </title>
    </circle>
  );
}
