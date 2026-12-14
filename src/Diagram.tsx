import { defaults, coil, type Settings } from "./editing";
import { type Network, type Part } from "./model";
export const ink = "#253750",
  blue = "#2160d9";
export function Glyph({
  type: t,
  small = false,
}: {
  type: string;
  small?: boolean;
}) {
  const coil = ["OUT", "S", "R"].includes(t);
  const contact = ["NO", "NC", "P", "N"].includes(t);
  const gap = coil ? 14 : contact ? 9 : small ? 21 : 36;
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
          {coil ? (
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
const timer = (type: string) => ["TON", "TONR", "TOF"].includes(type);
function rowSize(row: Network["rows"][number]) {
  if (row.some((p) => p?.type === "CTU")) return 210;
  return row.some((p) => p && timer(p.type)) ? 144 : 104;
}
export const height = (n: Network) =>
  30 + n.rows.reduce((total, row) => total + rowSize(row), 0);
function resetContact(n: Network, r: number, c: number) {
  return c === 1 && !n.links[r].includes(1) && n.rows[r][0]?.type !== "CTU";
}
function InputBlock({
  p,
  w,
  options: o,
  contact,
  through,
}: {
  p: Part;
  w: number;
  options: Settings;
  contact: boolean;
  through: boolean;
}) {
  const counter = p.type === "CTU";
  const pin = counter ? "PV" : "PT";
  const value =
    p.label.replace(counter ? /^PV\s*=\s*/i : /^PT\s*=\s*/i, "") || "?";
  const y = counter ? 117 : 49;
  const left = -w * 0.18,
    right = w * 0.45,
    mid = (left + right) / 2;
  const reset = p.reset || "?";
  const size = Math.min(o.font, 15);
  return (
    <g>
      <path
        d={
          `M${-w / 2} 0H${left} M${left - 13} ${y}H${left}` +
          (through ? `M${right} 0H${w / 2}` : "")
        }
        stroke={ink}
        strokeWidth="2.2"
      />
      <rect
        x={left}
        y="-32"
        width={right - left}
        height={y + 47}
        rx="3"
        fill="white"
        stroke={ink}
        strokeWidth="2"
      />
      <path d={`M${left} -10H${right}`} stroke={ink} />
      <g fontFamily="Menlo,monospace" fontSize={size} fill={ink}>
        {o.address && (
          <text x={mid} y="-39" fill={blue} fontWeight="600">
            {p.addr || "???"}
          </text>
        )}
        <text x={mid} y="-16" fontWeight="600">
          {p.type}
        </text>
        <g textAnchor="start">
          <text x={left + 7} y="6">
            {counter ? "CU" : "IN"}
          </text>
          {counter && (
            <text x={left + 7} y="81">
              R
            </text>
          )}
          <text x={left + 7} y={y + 5}>
            {pin}
          </text>
        </g>
        {o.label && (
          <text
            x={left - 17}
            y={y + 5}
            textAnchor="end"
            {...(value.length > 4
              ? { textLength: 42, lengthAdjust: "spacingAndGlyphs" }
              : {})}
          >
            {value}
          </text>
        )}
        {counter &&
          (contact ? (
            <g transform={`translate(${-w} 76)`}>
              <path
                d={`M${-w / 2} 0H-9 M9 0H${w + left}`}
                stroke={ink}
                strokeWidth="2.2"
              />
              <Glyph type="NO" />
              {o.address && (
                <text
                  y="-20"
                  fill={blue}
                  fontWeight="600"
                  {...(reset.length > 7
                    ? { textLength: w - 8, lengthAdjust: "spacingAndGlyphs" }
                    : {})}
                >
                  {reset}
                </text>
              )}
              {o.label && (
                <text y="32" fontSize="13" fill="#63748b">
                  复位
                </text>
              )}
            </g>
          ) : (
            <>
              <path
                d={`M${left - 10} 76H${left}`}
                stroke={ink}
                strokeWidth="2"
              />
              {o.address && (
                <text
                  textAnchor="end"
                  x={left - 12}
                  y="81"
                  {...(reset.length > 4
                    ? { textLength: 42, lengthAdjust: "spacingAndGlyphs" }
                    : {})}
                >
                  {reset}
                </text>
              )}
            </>
          ))}
      </g>
      {o.note && p.note && (
        <text
          x={mid}
          y={y + 33}
          fill="#63748b"
          fontSize="12"
          {...(p.note.length * 12 > w
            ? { textLength: w - 4, lengthAdjust: "spacingAndGlyphs" }
            : {})}
        >
          {p.note}
        </text>
      )}
    </g>
  );
}

function Element({
  p,
  w,
  options: o,
}: {
  p: Part;
  w: number;
  options: Settings;
}) {
  const gap = ["OUT", "S", "R"].includes(p.type)
    ? 14
    : ["NO", "NC", "P", "N"].includes(p.type)
      ? 9
      : 36;
  const caption = o.label ? p.label : "";
  const note = o.note ? p.note : "";
  return (
    <g>
      <path
        d={`M${-w / 2} 0H${-gap}M${gap} 0H${w / 2}`}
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
        {...(p.addr.length * o.font * 0.63 > w - 8
          ? { textLength: w - 8, lengthAdjust: "spacingAndGlyphs" }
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
  const offsets = [0];
  for (const row of n.rows) offsets.push(offsets.at(-1)! + rowSize(row));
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
              <g key={c} transform={`translate(${w * (c + 0.5)},0)`}>
                {p &&
                  (p.type === "wire" ? (
                    <path
                      d={`M${-w / 2} 0h${w}`}
                      stroke={ink}
                      strokeWidth="2.2"
                    />
                  ) : p.type === "CTU" || timer(p.type) ? (
                    <InputBlock
                      p={p}
                      w={w}
                      options={options}
                      contact={resetContact(n, r, c)}
                      through={
                        !!row[c + 1] ||
                        n.links[r].includes(c + 1) ||
                        !!n.links[r - 1]?.includes(c + 1)
                      }
                    />
                  ) : (
                    <Element p={p} w={w} options={options} />
                  ))}
                {options.rail &&
                  p &&
                  coil(p.type) &&
                  c < cols - 1 &&
                  row.slice(c + 1).every((x) => !x) &&
                  !n.links[r].some((x) => x > c) &&
                  !n.links[r - 1]?.some((x) => x > c) && (
                    <path
                      d={`M${w / 2} 0H${(cols - c - 0.5) * w}`}
                      stroke={ink}
                      strokeWidth="2.2"
                      pointerEvents="none"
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
                {editing && p?.type === "CTU" && (
                  <rect
                    className="resetHit"
                    data-pos={[i, r, c].join(",")}
                    x={resetContact(n, r, c) ? -1.5 * w : -w / 2}
                    y="55"
                    width={resetContact(n, r, c) ? w : w * 0.32}
                    height="45"
                    fill="transparent"
                  >
                    <title>编辑复位输入 R</title>
                  </rect>
                )}
              </g>
            ))}
            {n.links[r].map((x) => (
              <g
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
          n.links.flatMap((xs, r) =>
            xs.map((x) => (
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
      </g>
    </svg>
  );
}
