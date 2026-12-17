import type { HitOutcome } from "./armor";
import { CLASS_ORDER, TANKS, type TankClassId, type TeamId } from "./defs";
import type { DriveStyle } from "./drive";
import { stickToAxes } from "./drive";
import { ASTROCADE } from "./flags";
import { currentTuning } from "./platform";
import { loadEnemyCount, readEnemyCount, saveEnemyCount } from "./practice";
import { OBSTACLES, isCoverDown, obstacleBounds } from "./terrain";

export type MatchResult = "win" | "loss" | "draw";

const MINI = 200;

type TouchZone = "stick" | "fire" | "zoom" | "pause" | "view" | "look" | "pass";

function hit(rect: DOMRect, x: number, y: number, slop: number): boolean {
  return x >= rect.left - slop && x <= rect.right + slop && y >= rect.top - slop && y <= rect.bottom + slop;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>]/g, (ch) => (ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : "&gt;"));
}

interface Floater {
  el: HTMLDivElement;
  x: number;
  y: number;
  z: number;
  life: number;
  max: number;
  vy: number;
}

interface Callout {
  title: string;
  detail: string;
  kind: string;
  life: number;
}

export class Hud {
  readonly root: HTMLElement;
  selected: TankClassId = "medium";
  private readonly floaters: Floater[] = [];
  private outCallout: Callout | null = null;
  private inCallout: Callout | null = null;
  private vignette = 0;
  private hitDir = 0;
  private readonly miniBg: HTMLCanvasElement;
  private onStartHandler: ((id: TankClassId) => void) | null = null;
  private onRestartHandler: (() => void) | null = null;
  private onMenuHandler: (() => void) | null = null;
  private onResumeHandler: (() => void) | null = null;
  private onCreateHandler: (() => void) | null = null;
  private onJoinHandler: ((code: string) => void) | null = null;
  private onCopyHandler: (() => void) | null = null;
  private onSelectHandler: ((id: TankClassId) => void) | null = null;
  private onBeginHandler: (() => void) | null = null;
  private onMuteHandler: (() => void) | null = null;
  private onTouchZoomHandler: (() => void) | null = null;
  private onTouchPauseHandler: (() => void) | null = null;
  private onDriveHandler: ((style: DriveStyle) => void) | null = null;
  private onAutoAimHandler: ((on: boolean) => void) | null = null;
  private onViewHandler: (() => void) | null = null;
  private onOverheadZoomHandler: ((scale: number) => void) | null = null;
  private pinchDist = 0;
  private autoAimOn = true;
  private bannerLife = 0;
  private touchEnabled = false;
  private zoomStamp = 0;
  readonly touch = { throttle: 0, steer: 0, fire: false, lookX: 0, lookY: 0 };
  /** Screen-space aim from the right-side drag. Up is negative y. */
  readonly aimStick = { x: 0, y: 0, active: false };
  enemyCount = loadEnemyCount(currentTuning().enemyCount);

  constructor() {
    this.root = document.createElement("div");
    this.root.id = "ui";
    this.root.classList.add("in-menu");
    this.root.innerHTML = `
      <section id="menu" class="menu">
        <h1 class="menu-title">脊线坦克</h1>
        <div class="menu-dock">
          <div class="cards" id="cards"></div>
          <div class="enemy-count" id="enemy-count">
            <span>敌人数量</span>
            <button type="button" class="ghost drive-opt" data-enemies="1">1</button>
            <button type="button" class="ghost drive-opt" data-enemies="2">2</button>
            <button type="button" class="ghost drive-opt" data-enemies="3">3</button>
            <button type="button" class="ghost drive-opt" data-enemies="4">4</button>
            <button type="button" class="ghost drive-opt" data-enemies="5">5</button>
            <button type="button" class="ghost drive-opt" data-enemies="6">6</button>
            <button type="button" class="ghost drive-opt" data-enemies="7">7</button>
          </div>
          <button id="start" class="start" type="button">快速开战</button>
          <button id="online-toggle" class="texty" type="button">联机</button>
          <div id="online" class="online hidden">
            <button id="create-room" class="ghost" type="button">创建房间</button>
            <div class="net-box">
              <input id="room-code" maxlength="4" placeholder="房间号" autocomplete="off" spellcheck="false" />
              <button id="join-room" class="ghost" type="button">加入房间</button>
              <button id="copy-link" class="ghost hidden" type="button">复制链接</button>
            </div>
            <button id="begin-match" class="start hidden" type="button">开始战斗</button>
            <p id="net-status" class="opponent"></p>
            <button id="fallback" class="ghost hidden" type="button">改为快速开战</button>
          </div>
        </div>
      </section>
      <section id="hud" class="hud hidden">
        <div id="topbar">
          <div id="player-panel" class="panel"></div>
          <p id="match-clock"></p>
          <div id="top-actions">
            <button id="view-touch" class="touch-btn mini view" type="button">俯视</button>
            <button id="pause-touch" class="touch-btn mini" type="button">暂停</button>
            <button id="mute" class="ghost mute" type="button">声音</button>
          </div>
        </div>
        <div id="vignette"></div>
        <div id="hit-dir"><span></span></div>
        <div class="crosshair" id="crosshair">
          <div class="ring" id="ring"></div>
          <div class="tick up"></div>
          <div class="tick down"></div>
          <div class="tick left"></div>
          <div class="tick right"></div>
          <div class="dot"></div>
        </div>
        <div id="gun-mark" class="hidden"></div>
        <div id="lock-mark" class="hidden"></div>
        <div id="pen-hint" class="hidden"></div>
        <div id="hit-banner"></div>
        <div id="readout"><div class="readout-full"></div><div class="readout-short"></div></div>
        <div id="callout-out" class="callout"></div>
        <div id="callout-in" class="callout incoming"></div>
        <div id="sight"></div>
        <div id="roster" class="roster"></div>
        <div id="log"></div>
        <canvas id="mini" width="200" height="200"></canvas>
        <div id="world-bars"></div>
        <div id="floaters"></div>
        <p id="focus-note" class="hidden">点击画面继续操作</p>
        <p id="hint">WASD 和摇杆沿车头，左右转向。瞄到敌人会锁住，拖开就松开</p>
        <div id="touch" class="touch hidden">
          <div id="look" class="look"></div>
          <div id="stick" class="stick">
            <span class="stick-arrow up">▲</span>
            <span class="stick-arrow down">▼</span>
            <span class="stick-arrow left">◀</span>
            <span class="stick-arrow right">▶</span>
            <div id="stick-nub" class="nub"></div>
          </div>
          <button id="zoom-touch" class="touch-btn zoom" type="button">瞄准</button>
          <button id="fire-touch" class="touch-btn fire" type="button">开火</button>
        </div>
        <button id="aim-toggle" class="ghost aim-chip" type="button">锁定</button>
        <div id="pause" class="pause hidden">
          <div class="pause-card">
            <button id="resume" class="start" type="button">继续</button>
            <button id="view-mode" class="ghost" type="button">视角：第三人称</button>
            <button id="auto-aim" class="ghost" type="button">自动瞄准 开</button>
            <button id="more-settings" class="texty" type="button">更多设置</button>
            <div id="deep-settings" class="drive-row hidden">
              <span>移动</span>
              <button type="button" class="ghost drive-opt" data-drive="simple">准星相对</button>
              <button type="button" class="ghost drive-opt" data-drive="world">绝对坐标</button>
              <button type="button" class="ghost drive-opt selected" data-drive="classic">经典车头</button>
            </div>
          </div>
        </div>
      </section>
      <section id="end" class="end hidden">
        <div class="end-card">
          <p class="brand">脊线坦克</p>
          <p id="end-kicker" class="eyebrow"></p>
          <h2 id="end-title"></h2>
          <p id="end-sub"></p>
          <dl id="end-stats"></dl>
          <ol id="end-board"></ol>
          <div class="end-actions">
            <button id="retry" class="start" type="button">再来一局</button>
            <button id="back" class="ghost" type="button">换车</button>
          </div>
        </div>
      </section>
    `;
    document.body.appendChild(this.root);
    this.miniBg = this.buildMiniBg();
    this.buildCards();
    this.bind();
    this.paintEnemyCount();
    if (ASTROCADE) {
      this.byId("online-toggle").classList.add("hidden");
      this.byId("online").classList.add("hidden");
    }
  }

  dispose(): void {
    this.clearFloaters();
    this.root.remove();
  }

  onStart(handler: (id: TankClassId) => void): void {
    this.onStartHandler = handler;
  }

  onRestart(handler: () => void): void {
    this.onRestartHandler = handler;
  }

  onMenu(handler: () => void): void {
    this.onMenuHandler = handler;
  }

  onResume(handler: () => void): void {
    this.onResumeHandler = handler;
  }

  onCreateRoom(handler: () => void): void {
    this.onCreateHandler = handler;
  }

  onJoinRoom(handler: (code: string) => void): void {
    this.onJoinHandler = handler;
  }

  onCopyLink(handler: () => void): void {
    this.onCopyHandler = handler;
  }

  onSelect(handler: (id: TankClassId) => void): void {
    this.onSelectHandler = handler;
  }

  onBeginMatch(handler: () => void): void {
    this.onBeginHandler = handler;
  }

  onMute(handler: () => void): void {
    this.onMuteHandler = handler;
  }

  onTouchZoom(handler: () => void): void {
    this.onTouchZoomHandler = handler;
  }

  onTouchPause(handler: () => void): void {
    this.onTouchPauseHandler = handler;
  }

  onDriveStyle(handler: (style: DriveStyle) => void): void {
    this.onDriveHandler = handler;
  }

  onAutoAim(handler: (on: boolean) => void): void {
    this.onAutoAimHandler = handler;
  }

  onViewToggle(handler: () => void): void {
    this.onViewHandler = handler;
  }

  onOverheadZoom(handler: (scale: number) => void): void {
    this.onOverheadZoomHandler = handler;
  }

  showFallback(on: boolean): void {
    this.byId("fallback").classList.toggle("hidden", !on);
    if (on) this.revealOnline();
  }

  setMatch(secondsLeft: number, kills: number, goal: number): void {
    const left = Math.max(0, Math.ceil(secondsLeft));
    const min = Math.floor(left / 60);
    const sec = String(left % 60).padStart(2, "0");
    this.byId("match-clock").textContent = `${min}:${sec} · 击毁 ${kills}/${goal}`;
  }

  setFocusHint(on: boolean): void {
    this.byId("focus-note").classList.toggle("hidden", !on);
  }

  setOverhead(on: boolean): void {
    this.byId("view-mode").textContent = on ? "视角：俯视" : "视角：第三人称";
    const touch = this.byId("view-touch");
    touch.textContent = on ? "跟随" : "俯视";
    touch.classList.toggle("on", on);
    if (on) this.byId("hint").textContent = "俯视：WASD 沿车头开，鼠标或右侧拖动指向哪里炮就打哪里。V 切回跟随";
  }

  setDriveStyle(style: DriveStyle): void {
    this.root.querySelectorAll<HTMLButtonElement>("[data-drive]").forEach((button) => {
      button.classList.toggle("selected", button.dataset.drive === style);
    });
    const lead = style === "classic"
      ? "WASD 和摇杆沿车头，左右转向。"
      : style === "world"
        ? "W 和摇杆向上是地图北，与镜头无关，车体跟上。"
        : "WASD 和摇杆往准星方向开，车体跟上。";
    this.byId("hint").textContent = `${lead}瞄到敌人会锁住，拖开就松开。V 或中键切俯视，滚轮缩放`;
  }

  setAutoAim(on: boolean): void {
    this.autoAimOn = on;
    this.byId("aim-toggle").textContent = on ? "锁开" : "锁关";
    this.byId("aim-toggle").classList.toggle("on", on);
    this.byId("auto-aim").textContent = on ? "自动瞄准 开" : "自动瞄准 关";
  }

  setPenHint(hint: { text: string; kind: string } | null): void {
    const el = this.byId("pen-hint");
    el.className = hint ? hint.kind : "hidden";
    el.textContent = hint?.text ?? "";
  }

  setLock(mark: { x: number; y: number } | null): void {
    const el = this.byId("lock-mark");
    el.classList.toggle("hidden", !mark);
    if (!mark) return;
    el.style.left = `${mark.x}px`;
    el.style.top = `${mark.y}px`;
  }

  flashImpact(title: string, kind: string): void {
    const el = this.byId("hit-banner");
    el.textContent = title;
    el.className = kind;
    el.style.opacity = "1";
    this.bannerLife = 0.72;
    this.byId("crosshair").classList.add("hit");
  }

  setTouchMode(on: boolean): void {
    this.touchEnabled = on;
    this.root.classList.toggle("touch-ui", on);
  }

  setTouchPlay(on: boolean): void {
    this.byId("touch").classList.toggle("hidden", !(on && this.touchEnabled));
  }

  setTouchZoom(on: boolean): void {
    this.byId("zoom-touch").classList.toggle("on", on);
  }

  consumeLook(): { x: number; y: number } {
    const look = { x: this.touch.lookX, y: this.touch.lookY };
    this.touch.lookX = 0;
    this.touch.lookY = 0;
    return look;
  }

  showBegin(mode: "hidden" | "ready" | "need"): void {
    const button = this.byId("begin-match") as HTMLButtonElement;
    button.classList.toggle("hidden", mode === "hidden");
    button.disabled = mode !== "ready";
    button.textContent = mode === "need" ? "还差一名玩家" : "开始战斗";
    if (mode !== "hidden") this.revealOnline();
  }

  setRoomCode(code: string): void {
    const input = this.byId("room-code") as HTMLInputElement;
    input.value = code;
  }

  setNetStatus(text: string): void {
    this.byId("net-status").textContent = text;
    if (text) this.revealOnline();
  }

  showCopy(visible: boolean): void {
    this.byId("copy-link").classList.toggle("hidden", !visible);
    if (visible) this.revealOnline();
  }

  select(id: TankClassId): void {
    this.selected = id;
    this.root.querySelectorAll<HTMLButtonElement>(".card").forEach((card) => {
      card.classList.toggle("selected", card.dataset.cls === id);
    });
    this.onSelectHandler?.(id);
  }

  showMenu(): void {
    this.root.classList.add("in-menu");
    this.byId("menu").classList.remove("hidden");
    this.byId("hud").classList.add("hidden");
    this.byId("end").classList.add("hidden");
    this.clearFloaters();
  }

  showPlay(): void {
    this.root.classList.remove("in-menu");
    this.byId("menu").classList.add("hidden");
    this.byId("hud").classList.remove("hidden");
    this.byId("end").classList.add("hidden");
    this.byId("pause").classList.add("hidden");
    this.outCallout = null;
    this.inCallout = null;
    this.clearFloaters();
    this.renderCallouts();
  }

  showEnd(result: MatchResult, sub: string, rows: Array<[string, string]>, titleOverride?: string, board: string[] = []): void {
    this.root.classList.remove("in-menu");
    this.byId("end").classList.remove("hidden");
    const title = titleOverride ?? (result === "win" ? "胜利" : result === "loss" ? "战败" : "同归于尽");
    this.byId("end-kicker").textContent = "战斗结束";
    this.byId("end-title").textContent = title;
    this.byId("end-sub").textContent = sub;
    const stats = this.byId("end-stats");
    stats.innerHTML = rows
      .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
      .join("");
    const list = this.byId("end-board");
    list.innerHTML = board.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
    list.classList.toggle("hidden", board.length === 0);
  }

  setPaused(paused: boolean): void {
    this.byId("pause").classList.toggle("hidden", !paused);
  }

  setPlayer(name: string, hp: number, max: number, reload: number, reloadMax: number, speed: number): void {
    const ratio = clamp01(hp / max);
    const reloadRatio = reload <= 0 ? 1 : clamp01(1 - reload / reloadMax);
    const reloadText = reload <= 0 ? "装填 就绪" : `装填 ${reload.toFixed(1)}`;
    this.byId("player-panel").innerHTML = `
      <div class="panel-name">${name}</div>
      <div class="bar"><span style="width:${(ratio * 100).toFixed(1)}%;background:${hpColor(ratio)}"></span></div>
      <div class="panel-row"><span>${Math.ceil(hp)} / ${max}</span><span>${reloadText}</span></div>
      <div class="bar reload"><span style="width:${(reloadRatio * 100).toFixed(1)}%;background:${reload <= 0 ? "#f0d48a" : "#e0a23a"}"></span></div>
      <div class="panel-row dim"><span>速度 ${Math.abs(speed).toFixed(0)}</span></div>
    `;
  }

  setWorldBars(items: Array<{ name: string; hp: number; max: number; x: number; y: number; visible: boolean }>): void {
    const host = this.byId("world-bars");
    host.innerHTML = items
      .filter((item) => item.visible)
      .map((item) => {
        const ratio = clamp01(item.hp / item.max);
        return `<div class="world-bar" style="transform:translate(${item.x}px, ${item.y}px) translate(-50%, -120%)">
          <div class="wb-name">${item.name}</div>
          <div class="bar"><span style="width:${(ratio * 100).toFixed(1)}%;background:${hpColor(ratio)}"></span></div>
          <div class="wb-hp">${Math.ceil(item.hp)} / ${item.max}</div>
        </div>`;
      })
      .join("");
  }

  setRoster(rows: Array<{ name: string; hp: number; max: number; alive: boolean; self?: boolean }>): void {
    const host = this.byId("roster");
    host.innerHTML = rows
      .map((row) => {
        const ratio = clamp01(row.hp / row.max);
        const cls = `${row.self ? " self" : ""}${row.alive ? "" : " dead"}`;
        return `<div class="row${cls}">
          <div><span>${escapeHtml(row.name)}</span><span>${row.alive ? Math.ceil(row.hp) : 0}</span></div>
          <div class="bar"><span style="width:${(ratio * 100).toFixed(1)}%;background:${hpColor(ratio)}"></span></div>
        </div>`;
      })
      .join("");
  }

  setZoom(active: boolean): void {
    this.root.classList.toggle("zoomed", active);
  }

  setMuted(muted: boolean): void {
    this.byId("mute").textContent = muted ? "静音" : "声音";
  }

  setReadout(text: string, short = ""): void {
    const full = this.root.querySelector<HTMLElement>(".readout-full");
    const brief = this.root.querySelector<HTMLElement>(".readout-short");
    if (full) full.textContent = text;
    if (brief) brief.textContent = short;
    const cross = this.byId("crosshair");
    cross.classList.toggle("aim-pen", text.includes("击穿") && !text.includes("未击穿"));
    cross.classList.toggle("aim-block", text.includes("未击穿"));
    cross.classList.toggle("aim-bounce", text.includes("跳弹"));
  }

  setCrosshair(bloomDeg: number, ready: boolean, stuckAt?: { x: number; y: number } | null, blocked = false): void {
    const size = 16 + bloomDeg * 16;
    const ring = this.byId("ring");
    ring.style.width = `${size}px`;
    ring.style.height = `${size}px`;
    const el = this.byId("crosshair");
    const stuck = Boolean(stuckAt);
    el.classList.toggle("ready", ready);
    el.classList.toggle("reloading", !ready && !stuck && !blocked);
    el.classList.toggle("out-of-arc", stuck || blocked);
    if (stuckAt) {
      el.style.left = `${stuckAt.x}px`;
      el.style.top = `${stuckAt.y}px`;
    } else {
      el.style.left = "50%";
      el.style.top = "50%";
    }
  }

  setGunMark(x: number, y: number, visible: boolean): void {
    const mark = this.byId("gun-mark");
    mark.classList.toggle("hidden", !visible);
    mark.style.left = `${x}px`;
    mark.style.top = `${y}px`;
  }

  setLog(lines: string[]): void {
    const narrow = window.matchMedia("(max-width: 640px)").matches;
    const shown = narrow ? lines.slice(0, 2) : lines;
    this.byId("log").innerHTML = shown
      .map((line) => {
        const kind = line.includes("跳弹") ? "bounce" : line.includes("未击穿") ? "block" : line.includes("击穿") ? "pen" : "";
        return `<div class="${kind}">${escapeHtml(line)}</div>`;
      })
      .join("");
  }

  flashCallout(which: "out" | "in", title: string, detail: string, kind: string): void {
    const callout = { title, detail, kind, life: 1.25 };
    if (which === "out") this.outCallout = callout;
    else this.inCallout = callout;
    this.renderCallouts();
  }

  pulseVignette(amount: number): void {
    this.vignette = Math.min(1, this.vignette + amount);
  }

  showHitDir(radians: number): void {
    this.hitDir = 0.7;
    const el = this.byId("hit-dir");
    el.style.setProperty("--a", `${radians}rad`);
    el.style.opacity = "1";
  }

  addFloater(x: number, y: number, z: number, text: string, kind: HitOutcome): void {
    if (this.floaters.length > 10) {
      const old = this.floaters.shift();
      old?.el.remove();
    }
    const el = document.createElement("div");
    el.className = `floater ${kind}`;
    el.textContent = text;
    this.byId("floaters").appendChild(el);
    this.floaters.push({ el, x, y, z, life: 1.55, max: 1.55, vy: 1.1 });
  }

  placeFloaters(project: (x: number, y: number, z: number) => { x: number; y: number; behind: boolean }): void {
    for (const floater of this.floaters) {
      const p = project(floater.x, floater.y, floater.z);
      floater.el.classList.toggle("hidden", p.behind);
      floater.el.style.left = `${p.x}px`;
      floater.el.style.top = `${p.y}px`;
    }
  }

  drawMini(
    player: { x: number; z: number; yaw: number },
    enemies: Array<{ x: number; z: number; yaw: number; alive: boolean }>,
    shells: Array<{ x: number; z: number; team: TeamId }>,
  ): void {
    const canvas = this.byId("mini") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, MINI, MINI);
    ctx.drawImage(this.miniBg, 0, 0);
    for (let index = 0; index < OBSTACLES.length; index++) {
      const obstacle = OBSTACLES[index];
      if (obstacle.kind === "border") continue;
      ctx.fillStyle = isCoverDown(index) ? "rgba(150, 120, 90, 0.35)" : "rgba(70, 66, 58, 0.9)";
      const b = obstacleBounds(obstacle);
      const a = this.toMini(b.minx, b.maxz);
      const c = this.toMini(b.maxx, b.minz);
      ctx.fillRect(a.px, a.py, c.px - a.px, c.py - a.py);
    }
    for (const shell of shells) {
      const p = this.toMini(shell.x, shell.z);
      ctx.fillStyle = shell.team === "player" ? "#ffc14a" : "#ff5a36";
      ctx.fillRect(p.px - 1.5, p.py - 1.5, 3, 3);
    }
    const self = this.toMini(player.x, player.z);
    ctx.save();
    ctx.translate(self.px, self.py);
    ctx.rotate(player.yaw);
    ctx.fillStyle = "rgba(110, 176, 255, 0.28)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    for (const enemy of enemies) {
      if (!enemy.alive) {
        const p = this.toMini(enemy.x, enemy.z);
        ctx.fillStyle = "#888";
        ctx.fillRect(p.px - 2, p.py - 2, 4, 4);
      } else this.drawArrow(ctx, enemy.x, enemy.z, enemy.yaw, "#ff5a42");
    }
    this.drawArrow(ctx, player.x, player.z, player.yaw, "#6eb0ff");
  }

  update(dt: number): void {
    const decay = (callout: Callout | null): Callout | null => {
      if (!callout) return null;
      callout.life -= dt;
      return callout.life > 0 ? callout : null;
    };
    const prevOut = this.outCallout;
    const prevIn = this.inCallout;
    this.outCallout = decay(this.outCallout);
    this.inCallout = decay(this.inCallout);
    if (prevOut !== this.outCallout || prevIn !== this.inCallout) this.renderCallouts();
    else this.applyCalloutOpacity();

    this.vignette = Math.max(0, this.vignette - dt * 0.8);
    this.byId("vignette").style.opacity = this.vignette.toFixed(3);
    this.hitDir = Math.max(0, this.hitDir - dt);
    this.byId("hit-dir").style.opacity = this.hitDir > 0 ? "1" : "0";
    if (this.bannerLife > 0) {
      this.bannerLife = Math.max(0, this.bannerLife - dt);
      this.byId("hit-banner").style.opacity = Math.min(1, this.bannerLife / 0.25).toFixed(3);
    }
    this.byId("crosshair").classList.toggle("hit", this.bannerLife > 0);

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const floater = this.floaters[i];
      floater.life -= dt;
      floater.y += floater.vy * dt;
      floater.el.style.opacity = Math.max(0, floater.life / floater.max).toFixed(3);
      if (floater.life <= 0) {
        floater.el.remove();
        this.floaters.splice(i, 1);
      }
    }
  }

  private renderCallouts(): void {
    this.fillCallout("callout-out", this.outCallout);
    this.fillCallout("callout-in", this.inCallout);
  }

  private fillCallout(id: string, callout: Callout | null): void {
    const el = this.byId(id);
    if (!callout) {
      el.innerHTML = "";
      el.style.opacity = "0";
      return;
    }
    el.innerHTML = `<div class="callout-title ${callout.kind}">${callout.title}</div><div class="callout-detail">${callout.detail}</div>`;
    el.style.opacity = "1";
  }

  private applyCalloutOpacity(): void {
    if (this.outCallout) this.byId("callout-out").style.opacity = Math.min(1, this.outCallout.life / 0.35).toFixed(3);
    if (this.inCallout) this.byId("callout-in").style.opacity = Math.min(1, this.inCallout.life / 0.35).toFixed(3);
  }

  private buildCards(): void {
    const host = this.byId("cards");
    for (const id of CLASS_ORDER) {
      const def = TANKS[id];
      const button = document.createElement("button");
      button.type = "button";
      button.className = `card${id === this.selected ? " selected" : ""}`;
      button.dataset.cls = id;
      button.innerHTML = `
        <div class="card-name">${def.name}</div>
        <p>${id === "heavy" ? "厚甲慢" : id === "medium" ? "轻快" : "高穿深"}</p>
      `;
      button.addEventListener("click", () => this.select(id));
      host.appendChild(button);
    }
  }

  private paintEnemyCount(): void {
    this.root.querySelectorAll<HTMLButtonElement>("[data-enemies]").forEach((button) => {
      button.classList.toggle("selected", Number(button.dataset.enemies) === this.enemyCount);
    });
  }

  private revealOnline(): void {
    if (ASTROCADE) return;
    this.byId("online").classList.remove("hidden");
    this.byId("online-toggle").textContent = "收起";
  }

  private bind(): void {
    this.byId("enemy-count").addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>("[data-enemies]");
      if (!button?.dataset.enemies) return;
      this.enemyCount = readEnemyCount(button.dataset.enemies);
      saveEnemyCount(this.enemyCount);
      this.paintEnemyCount();
    });
    this.byId("online-toggle").addEventListener("click", () => {
      const panel = this.byId("online");
      const closed = panel.classList.toggle("hidden");
      this.byId("online-toggle").textContent = closed ? "联机" : "收起";
    });
    this.byId("start").addEventListener("click", () => this.onStartHandler?.(this.selected));
    this.byId("fallback").addEventListener("click", () => this.onStartHandler?.(this.selected));
    this.byId("create-room").addEventListener("click", () => this.onCreateHandler?.());
    this.byId("join-room").addEventListener("click", () => {
      const input = this.byId("room-code") as HTMLInputElement;
      this.onJoinHandler?.(input.value);
    });
    this.byId("copy-link").addEventListener("click", () => this.onCopyHandler?.());
    this.byId("begin-match").addEventListener("click", () => this.onBeginHandler?.());
    this.byId("room-code").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        const input = event.currentTarget as HTMLInputElement;
        this.onJoinHandler?.(input.value);
      }
    });
    this.byId("retry").addEventListener("click", () => this.onRestartHandler?.());
    this.byId("back").addEventListener("click", () => this.onMenuHandler?.());
    this.byId("pause").addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      if (target.closest("[data-drive], #more-settings, #auto-aim, #view-mode, #deep-settings")) return;
      this.onResumeHandler?.();
    });
    this.byId("more-settings").addEventListener("click", () => {
      this.byId("deep-settings").classList.toggle("hidden");
    });
    const toggleAim = () => {
      this.autoAimOn = !this.autoAimOn;
      this.onAutoAimHandler?.(this.autoAimOn);
    };
    this.byId("aim-toggle").addEventListener("click", toggleAim);
    this.byId("auto-aim").addEventListener("click", toggleAim);
    const toggleView = () => this.onViewHandler?.();
    this.byId("view-mode").addEventListener("click", toggleView);
    this.byId("view-touch").addEventListener("click", toggleView);
    this.root.addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>("[data-drive]");
      if (!button) return;
      event.stopPropagation();
      const picked = button.dataset.drive;
      this.onDriveHandler?.(picked === "classic" || picked === "world" ? picked : "simple");
    });
    this.byId("mute").addEventListener("click", () => this.onMuteHandler?.());
    this.bindTouch();
  }

  private bindTouch(): void {
    const nub = this.byId("stick-nub");
    const fingers = new Map<number, { zone: TouchZone; x: number; y: number; ox: number; oy: number }>();
    const onTouch = (event: TouchEvent) => {
      if (!this.touchEnabled || this.byId("touch").classList.contains("hidden")) return;
      const zones = this.touchZones();
      let used = false;
      for (const point of Array.from(event.changedTouches)) {
        if (event.type === "touchstart") {
          const zone = this.zoneAt(point.clientX, point.clientY, zones);
          if (zone === "pass") continue;
          used = true;
          fingers.set(point.identifier, { zone, x: point.clientX, y: point.clientY, ox: point.clientX, oy: point.clientY });
          if (zone === "stick") this.moveStick(point.clientX, point.clientY, zones.stick, nub);
          if (zone === "fire") this.touch.fire = true;
          if (zone === "zoom") this.pressZoom();
          if (zone === "pause") this.onTouchPauseHandler?.();
          if (zone === "view") this.onViewHandler?.();
        } else if (event.type === "touchmove") {
          const finger = fingers.get(point.identifier);
          if (!finger) continue;
          used = true;
          if (finger.zone === "stick") this.moveStick(point.clientX, point.clientY, zones.stick, nub);
          if (finger.zone === "look") {
            this.touch.lookX += point.clientX - finger.x;
            this.touch.lookY += point.clientY - finger.y;
            this.aimStick.x = point.clientX - finger.ox;
            this.aimStick.y = point.clientY - finger.oy;
            this.aimStick.active = true;
          }
          finger.x = point.clientX;
          finger.y = point.clientY;
        } else {
          const finger = fingers.get(point.identifier);
          if (!finger) continue;
          used = true;
          fingers.delete(point.identifier);
          if (finger.zone === "stick" && !this.zoneHeld(fingers, "stick")) this.releaseStick(nub);
          if (finger.zone === "fire" && !this.zoneHeld(fingers, "fire")) this.touch.fire = false;
          if (finger.zone === "look" && !this.zoneHeld(fingers, "look")) this.aimStick.active = false;
        }
      }
      const pinch = [...fingers.values()].filter((finger) => finger.zone !== "stick");
      if (pinch.length >= 2) {
        const span = Math.hypot(pinch[0].x - pinch[1].x, pinch[0].y - pinch[1].y);
        if (this.pinchDist > 8 && span > 8) this.onOverheadZoomHandler?.(span / this.pinchDist);
        this.pinchDist = span;
      } else this.pinchDist = 0;
      if (used && event.cancelable) event.preventDefault();
    };
    document.addEventListener("touchstart", onTouch, { passive: false });
    document.addEventListener("touchmove", onTouch, { passive: false });
    document.addEventListener("touchend", onTouch, { passive: false });
    document.addEventListener("touchcancel", onTouch, { passive: false });

    this.byId("fire-touch").addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse") return;
      this.touch.fire = true;
    });
    this.byId("fire-touch").addEventListener("pointerup", (event) => {
      if (event.pointerType === "mouse") this.touch.fire = false;
    });
    this.byId("fire-touch").addEventListener("pointercancel", () => {
      this.touch.fire = false;
    });
    this.byId("zoom-touch").addEventListener("click", () => this.pressZoom());
    this.byId("pause-touch").addEventListener("click", () => this.onTouchPauseHandler?.());
  }

  private pressZoom(): void {
    const now = performance.now();
    if (now - this.zoomStamp < 350) return;
    this.zoomStamp = now;
    this.onTouchZoomHandler?.();
  }

  private touchZones(): Record<Exclude<TouchZone, "look" | "pass">, DOMRect> & { look: DOMRect } {
    return {
      stick: this.byId("stick").getBoundingClientRect(),
      fire: this.byId("fire-touch").getBoundingClientRect(),
      zoom: this.byId("zoom-touch").getBoundingClientRect(),
      pause: this.byId("pause-touch").getBoundingClientRect(),
      view: this.byId("view-touch").getBoundingClientRect(),
      look: this.byId("look").getBoundingClientRect(),
    };
  }

  private zoneAt(x: number, y: number, zones: ReturnType<Hud["touchZones"]>): TouchZone {
    const mute = this.byId("mute").getBoundingClientRect();
    const roster = this.byId("roster").getBoundingClientRect();
    if (hit(mute, x, y, 6) || hit(roster, x, y, 0)) return "pass";
    if (hit(zones.stick, x, y, 24)) return "stick";
    if (hit(zones.fire, x, y, 22)) return "fire";
    if (hit(zones.zoom, x, y, 10)) return "zoom";
    if (hit(zones.pause, x, y, 8)) return "pause";
    if (hit(zones.view, x, y, 8)) return "view";
    if (hit(zones.look, x, y, 0)) return "look";
    return "pass";
  }

  private zoneHeld(fingers: Map<number, { zone: TouchZone }>, zone: TouchZone): boolean {
    for (const finger of fingers.values()) if (finger.zone === zone) return true;
    return false;
  }

  private releaseStick(nub: HTMLElement): void {
    nub.style.transform = "translate(0px, 0px)";
    this.touch.throttle = 0;
    this.touch.steer = 0;
  }

  private moveStick(x: number, y: number, _stick: DOMRect, nub: HTMLElement): void {
    const stick = this.byId("stick").getBoundingClientRect();
    const originX = stick.left + stick.width / 2;
    const originY = stick.top + stick.height / 2;
    const max = Math.min(stick.width, stick.height) * 0.42;
    const dx = x - originX;
    const dy = y - originY;
    const len = Math.hypot(dx, dy) || 1;
    const scale = Math.min(1, max / len);
    const cx = dx * scale;
    const cy = dy * scale;
    nub.style.transform = `translate(${cx}px, ${cy}px)`;
    const axes = stickToAxes(cx / max, cy / max);
    this.touch.steer = axes.sx;
    this.touch.throttle = axes.sy;
  }

  private buildMiniBg(): HTMLCanvasElement {
    const size = MINI;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = ((x * 13 + y * 7) % 17) / 17;
        const shade = 176 + n * 24;
        ctx.fillStyle = `rgb(${Math.round(shade * 0.72)},${Math.round(shade)},${Math.round(shade * 0.5)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return canvas;
  }

  private toMini(x: number, z: number): { px: number; py: number } {
    const half = 52;
    return {
      px: ((x + half) / (half * 2)) * MINI,
      py: ((half - z) / (half * 2)) * MINI,
    };
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    x: number,
    z: number,
    yaw: number,
    color: string,
  ): void {
    const p = this.toMini(x, z);
    ctx.save();
    ctx.translate(p.px, p.py);
    ctx.rotate(yaw);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private clearFloaters(): void {
    for (const floater of this.floaters) floater.el.remove();
    this.floaters.length = 0;
  }

  private byId(id: string): HTMLElement {
    const el = this.root.querySelector<HTMLElement>(`#${id}`);
    if (!el) throw new Error(`missing #${id}`);
    return el;
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hpColor(ratio: number): string {
  if (ratio > 0.55) return "#9cbf55";
  if (ratio > 0.28) return "#e0a23a";
  return "#d4543c";
}
