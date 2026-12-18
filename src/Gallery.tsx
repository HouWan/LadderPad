import { useMemo, useState, useRef, useLayoutEffect } from "react";
import { ChevronRight, ArrowLeft, FolderOpen } from "lucide-react";
import { lessons, createExample, categories } from "./examples";
import type { Project } from "./model";

export function Gallery({
  align,
  choose,
}: {
  align: boolean;
  choose: (p: Project) => void;
}) {
  const [group, setGroup] = useState("");
  const [selected, select] = useState("");
  const cards = useMemo(
    () =>
      lessons.map((item) => ({ item, project: createExample(item, align) })),
    [align],
  );
  const current = cards.find((c) => c.item.id === selected);
  const list = cards.filter((c) => c.item.id.startsWith(group));
  const previous = useRef({ id: "", top: 0 });
  useLayoutEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>("dialog.gallery");
    if (!dialog) return;
    if (selected) {
      dialog.scrollTop = 0;
      dialog
        .querySelector<HTMLButtonElement>(".lesson > button")
        ?.focus({ preventScroll: true });
    } else if (previous.current.id) {
      const {top} = previous.current;
      dialog
        .querySelector<HTMLButtonElement>(
          `[data-lesson="${previous.current.id}"]`,
        )
        ?.focus({ preventScroll: true });
      const frame = requestAnimationFrame(() => {
        dialog.scrollTop = top;
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [selected]);
  if (current) {
    const { item, project } = current;
    return (
      <div className="lesson">
        <button onClick={() => select("")}>
          <ArrowLeft />
          返回案例库
        </button>
        <small>
          {item.id} · {categories[item.id[0]]} · 难度 {item.level}/5 ·{" "}
          {project.nets.length} 个 Network
        </small>
        <h2>{item.name}</h2>
        <p>{item.goal}</p>
        <div className="practice">
          <b>模拟步骤与预期结果</b>
          <p>{item.steps}</p>
          <small>
            打开后点击「模拟」。按钮可用点动，限位和液位等外部信号需手动切换。
          </small>
        </div>
        <button className="primary" onClick={() => choose(project)}>
          <FolderOpen />
          打开示例副本
        </button>
        <h4>输入、输出与数据地址</h4>
        <div className="lessonIO">
          {project.symbols
            ?.filter((s) => /^(I|Q|V|SM)/.test(s.addr))
            .map((s) => (
              <div key={s.addr}>
                <code>{s.addr}</code>
                {s.name}
              </div>
            ))}
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="lessonTabs">
        {[["", "全部"], ...Object.entries(categories)].map(([id, label]) => (
          <button
            key={id}
            aria-pressed={group === id}
            onClick={() => setGroup(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="lessonCount">
        共 {list.length} 个案例 · 选择案例查看模拟步骤和地址分配
      </p>
      <div className="lessonGrid">
        {list.map(({ item, project }) => (
          <button
            className="lessonCard"
            key={item.id}
            data-lesson={item.id}
            onClick={(event) => {
              previous.current = {
                id: item.id,
                top: event.currentTarget.closest("dialog")?.scrollTop ?? 0,
              };
              select(item.id);
            }}
          >
            <small>
              {item.id} · {categories[item.id[0]]}
              <span aria-label={"难度 " + item.level + " 星"}>
                {"★".repeat(item.level)}
                <em>{"★".repeat(5 - item.level)}</em>
              </span>
            </small>
            <strong>{item.name}</strong>
            <span>{item.goal}</span>
            <div>
              {item.tags.split(" ").map((t) => (
                <code key={t}>{t}</code>
              ))}
            </div>
            <small>
              {project.nets.length} 个 Network <ChevronRight />
            </small>
          </button>
        ))}
      </div>
    </>
  );
}
