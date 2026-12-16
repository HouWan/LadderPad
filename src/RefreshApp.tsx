import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

async function prepareRefresh(signal: AbortSignal) {
  const registration = "serviceWorker" in navigator
    ? await navigator.serviceWorker.getRegistration("./")
    : undefined;
  if (!registration) {
    const response = await fetch("./", { cache: "reload", signal });
    if (!response.ok) throw new Error("无法加载首页");
    await response.text();
    return;
  }

  await registration.update();
  signal.throwIfAborted();
  const worker =
    registration.installing ?? registration.waiting ?? registration.active;
  if (!worker) throw new Error("应用未就绪");

  // 只有用户明确刷新时才激活等待中的版本。安装完成前不能刷新。
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      switch (worker.state) {
        case "installed":
          worker.postMessage("SKIP_WAITING");
          return;
        case "activated":
          resolve();
          break;
        case "redundant":
          reject(new Error("安装失败"));
          break;
        default:
          return;
      }
      worker.removeEventListener("statechange", check);
    };
    worker.addEventListener("statechange", check, { signal });
    check();
  });
}

export function RefreshApp({ saved }: { saved: boolean }) {
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  useEffect(() => {
    if (status !== "loading" || !saved) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(() => {
      controller.abort();
      setStatus("failed");
    }, 30000);
    prepareRefresh(signal).then(
      () => {
        if (!signal.aborted) window.location.reload();
      },
      () => {
        if (!signal.aborted) setStatus("failed");
      },
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [status, saved]);

  return (
    <>
      <button
        className="border"
        disabled={!saved || status === "loading"}
        onClick={() => setStatus("loading")}
      >
        <RefreshCw />
        {status === "loading" ? "正在获取最新版本…" : "刷新到最新版本"}
      </button>
      <p role="status">
        {!saved
          ? "工程保存失败，请先导出 JSON 备份。"
          : status === "failed"
            ? "暂时无法刷新，已保留当前页面。请联网后重试。"
            : "将联网重新加载画板，保留本机工程，清空撤销记录。"}
      </p>
    </>
  );
}
