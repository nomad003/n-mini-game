import "./style.css";
import { Game } from "./game";

const boot = document.querySelector<HTMLElement>("#boot");
const bootMsg = document.querySelector<HTMLElement>("#boot-msg");

function failBoot(text: string): void {
  boot?.classList.add("failed");
  boot?.classList.remove("hidden");
  if (bootMsg) bootMsg.textContent = text;
}

try {
  const app = document.querySelector<HTMLElement>("#app");
  if (!app) throw new Error("找不到游戏容器");
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  if (!gl) throw new Error("no-webgl");
  new Game(app);
  boot?.classList.add("hidden");
} catch {
  failBoot("画面启动失败。请用手机或电脑上的 Chrome，打开硬件加速后再刷新。");
}

window.addEventListener("error", () => {
  if (!boot?.classList.contains("hidden")) return;
  failBoot("游戏中断了。请刷新页面再开一局。");
});
