import { Diagram, height, ink } from "./Diagram";
import type { Project } from "./model";
import LZ from "lz-string";
export function shareLink(p: Project) {
  return (
    location.href.split("#")[0] +
    "#p=" +
    LZ.compressToEncodedURIComponent(JSON.stringify(p))
  );
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function Sheet({ p }: { p: Project }) {
  const width = Math.max(
    1080,
    ...p.nets.map((n) => n.rows[0].length * 120 + 80),
  );
  let y = 66;
  const body = p.nets.map((n, i) => {
    const top = y;
    y += height(n) + 78;
    return (
      <g key={i} transform={`translate(0,${top})`}>
        <text x="40" y="25" fontSize="18" fontWeight="600">
          Network {i + 1}　{n.title}
        </text>
        <text x="40" y="48" fontSize="14">
          {n.note}
        </text>
        <svg y="54" height={height(n)} width={width}>
          <Diagram n={n} i={i} width={width} editing={false} grid={false} />
        </svg>
      </g>
    );
  });
  return (
    <svg
      id="sheet"
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={y}
      viewBox={`0 0 ${width} ${y}`}
      fontFamily="system-ui,sans-serif"
      fill={ink}
    >
      <rect width="100%" height="100%" fill="white" />
      <text x="40" y="43" fontWeight="bold" fontSize="25">
        {p.name}
      </text>
      {body}
    </svg>
  );
}
export async function exportFile(p: Project, format: string) {
  if (format === "json")
    return download(
      new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
      p.name + ".json",
    );
  if (format === "pdf") return window.print();
  const svg = document.querySelector<SVGSVGElement>("#sheet")!;
  const file = new Blob([new XMLSerializer().serializeToString(svg)], {
    type: "image/svg+xml;charset=utf-8",
  });
  if (format === "svg") return download(file, p.name + ".svg");
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      2,
      16000 / img.height,
      Math.sqrt(16000000 / (img.width * img.height)),
    );
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve),
    );
    if (!png) throw Error();
    download(png, p.name + ".png");
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
