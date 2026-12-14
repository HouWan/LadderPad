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
export const height = (n: Network) => n.rows.length * 104 + 30;
function Element({ p, w }: { p: Part; w: number }) {
  const gap = ["OUT", "S", "R"].includes(p.type)
    ? 14
    : ["NO", "NC", "P", "N"].includes(p.type)
      ? 9
      : 36;
  const caption = p.label || p.note;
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
        fontSize="16"
        fontFamily="Menlo,Consolas,monospace"
        fontWeight="600"
        {...(p.addr.length * 10 > w - 8
          ? { textLength: w - 8, lengthAdjust: "spacingAndGlyphs" }
          : {})}
      >
        {p.addr ||
          (["P", "N", "NOT", "NOP", "RET"].includes(p.type) ? "" : "???")}
      </text>
      <text
        y="34"
        fill="#63748b"
        fontSize="13"
        {...(caption.length * 13 > w - 6
          ? { textLength: w - 6, lengthAdjust: "spacingAndGlyphs" }
          : {})}
      >
        {caption}
      </text>
      <title>{[p.addr, p.label, p.note].filter(Boolean).join(" · ")}</title>
    </g>
  );
}
export function Diagram({
  n,
  i,
  width,
  selection,
  grid = true,
  editing = true,
}: {
  n: Network;
  i: number;
  width: number;
  selection?: Range;
  grid?: boolean;
  editing?: boolean;
}) {
  const h = height(n),
    cols = n.rows[0].length,
    w = (width - 80) / cols;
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
              width={w / 5}
              height="20.8"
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
            y={selection.r * 104 + 1}
            width={(selection.endC - selection.c + 1) * w - 2}
            height={(selection.endR - selection.r + 1) * 104 - 2}
            rx="5"
            fill="#eaf2ff"
            stroke="#3981ff"
            strokeWidth="2"
          />
        )}
        <path
          d={`M0 2V${h - 32}M${cols * w} 2V${h - 32}`}
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
        />
        {n.rows.map((row, r) => (
          <g key={r} transform={`translate(0,${52 + r * 104})`}>
            {row.map((p, c) => (
              <g key={c} transform={`translate(${w * (c + 0.5)},0)`}>
                {p &&
                  (p.type === "wire" ? (
                    <path
                      d={`M${-w / 2} 0h${w}`}
                      stroke={ink}
                      strokeWidth="2.2"
                    />
                  ) : (
                    <Element p={p} w={w} />
                  ))}
                {editing && (
                  <rect
                    className="cell"
                    x={-w / 2}
                    y="-52"
                    width={w}
                    height="104"
                    fill="transparent"
                    data-pos={[i, r, c].join(",")}
                  />
                )}
              </g>
            ))}
            {n.links[r].map((x) => (
              <g
                key={x}
                transform={`translate(${w * x},0)`}
                pointerEvents="none"
              >
                <path d="M0 0V104" stroke={ink} strokeWidth="2.4" />
                <circle r="4.3" fill={ink} />
                <circle cy="104" r="4.3" fill={ink} />
              </g>
            ))}
            {editing &&
              Array.from({ length: cols + 1 }, (_, x) => (
                <circle
                  key={x}
                  cx={x * w}
                  r="10"
                  className="node"
                  fill="transparent"
                  data-node={[i, r, x].join(",")}
                />
              ))}
          </g>
        ))}
      </g>
    </svg>
  );
}
