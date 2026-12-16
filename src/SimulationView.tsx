import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

const min = 5;
const max = 240;
const clamp = (value: number) => Math.max(min, Math.min(max, Math.round(value)));

export function SimulationView({
  width,
  children,
}: {
  width: number;
  children: ReactNode;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const manual = useRef(false);

  // Read the actual bounds because the drawing is centered until it overflows.
  function scale(value: number, x?: number, y?: number) {
    const el = pane.current!, sheet = paper.current!;
    const area = el.getBoundingClientRect();
    const before = sheet.getBoundingClientRect();
    const dx = (x ?? area.left + el.clientWidth / 2) - before.left;
    const dy = (y ?? area.top + el.clientHeight / 2) - before.top;
    const next = clamp(value);
    manual.current = true;
    sheet.style.zoom = String(next / 100);
    const after = sheet.getBoundingClientRect();
    el.scrollBy(
      after.left - before.left + dx * (after.width / before.width - 1),
      after.top - before.top + dy * (after.height / before.height - 1),
    );
    setZoom(next);
  }

  function overview() {
    const el = pane.current!, sheet = paper.current!;
    const ratio = Math.min(
      (el.clientWidth - 20) / width,
      (el.clientHeight - 20) / sheet.offsetHeight,
    );
    let next = Math.min(125, Math.floor(100 * ratio));
    scale(next);
    // Fractional borders can round up on each Network at small scales.
    while (
      next > min &&
      (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
    ) {
      scale(--next);
    }
    el.scrollTo(0, 0);
  }

  useLayoutEffect(() => {
    const el = pane.current!, sheet = paper.current!;
    const current = () => Number(sheet.style.zoom || 1) * 100;
    const observer = new ResizeObserver(() => {
      if (manual.current) return;
      const fit = Math.floor(100 * (el.clientWidth - 20) / width);
      const initial = Math.min(125, Math.max(60, fit));
      sheet.style.zoom = String(initial / 100);
      setZoom(initial);
    });
    observer.observe(el);
    function wheel(e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      scale(current() * Math.exp(-e.deltaY * 0.003), e.clientX, e.clientY);
    }
    let start = 0, base = 100;
    function pinch(e: TouchEvent) {
      if (e.touches.length !== 2) {
        start = 0;
        return;
      }
      e.preventDefault();
      const [a, b] = Array.from(e.touches);
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (!start) {
        start = distance;
        base = current();
        return;
      }
      scale(
        (base * distance) / start,
        (a.clientX + b.clientX) / 2,
        (a.clientY + b.clientY) / 2,
      );
    }
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("touchstart", pinch, { passive: false });
    el.addEventListener("touchmove", pinch, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchstart", pinch);
      el.removeEventListener("touchmove", pinch);
    };
  }, [width]);

  return (
    <div className="simView">
      <div className="simTools">
        <div className="stateLegend">
          <span>地址 ON</span>
          <span>地址 OFF</span>
          <span>线路导通</span>
        </div>
        <div className="simZoom" role="group" aria-label="梯形图缩放">
          <button aria-label="缩小" disabled={zoom <= min} onClick={() => scale(zoom - 10)}>
            <Minus />
          </button>
          <button title="恢复 100%" onClick={() => scale(100)}>{zoom}%</button>
          <button aria-label="放大" disabled={zoom >= max} onClick={() => scale(zoom + 10)}>
            <Plus />
          </button>
          <button title="显示全部 Network" onClick={overview}>总览</button>
        </div>
      </div>
      <div className="simSheet" ref={pane}>
        <div ref={paper} className="simPaper" style={{ width }}>
          {children}
        </div>
      </div>
    </div>
  );
}
