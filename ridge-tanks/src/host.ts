import { Game } from "./game";
import { hostLog } from "./platform";

declare global {
  interface Window {
    run?: (mode?: string) => Promise<void>;
    __ridgeErrorHook?: boolean;
  }
}

let calls = 0;

function failBoot(text: string): void {
  const boot = document.querySelector<HTMLElement>("#boot");
  const bootMsg = document.querySelector<HTMLElement>("#boot-msg");
  boot?.classList.add("failed");
  boot?.classList.remove("hidden");
  if (bootMsg) bootMsg.textContent = text;
  hostLog(text);
}

function hideBoot(): void {
  document.querySelector("#boot")?.classList.add("hidden");
}

export function installHost(app: HTMLElement): void {
  let current: Game | null = null;
  let chain: Promise<void> = Promise.resolve();
  const run = (mode?: string) => {
    calls += 1;
    void mode;
    const job = chain.then(() => {
      const prev = current;
      current = null;
      prev?.dispose();
      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
      if (!gl) {
        failBoot("画面启动失败。请用手机或电脑上的 Chrome，打开硬件加速后再刷新。");
        return;
      }
      try {
        current = new Game(app);
        hideBoot();
      } catch (err) {
        hostLog(err);
        failBoot("画面启动失败。请用手机或电脑上的 Chrome，打开硬件加速后再刷新。");
      }
    });
    chain = job.then(() => undefined, () => undefined);
    return job;
  };
  window.run = run;
  if (!window.__ridgeErrorHook) {
    window.__ridgeErrorHook = true;
    window.addEventListener("error", (event) => {
      hostLog(event.message);
      const boot = document.querySelector("#boot");
      if (!boot?.classList.contains("hidden")) return;
      failBoot("游戏中断了。请刷新页面再开一局。");
    });
  }
}

/** Start on our own only when the host has not already called `run`. */
export function scheduleAutoStart(): void {
  queueMicrotask(() => {
    if (calls === 0) void window.run?.("play");
  });
}
