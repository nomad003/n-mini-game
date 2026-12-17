import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "dist");
mkdirSync(outDir, { recursive: true });

const threeGlobal = {
  name: "three-global",
  setup(build) {
    build.onResolve({ filter: /^three$/ }, () => ({ path: "three", namespace: "three-global" }));
    build.onLoad({ filter: /.*/, namespace: "three-global" }, () => ({
      contents: "module.exports = globalThis.THREE;",
      loader: "js",
    }));
    build.onResolve({ filter: /(?:^|\/)net$/ }, (args) => {
      if (!args.importer.includes(`${root}/src/`)) return null;
      return { path: resolve(root, "src/net.offline.ts") };
    });
    build.onResolve({ filter: /(?:^|\/)flags$/ }, (args) => {
      if (!args.importer.includes(`${root}/src/`)) return null;
      return { path: resolve(root, "src/flags.astrocade.ts") };
    });
  },
};

const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["src/astrocade.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "none",
  write: false,
  plugins: [threeGlobal],
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
if (js.includes("trystero") || js.includes("nostr")) {
  throw new Error("Astrocade bundle still mentions the multiplayer stack");
}
if (!js.includes("globalThis.THREE") && !js.includes("globalThis.THREE".replace(".", ""))) {
  // minifier keeps globalThis.THREE from the plugin module
}
if (!js.includes("THREE")) throw new Error("bundle lost the THREE global");

const css = readFileSync(resolve(root, "src/style.css"), "utf8");
const config = {
  enemyCount: 1,
  playerHp: 1,
  reload: 1,
  moveSpeed: 1,
};
writeFileSync(resolve(outDir, "astrocade-config.json"), `${JSON.stringify(config, null, 2)}\n`);

const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <title>脊线坦克</title>
    <style>
      html, body { margin: 0; height: 100%; background: #b7e7fb; touch-action: none; }
      #boot { position: fixed; inset: 0; display: grid; place-content: center; gap: 8px; text-align: center; background: #b7e7fb; color: #243044; font-family: "Segoe UI", "PingFang SC", "Noto Sans SC", sans-serif; z-index: 20; }
      #boot.hidden { display: none; }
      #boot h1 { margin: 0; font-size: 64px; }
      #boot p { margin: 0; font-weight: 700; }
      #boot.failed { background: #243044; color: #fff; }
      ${css}
    </style>
  </head>
  <body>
    <div id="boot">
      <p>原创</p>
      <h1>脊线坦克</h1>
      <p id="boot-msg">正在启动…</p>
    </div>
    <div id="app"></div>
    <script type="text/plain" id="ridge-bundle">${js}</script>
    <script type="module">
      try {
        if (!window.THREE) {
          window.THREE = await import("https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js");
        }
        const code = document.getElementById("ridge-bundle").textContent;
        const blob = new Blob([code], { type: "text/javascript" });
        await import(URL.createObjectURL(blob));
      } catch (err) {
        const boot = document.querySelector("#boot");
        const msg = document.querySelector("#boot-msg");
        boot?.classList.add("failed");
        boot?.classList.remove("hidden");
        if (msg) msg.textContent = "画面启动失败。请检查网络后再刷新。";
        console.error(err);
      }
    </script>
  </body>
</html>
`;
const htmlPath = resolve(outDir, "astrocade.html");
writeFileSync(htmlPath, html);
const bytes = Buffer.byteLength(html);
console.log(`dist/astrocade.html ${bytes} bytes (${(bytes / 1024).toFixed(1)} KiB)`);
