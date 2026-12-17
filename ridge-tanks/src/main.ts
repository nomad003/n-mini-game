import "./style.css";
import { installHost, scheduleAutoStart } from "./host";

const boot = document.querySelector<HTMLElement>("#boot");
const bootMsg = document.querySelector<HTMLElement>("#boot-msg");
const app = document.querySelector<HTMLElement>("#app");

if (!app) {
  boot?.classList.add("failed");
  boot?.classList.remove("hidden");
  if (bootMsg) bootMsg.textContent = "画面启动失败。请用手机或电脑上的 Chrome，打开硬件加速后再刷新。";
} else {
  installHost(app);
  scheduleAutoStart();
}
