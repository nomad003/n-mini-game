# n-mini-game

浏览器小游戏 / 网页小应用合集。

## 项目

- [`ridge-tanks/`](ridge-tanks/) — 脊线坦克：Three.js / Vite / TypeScript 编写的坦克对战网页游戏，支持单人练习和最多 8 人联机。

  ```bash
  cd ridge-tanks
  npm install && npm run dev
  ```

  然后打开终端里显示的本地地址（一般是 http://127.0.0.1:5173）。

  Astrocade 单文件版本：`npm run build:astrocade`，输出 `dist/astrocade.html` 和 `dist/astrocade-config.json`。

- [`electronic-pet/`](electronic-pet/) — 电子宠物：纯前端 HTML/CSS/JS 网页应用，支持上传照片/视频作为宠物形象，可以点它做动作（待机、吃饭、玩耍、睡觉、跳跃、打招呼）并给它搭配帽子、眼镜、围巾、衣服和场景。

  ```bash
  cd electronic-pet
  python3 -m http.server 4173
  ```

  然后打开 http://localhost:4173。
