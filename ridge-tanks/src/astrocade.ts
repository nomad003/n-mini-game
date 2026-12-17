import { installHost, scheduleAutoStart } from "./host";

const app = document.querySelector<HTMLElement>("#app") ?? document.body.appendChild(document.createElement("div"));
if (!app.id) app.id = "app";
installHost(app);
scheduleAutoStart();
