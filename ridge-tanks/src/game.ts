import * as THREE from "three";
import { impactAngleDeg, resolveImpact, type PlateId } from "./armor";
import {
  PLATE_LABEL,
  SHELL_GRAVITY,
  SHELL_SPEED,
  TANKS,
  formatCombatLog,
  outcomeLabel,
  type TankClassId,
} from "./defs";
import { SparkField, Shell } from "./fx";
import { Hud, type MatchResult } from "./hud";
import { LOCK_ACQUIRE, LOCK_HOLD, aimError, loadAutoAim, loadDriveStyle, playerOrder, saveAutoAim, saveDriveStyle, trackTarget, type DriveStyle } from "./drive";
import { isMovementCode, movementCode } from "./keys";
import { clamp } from "./math";
import { OBSTACLES, SPAWNS, damageCover, pointBlocked, terrainHeight } from "./terrain";
import { Tank } from "./tank";
import { Bot } from "./bot";
import { BOT_SPOTS, botRoster } from "./practice";
import {
  RoomClient,
  normalizeRoomCode,
  randomRoomCode,
  type NetCombatant,
  type NetHit,
  type NetPose,
} from "./net";
import { World } from "./world";
import { closeAudio, isMuted, playBlock, playBounce, playCoverBreak, playCoverHit, playDeath, playFire, playPen, playReady, setEngine, toggleMuted, unlockAudio } from "./audio";
import { chaseBreath, chaseFrame, type ChaseFrame } from "./camera";
import { Subscriptions, browserStore, currentTuning, deadline, hostLib, hostLog, matchScore, previewResult, publishResult, pulseHaptic } from "./platform";

interface RayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  kind: "terrain" | "obstacle" | "tank";
  tank?: Tank;
  plate?: PlateId;
  cover?: number;
}

interface Stats {
  dealt: number;
  taken: number;
  pen: number;
  bounce: number;
  block: number;
}

type Phase = "menu" | "play" | "paused" | "ending" | "end";

const _look = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _barrel = new THREE.Vector3();
const _shot = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _basis = new THREE.Vector3();
/** Extra meters around each plate so a near miss still hits that plate. */
const PLAYER_HIT_PAD = 0.38;
/** Reticle cone that pulls a miss onto a visible tank. */
/** Inside this error the shell follows the crosshair instead of the lagging barrel. */
const AIM_FOLLOW_RAD = (8 * Math.PI) / 180;
const BASE_FOV = 66;
const MATCH_SECONDS = 240;
const KILL_GOAL = 5;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly world: World;
  private readonly hud = new Hud();
  private readonly sparks: SparkField;
  private readonly keys = new Set<string>();
  private keySink: HTMLInputElement | null = null;
  private readonly clock = new THREE.Clock();

  private player: Tank | null = null;
  private enemy: Tank | null = null;
  private mode: "bot" | "net" = "bot";
  private room: RoomClient | null = null;
  private suppressLeave = false;
  private readonly remotes = new Map<string, { tank: Tank; pose: NetPose | null }>();
  private selfNetId = "";
  private netAcc = 0;
  private shellSeq = 0;
  private readonly seenHits = new Set<string>();
  private shells: Shell[] = [];
  private log: string[] = [];
  private stats: Stats = emptyStats();
  private phase: Phase = "menu";
  private playerClass: TankClassId = "medium";
  private result: MatchResult | null = null;
  private ending = 0;
  private menuTime = 0;
  private preview: Tank | null = null;
  private readonly menuEye = new THREE.Vector3();
  private readonly menuLook = new THREE.Vector3();
  private camBlend = 1;
  private camYaw = 0;
  private camPitch = -0.12;
  private readonly camPivot = new THREE.Vector3();
  private readonly camVel = new THREE.Vector3();
  private camDist = 9.2;
  private readonly camKick = new THREE.Vector3();
  private camSmoothReady = false;
  private mouseX = 0;
  private mouseY = 0;
  private fireEdge = false;
  private zoomHold = false;
  private zoomLatched = false;
  private zoomFov = BASE_FOV;
  private driveStyle: DriveStyle = loadDriveStyle();
  private autoAim = loadAutoAim();
  private overhead = false;
  /** 1 fits the whole arena. Scroll and pinch scale around that. */
  private overheadZoom = 1;
  private streak = 0;
  private kills = 0;
  private matchLeft = MATCH_SECONDS;
  private readonly practice: { tank: Tank; bot: Bot; deadAt: number }[] = [];
  private pointerX = 0;
  private pointerY = 0;
  private pointerSeen = false;
  private lockTarget: Tank | null = null;
  private lockGrace = 0;
  private prevReload = 0;
  private suppressFire = false;
  private suppressUntil = 0;
  private readonly reducedMotion: boolean;
  private readonly stops = new Subscriptions();
  private disposed = false;

  constructor(private readonly app: HTMLElement) {
    const canvas = document.createElement("canvas");
    canvas.tabIndex = 0;
    this.app.appendChild(canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.listen(canvas, "webglcontextlost", (event) => {
      event.preventDefault();
      const boot = document.querySelector<HTMLElement>("#boot");
      const msg = document.querySelector<HTMLElement>("#boot-msg");
      boot?.classList.add("failed");
      boot?.classList.remove("hidden");
      if (msg) msg.textContent = "画面中断了。请刷新页面再开一局。";
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(66, window.innerWidth / Math.max(1, window.innerHeight), 0.12, 320);
    this.fitViewport();
    this.scene.background = new THREE.Color(0x9ed8f8);
    this.scene.fog = new THREE.Fog(0xc6ecfb, 78, 175);
    this.addLights();
    this.world = new World();
    this.scene.add(this.world.group);
    this.sparks = new SparkField(this.scene);
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.bindInput(canvas);
    this.hud.onStart((id) => this.startMatch(id));
    this.hud.onRestart(() => this.rematch());
    this.hud.onMenu(() => this.backToMenu());
    this.hud.onResume(() => this.resume());
    this.hud.onSelect((id) => {
      if (this.room?.connected && this.phase === "menu") this.room.sendReady(id);
    });
    this.hud.onBeginMatch(() => this.room?.begin());
    this.hud.onCreateRoom(() => this.createRoom());
    this.hud.onJoinRoom((code) => this.joinRoom(code));
    this.hud.onCopyLink(() => this.copyRoomLink());
    this.hud.onMute(() => this.hud.setMuted(toggleMuted()));
    this.hud.onTouchZoom(() => {
      this.zoomLatched = !this.zoomLatched;
    });
    this.hud.onTouchPause(() => {
      if (this.phase === "play") this.pause();
    });
    this.hud.setMuted(isMuted());
    this.hud.setDriveStyle(this.driveStyle);
    this.hud.onDriveStyle((style) => {
      this.driveStyle = style;
      saveDriveStyle(style);
      this.hud.setDriveStyle(style);
    });
    this.hud.setOverhead(false);
    this.hud.onViewToggle(() => this.toggleOverhead());
    this.hud.onOverheadZoom((scale) => {
      if (!this.overhead) return;
      this.overheadZoom = clamp(this.overheadZoom / scale, 0.55, 1.45);
    });
    this.hud.setAutoAim(this.autoAim);
    this.hud.onAutoAim((on) => {
      this.autoAim = on;
      if (!on) this.lockTarget = null;
      saveAutoAim(on);
      this.hud.setAutoAim(on);
    });
    const touchDevice = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
    if (touchDevice) this.hud.setTouchMode(true);
    this.hud.showMenu();
    void this.prepareNet();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Drop every listener, GPU resource, and DOM node this instance created. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.stops.dispose();
    this.releasePointer();
    this.releaseKeySink();
    this.keySink?.remove();
    this.keySink = null;
    try { this.room?.close(); } catch (err) { hostLog(err); }
    this.room = null;
    this.clearMatch();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) for (const item of material) item.dispose();
      else material?.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.hud.dispose();
    closeAudio();
    this.app.replaceChildren();
  }

  private listen(target: EventTarget, type: string, fn: (event: Event) => void, options?: boolean | AddEventListenerOptions): void {
    target.addEventListener(type, fn, options);
    this.stops.add(() => target.removeEventListener(type, fn, options));
  }

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff6d8, 0x8dce7a, 0.95));
    const sun = new THREE.DirectionalLight(0xfff4e2, 1.05);
    sun.position.set(36, 62, -20);
    sun.castShadow = true;
    const touchDevice = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
    sun.shadow.mapSize.set(touchDevice ? 1024 : 2048, touchDevice ? 1024 : 2048);
    const cam = sun.shadow.camera;
    cam.left = -62;
    cam.right = 62;
    cam.top = 62;
    cam.bottom = -62;
    cam.near = 8;
    cam.far = 150;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.045;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xc6ecff, 0.28);
    fill.position.set(-28, 18, 26);
    this.scene.add(fill);
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    const onKeyDown = (event: KeyboardEvent) => {
      const code = movementCode(event);
      const typingRoom = event.target instanceof HTMLInputElement && event.target.id === "room-code";
      const playing = this.phase === "play" || this.phase === "paused";
      if (playing && !typingRoom && isMovementCode(code)) event.preventDefault();
      if (code) this.keys.add(code);
      if (event.repeat || !code) return;
      if (code === "Space" && this.phase === "play") this.fireEdge = true;
      if (code === "Enter") {
        if (typingRoom) return;
        if (this.phase === "menu" && !this.room?.connected) this.startMatch(this.hud.selected);
        else if (this.phase === "end") this.rematch();
      } else if (code === "Digit1" && this.phase === "menu") this.hud.select("heavy");
      else if (code === "Digit2" && this.phase === "menu") this.hud.select("medium");
      else if (code === "Digit3" && this.phase === "menu") this.hud.select("td");
      else if (code === "KeyP") {
        if (this.phase === "play") this.pause();
        else if (this.phase === "paused") this.resume();
      } else if (code === "Escape" && this.phase === "play") this.pause();
      else if (code === "KeyC" && this.phase === "play") this.zoomLatched = !this.zoomLatched;
      else if (code === "KeyV" && (this.phase === "play" || this.phase === "paused")) this.toggleOverhead();
      else if (code === "KeyM" && !typingRoom) this.hud.setMuted(toggleMuted());
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const code = movementCode(event);
      if (code) this.keys.delete(code);
      if (event.code && event.code !== code) this.keys.delete(event.code);
    };
    this.listen(window, "keydown", onKeyDown as EventListener, true);
    this.listen(window, "keyup", onKeyUp as EventListener, true);
    this.listen(window, "focus", () => {
      this.grabKeys();
      this.hud.setFocusHint(false);
    });
    this.listen(document, "focusin", () => this.grabKeys());
    this.listen(document, "pointerlockchange", () => {
      if (document.pointerLockElement === canvas) this.lockHeldKeys();
      else this.unlockHeldKeys();
    });
    this.listen(window, "mousedown", (event) => {
      const mouse = event as MouseEvent;
      if (mouse.button === 1 && (this.phase === "play" || this.phase === "paused")) {
        mouse.preventDefault();
        this.toggleOverhead();
      }
      if (mouse.button === 2 && this.phase === "play") this.zoomHold = true;
    });
    this.listen(window, "auxclick", (event) => {
      if ((event as MouseEvent).button === 1) event.preventDefault();
    });
    this.listen(window, "mouseup", (event) => {
      if ((event as MouseEvent).button === 2) this.zoomHold = false;
    });
    this.listen(canvas, "wheel", (event) => {
      if (this.phase !== "play") return;
      event.preventDefault();
      const wheel = event as WheelEvent;
      if (this.overhead) {
        const factor = wheel.deltaY > 0 ? 1.12 : 0.9;
        this.overheadZoom = clamp(this.overheadZoom * factor, 0.55, 1.45);
        return;
      }
      this.zoomLatched = wheel.deltaY < 0;
    }, { passive: false });
    this.listen(window, "blur", () => {
      this.keys.clear();
      if (this.phase === "play") this.hud.setFocusHint(true);
    });
    this.listen(document, "visibilitychange", () => {
      if (document.hidden && this.phase === "play") this.pause();
    });
    this.listen(window, "touchstart", () => {
      unlockAudio();
      this.hud.setTouchMode(true);
    }, { passive: true });
    this.listen(window, "touchmove", (event) => {
      if (this.phase === "play") event.preventDefault();
    }, { passive: false });
    this.listen(window, "gesturestart", (event) => event.preventDefault());
    this.listen(window, "pointerdown", () => unlockAudio(), { passive: true });
    const fit = () => this.fitViewport();
    this.listen(window, "resize", fit);
    if (window.visualViewport) {
      this.listen(window.visualViewport, "resize", fit);
      this.listen(window.visualViewport, "scroll", fit);
    }
    this.listen(window, "mousemove", (event) => {
      const mouse = event as MouseEvent;
      this.pointerX = mouse.clientX;
      this.pointerY = mouse.clientY;
      this.pointerSeen = true;
      if (this.phase !== "play" || this.overhead) return;
      if (document.pointerLockElement === canvas || (mouse.buttons & 2) !== 0) {
        this.mouseX += mouse.movementX;
        this.mouseY += mouse.movementY;
      }
    });
    this.listen(window, "contextmenu", (event) => event.preventDefault());
    this.listen(canvas, "pointerdown", (event) => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType !== "mouse" || pointer.button !== 0) return;
      unlockAudio();
      if (this.phase === "paused") {
        this.resume();
        return;
      }
      if (this.phase !== "play") return;
      if (this.overhead) {
        this.fireEdge = true;
        return;
      }
      if (document.pointerLockElement !== canvas) {
        this.requestLock();
        this.suppressUntil = performance.now() + 280;
        return;
      }
      if (performance.now() < this.suppressUntil) return;
      this.fireEdge = true;
    });
  }

  private fitViewport(): void {
    const view = window.visualViewport;
    const width = Math.round(view?.width ?? window.innerWidth);
    const height = Math.round(view?.height ?? window.innerHeight);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
  }

  private updatePresentation(dt: number): void {
    const zoomed = !this.overhead && this.phase === "play" && (this.zoomHold || this.zoomLatched);
    const speedRatio = this.chaseSpeedRatio();
    const frame = chaseFrame(this.camera.aspect || 1.6);
    const breath = chaseBreath(frame, this.overhead || zoomed ? 0 : speedRatio, this.reducedMotion || this.overhead || zoomed);
    const target = zoomed ? frame.zoomFov : breath.fov;
    this.zoomFov += (target - this.zoomFov) * (1 - Math.exp(-dt * 14));
    if (Math.abs(this.camera.fov - this.zoomFov) > 0.05) {
      this.camera.fov = this.zoomFov;
      this.camera.updateProjectionMatrix();
    }
    this.hud.setZoom(zoomed && this.zoomFov < 46);
    this.hud.setTouchPlay(this.phase === "play");
    this.hud.setTouchZoom(zoomed);
    const player = this.player;
    if (player && this.phase === "play" && this.prevReload > 0.05 && player.reload <= 0) playReady();
    this.prevReload = player && this.phase === "play" ? player.reload : 0;
    const ratio = player && player.alive && this.phase === "play" ? Math.min(1, Math.abs(player.speed) / player.def.topSpeed) : 0;
    setEngine(ratio);
  }

  private frame(): void {
    if (this.disposed) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.updatePresentation(dt);
    if (this.phase === "menu") {
      this.menuTime += dt;
      this.ensurePreview(this.hud.selected);
      this.posePreview();
      this.placeMenuCamera();
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.phase === "play") {
      if (this.mode === "bot") {
        this.matchLeft -= dt;
        this.hud.setMatch(this.matchLeft, this.kills, KILL_GOAL);
        if (this.matchLeft <= 0 && !this.result) {
          this.result = this.kills >= 3 ? "win" : "loss";
          this.phase = "ending";
          this.ending = 1.15;
          this.releasePointer();
        }
      }
      this.control(dt);
    }
    else if ((this.phase === "ending" || this.phase === "paused" || this.phase === "end") && this.player) {
      this.placeCamera(dt);
    }
    if (this.phase === "play" || this.phase === "ending") {
      this.updateShells(dt);
      this.sparks.update(dt);
      this.checkEnd();
      this.hud.update(dt);
      this.syncHud();
      if (this.phase === "ending") {
        this.ending -= dt;
        if (this.ending <= 0) this.finishMatch();
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  private refillBots(player: Tank): void {
    const now = performance.now();
    const claimed: { x: number; z: number }[] = [];
    for (const foe of this.practice) {
      if (foe.tank.alive) {
        foe.deadAt = 0;
        continue;
      }
      if (foe.deadAt === 0) {
        foe.deadAt = now;
        continue;
      }
      if (now - foe.deadAt < 2800) continue;
      let best = SPAWNS[0];
      let bestDist = -1;
      for (const spot of SPAWNS) {
        const crowded = claimed.some((taken) => Math.hypot(taken.x - spot.x, taken.z - spot.z) < 12);
        if (crowded) continue;
        const dist = Math.hypot(spot.x - player.position.x, spot.z - player.position.z);
        if (dist > bestDist) {
          best = spot;
          bestDist = dist;
        }
      }
      claimed.push(best);
      foe.tank.spawn(best.x, best.z, Math.atan2(player.position.x - best.x, player.position.z - best.z));
      foe.bot.rearm();
      foe.deadAt = 0;
    }
  }

  private control(dt: number): void {
    const player = this.player;
    if (!player) return;

    const framed = chaseFrame(this.camera.aspect || 1.6);
    const aimScale = this.zoomHold || this.zoomLatched ? framed.zoomFov / framed.fov : 1;
    this.applyLook(player, dt, aimScale);
    const move = this.moveInput(player);
    const throttle = move.throttle;
    const steer = move.steer;
    const follow = move.follow;

    if (this.suppressFire && !this.keys.has("Space") && !this.fireEdge && !this.hud.touch.fire) this.suppressFire = false;
    const wantFire = !this.suppressFire && (this.keys.has("Space") || this.fireEdge || this.hud.touch.fire);
    this.fireEdge = false;

    if (this.mode === "net") {
      this.controlOnline(dt, player, throttle, steer, follow, wantFire);
      return;
    }
    if (this.practice.length === 0) return;
    this.refillBots(player);
    if (player.alive) player.drive(dt, throttle, steer, follow);
    else player.drive(dt, 0, 0, follow);
    const orders = this.practice.map((foe) => foe.bot.update(dt, foe.tank, player, this.hasLos(foe.tank, player)));
    for (let i = 0; i < this.practice.length; i++) {
      const foe = this.practice[i];
      const order = orders[i];
      if (foe.tank.alive) foe.tank.drive(dt, order.throttle, order.steer);
      else foe.tank.drive(dt, 0, 0);
    }
    for (let i = 0; i < this.practice.length; i++) {
      player.separateFrom(this.practice[i].tank);
      for (let j = i + 1; j < this.practice.length; j++) this.practice[i].tank.separateFrom(this.practice[j].tank);
    }
    player.refreshPose();
    for (const foe of this.practice) foe.tank.refreshPose();
    this.clampAimToHull(player);
    if (player.lockAim(player.localYaw, player.gunPitch, wantFire && player.alive)) this.spawnShell(player);
    this.placeCamera(dt);
    for (let i = 0; i < this.practice.length; i++) {
      const foe = this.practice[i];
      const order = orders[i];
      if (foe.tank.aim(dt, order.aimPoint, order.fire && foe.tank.alive)) this.spawnShell(foe.tank);
    }
  }

  private controlOnline(dt: number, player: Tank, throttle: number, steer: number, follow: boolean, wantFire: boolean): void {
    if (player.alive) player.drive(dt, throttle, steer, follow);
    else player.drive(dt, 0, 0, follow);
    for (const remote of this.remotes.values()) {
      if (remote.pose) remote.tank.applyNetwork(remote.pose, dt);
      player.separateFrom(remote.tank);
    }
    player.refreshPose();
    for (const remote of this.remotes.values()) {
      if (remote.tank.alive) remote.tank.refreshPose();
    }
    this.clampAimToHull(player);
    if (player.lockAim(player.localYaw, player.gunPitch, wantFire && player.alive)) {
      const shell = this.spawnShell(player);
      if (shell) {
        const dir = shell.velocity.clone().normalize();
        this.room?.send({
          type: "fire",
          id: shell.id,
          x: shell.position.x,
          y: shell.position.y,
          z: shell.position.z,
          dx: dir.x,
          dy: dir.y,
          dz: dir.z,
        });
      }
    }
    this.placeCamera(dt);
    this.netAcc += dt;
    if (this.netAcc >= 0.033) {
      this.netAcc = 0;
      this.room?.send({
        type: "state",
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        hullYaw: player.hullYaw,
        localYaw: player.localYaw,
        gunPitch: player.gunPitch,
        hp: player.hp,
        alive: player.alive,
        speed: player.speed,
      });
    }
  }

  private startMatch(id: TankClassId): void {
    this.closeRoom();
    unlockAudio();
    this.clearMatch();
    this.world.restore();
    this.playerClass = id;
    this.hud.select(id);
    const player = new Tank(TANKS[id], "player");
    this.scene.add(player.root);
    player.spawn(0, -40, 0);
    const tuning = currentTuning();
    player.maxHp = Math.max(1, Math.round(player.def.hp * tuning.playerHp));
    player.hp = player.maxHp;
    player.speedScale = tuning.moveSpeed;
    player.reloadScale = tuning.reload;
    this.player = player;
    this.mode = "bot";
    const roster = botRoster(id, this.hud.enemyCount);
    this.practice.length = 0;
    for (let i = 0; i < roster.length; i++) {
      const spot = BOT_SPOTS[i];
      const tank = new Tank(TANKS[roster[i]], "enemy");
      tank.label = `敌 · ${tank.def.name}`;
      tank.spawn(spot.x, spot.z, spot.yaw);
      this.scene.add(tank.root);
      this.practice.push({ tank, bot: new Bot(), deadAt: 0 });
    }
    this.enemy = this.practice[0].tank;
    this.streak = 0;
    this.kills = 0;
    this.matchLeft = MATCH_SECONDS;
    this.hud.showFallback(false);
    this.stats = emptyStats();
    this.log = [];
    this.result = null;
    this.ending = 0;
    this.camKick.set(0, 0, 0);
    this.camYaw = 0;
    this.camPitch = -0.06;
    this.camSmoothReady = false;
    this.suppressFire = true;
    this.fireEdge = false;
    this.keys.clear();
    this.phase = "play";
    this.camBlend = 0;
    this.placeCamera(0);
    this.hud.showPlay();
    this.clock.getDelta();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.renderer.domElement.focus();
    this.grabKeys();
  }

  private backToMenu(): void {
    this.releasePointer();
    this.releaseKeySink();
    this.closeRoom();
    this.clearMatch();
    this.phase = "menu";
    this.hud.showMenu();
  }

  private rematch(): void {
    if (this.mode === "net" && this.room?.connected) {
      this.releasePointer();
      this.releaseKeySink();
      this.clearMatch();
      this.phase = "menu";
      this.hud.showMenu();
      this.room.sendAgain(this.hud.selected);
      return;
    }
    this.startMatch(this.playerClass);
  }

  private async prepareNet(): Promise<void> {
    const code = normalizeRoomCode(new URLSearchParams(location.search).get("room") ?? "");
    if (code.length === 4) {
      this.hud.setRoomCode(code);
      this.hud.setNetStatus(`房间 ${code} · 选好车后点加入房间`);
    }
  }

  private createRoom(): void {
    this.joinRoom(randomRoomCode(), true);
  }

  private joinRoom(rawCode: string, host = false): void {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== 4) {
      this.hud.setNetStatus("房间号是 4 位字母或数字");
      return;
    }
    unlockAudio();
    this.closeRoom();
    this.seenHits.clear();
    this.remotes.clear();
    const url = new URL(location.href);
    url.searchParams.set("room", code);
    history.replaceState(null, "", url);
    this.hud.setRoomCode(code);
    this.hud.showCopy(true);
    this.hud.showFallback(true);
    this.hud.showBegin("hidden");
    this.hud.setNetStatus(`房间 ${code} · 正在连接`);
    this.room = new RoomClient(code, host, {
      onStatus: (text) => {
        if (this.phase === "menu") this.hud.setNetStatus(text);
      },
      onRoster: (_count, canStart, hosting) => {
        if (this.phase !== "menu") return;
        if (!hosting) this.hud.showBegin("hidden");
        else this.hud.showBegin(canStart ? "ready" : "need");
      },
      onStart: (mine, others, slot) => this.startOnline(mine, others, slot),
      onState: (userId, pose) => {
        const remote = this.remotes.get(userId);
        if (remote) remote.pose = pose;
      },
      onFire: (userId, fire) => this.spawnRemoteShell(userId, fire),
      onHit: (hit) => this.receiveHit(hit),
      onCover: (cover) => this.receiveCover(cover),
      onPeerGone: (userId) => this.removeRemote(userId),
      onLeave: () => {
        if (this.suppressLeave) {
          this.suppressLeave = false;
          return;
        }
        if (this.phase === "play" || this.phase === "ending") this.opponentLeft();
      },
    });
    this.room.sendReady(this.hud.selected);
  }

  private copyRoomLink(): void {
    const code = this.room?.code;
    if (!code) return;
    const url = new URL(location.href);
    url.searchParams.set("room", code);
    void navigator.clipboard?.writeText(url.toString()).then(
      () => this.hud.setNetStatus(`已复制链接 · 房间 ${code}`),
      () => this.hud.setNetStatus(`房间 ${code} · 请手动复制地址栏链接`),
    );
  }

  private closeRoom(): void {
    if (this.room) this.suppressLeave = true;
    this.room?.close();
    this.room = null;
    for (const remote of this.remotes.values()) remote.tank.dispose(this.scene);
    this.remotes.clear();
    this.hud.showCopy(false);
    this.hud.showBegin("hidden");
    this.hud.showFallback(false);
  }

  private startOnline(myClass: TankClassId, others: NetCombatant[], slot: number): void {
    unlockAudio();
    this.clearMatch();
    this.world.restore();
    this.mode = "net";
    this.playerClass = myClass;
    this.hud.select(myClass);
    const player = new Tank(TANKS[myClass], "player");
    this.selfNetId = this.room?.userId ?? "";
    player.netId = this.selfNetId;
    const mine = SPAWNS[slot % SPAWNS.length];
    player.spawn(mine.x, mine.z, mine.yaw);
    this.scene.add(player.root);
    for (const other of others) {
      const tank = new Tank(TANKS[other.classId], "enemy");
      tank.netId = other.userId;
      tank.label = `敌${other.slot + 1} · ${tank.def.name}`;
      const spot = SPAWNS[other.slot % SPAWNS.length];
      tank.spawn(spot.x, spot.z, spot.yaw);
      this.scene.add(tank.root);
      this.remotes.set(other.userId, { tank, pose: null });
    }
    this.player = player;
    this.enemy = null;
    this.camYaw = mine.yaw;
    this.stats = emptyStats();
    this.log = [];
    this.result = null;
    this.ending = 0;
    this.camKick.set(0, 0, 0);
    this.netAcc = 0;
    this.seenHits.clear();
    this.camPitch = -0.06;
    this.camSmoothReady = false;
    this.suppressFire = true;
    this.fireEdge = false;
    this.keys.clear();
    this.phase = "play";
    this.camBlend = 0;
    this.placeCamera(0);
    this.hud.showBegin("hidden");
    this.hud.showPlay();
    this.clock.getDelta();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.renderer.domElement.focus();
    this.grabKeys();
  }

  private opponentLeft(): void {
    if (this.result) return;
    this.result = "win";
    this.phase = "end";
    this.releasePointer();
    this.releaseKeySink();
    this.hud.showEnd("win", "场上已经没有其他玩家", [
      ["造成伤害", String(this.stats.dealt)],
      ["承受伤害", String(this.stats.taken)],
      ["击穿", String(this.stats.pen)],
      ["跳弹", String(this.stats.bounce)],
      ["未击穿", String(this.stats.block)],
    ], "其他玩家离开");
  }

  private removeRemote(userId: string): void {
    const remote = this.remotes.get(userId);
    if (!remote) return;
    remote.tank.dispose(this.scene);
    this.remotes.delete(userId);
    if (this.remotes.size === 0 && (this.phase === "play" || this.phase === "ending")) this.opponentLeft();
  }

  private spawnRemoteShell(userId: string, fire: { x: number; y: number; z: number; dx: number; dy: number; dz: number }): void {
    const remote = this.remotes.get(userId);
    if (!remote || this.phase !== "play") return;
    _muzzle.set(fire.x, fire.y, fire.z);
    _shot.set(fire.dx, fire.dy, fire.dz);
    if (_shot.lengthSq() < 1e-6 || remote.tank.directionOutsideArc(_shot)) return;
    const shell = new Shell(remote.tank, _muzzle, _shot);
    shell.gameplay = false;
    this.scene.add(shell.group);
    this.shells.push(shell);
  }

  private receiveHit(hit: NetHit): void {
    if (!this.player || this.phase !== "play") return;
    if (this.seenHits.has(hit.shellId)) return;
    if (!(hit.plate in PLATE_LABEL)) return;
    this.seenHits.add(hit.shellId);
    const shooter = this.remotes.get(hit.fromId);
    const damage = Math.max(0, Math.min(shooter?.tank.def.damage ?? 490, hit.damage));
    const target = hit.targetId === this.selfNetId ? this.player : this.remotes.get(hit.targetId)?.tank;
    if (!target?.alive) return;
    const detail =
      hit.outcome === "bounce"
        ? `${Math.round(hit.angle)}° · ${PLATE_LABEL[hit.plate]}`
        : hit.outcome === "pen"
          ? `-${damage} · ${PLATE_LABEL[hit.plate]} · 等效 ${Math.round(hit.effective)} / 穿深 ${Math.round(hit.penetration)}`
          : `等效 ${Math.round(hit.effective)} / 穿深 ${Math.round(hit.penetration)} · ${PLATE_LABEL[hit.plate]}`;
    target.flashHit(hit.outcome);
    const floater = hit.outcome === "pen" ? `击穿 -${damage}` : outcomeLabel(hit.outcome);
    this.hud.addFloater(target.position.x, target.position.y + 0.4, target.position.z, floater, hit.outcome);
    this.sparks.stamp(target.position.clone().setY(target.position.y + 0.4), hit.outcome);
    this.pushLog(formatCombatLog({
      shooter: shooter?.tank.displayName ?? "敌方",
      target: target.displayName,
      outcome: hit.outcome,
      plate: hit.plate,
      damage,
      angle: hit.angle,
      effective: hit.effective,
      penetration: hit.penetration,
    }));
    if (hit.outcome === "pen") {
      target.hpLock = performance.now() + 700;
      if (target === this.player) {
        const lethal = this.player.hp - damage <= 0;
        this.hud.flashCallout("in", lethal ? "被击毁" : "被击穿", detail, "hurt");
        this.hud.pulseVignette(0.75);
        if (shooter) this.showIncomingDir(shooter.tank);
        this.addKick(0.09, 0.05);
        playPen();
        this.applyDamage(this.player, damage, "enemy");
      } else {
        playPen();
      }
    } else if (hit.outcome === "bounce") {
      if (target === this.player) this.hud.flashCallout("in", "敌弹跳弹", detail, "bounce");
      playBounce();
    } else {
      if (target === this.player) this.hud.flashCallout("in", "未被击穿", detail, "block");
      playBlock();
    }
  }

  private pause(): void {
    if (this.phase !== "play") return;
    this.phase = "paused";
    this.hud.setPaused(true);
    this.releasePointer();
  }

  private resume(): void {
    if (this.phase !== "paused") return;
    this.phase = "play";
    this.hud.setPaused(false);
    this.clock.getDelta();
    this.grabKeys();
    if (!this.overhead) this.requestLock();
  }

  private finishMatch(): void {
    if (!this.player || !this.result) return;
    if (this.mode === "bot" && !this.enemy) return;
    this.phase = "end";
    this.releasePointer();
    this.releaseKeySink();
    const self = this.player.def;
    const sub =
      this.mode === "net"
        ? this.result === "win"
          ? "场上其他坦克都已经被击毁"
          : this.result === "loss"
            ? `你的${self.role}「${self.name}」已被击毁`
            : "混战结束"
        : this.result === "win"
          ? "场上的敌方坦克都已被击毁"
          : this.result === "loss"
            ? `你的${self.role}「${self.name}」已被击毁`
            : "双方同时被击毁";
    const seconds = Math.max(0, Math.round(MATCH_SECONDS - this.matchLeft));
    const score = matchScore({ kills: this.kills, dealt: this.stats.dealt, seconds, result: this.result });
    const next = { score, kills: this.kills, seconds };
    const store = browserStore();
    const local = previewResult(store, next);
    const rows: Array<[string, string]> = [
      ["得分", String(score)],
      ["击毁", `${this.kills}/${KILL_GOAL}`],
      ["用时", `${seconds} 秒`],
      ["最高", String(local.best.score)],
      ["排名", `第 ${local.rank} 名`],
      ["击穿", String(this.stats.pen)],
      ["跳弹", String(this.stats.bounce)],
    ];
    this.hud.showEnd(this.result, sub, rows, undefined, local.lines);
    const shown = this.result;
    void deadline(publishResult(hostLib(), store, next), 500, local).then((remote) => {
      if (this.disposed || this.phase !== "end" || this.result !== shown) return;
      const ranked = remote.rank == null ? rows : rows.map(([key, value]) => (key === "最高" ? [key, String(remote.best.score)] : key === "排名" ? [key, `第 ${remote.rank} 名`] : [key, value])) as Array<[string, string]>;
      this.hud.showEnd(shown, sub, ranked, undefined, remote.lines);
    });
  }

  private checkEnd(): void {
    if (!this.player) return;
    if (this.mode === "net") {
      const others = [...this.remotes.values()].map((remote) => remote.tank);
      if (others.length === 0) return;
      const othersAlive = others.some((tank) => tank.alive);
      if (this.player.alive && othersAlive) return;
      if (this.result) return;
      if (!this.player.alive && othersAlive) this.result = "loss";
      else if (this.player.alive) this.result = "win";
      else this.result = "draw";
    } else {
      if (this.result || this.player.alive) return;
      this.result = "loss";
    }
    if (this.phase === "play") {
      this.phase = "ending";
      this.ending = 1.15;
      this.releasePointer();
    }
  }

  private spawnShell(tank: Tank): Shell {
    this.shotDirection(tank, _shot);
    const spread = tank.team === "player" ? Math.min(0.2, tank.bloom) : tank.bloom + 1.15;
    deviate(_shot, spread, _shot);
    tank.muzzlePosition(_muzzle);
    _muzzle.addScaledVector(_shot, 0.35);
    const ground = terrainHeight(_muzzle.x, _muzzle.z);
    if (_muzzle.y < ground + 0.2) _muzzle.y = ground + 0.25;
    const shell = new Shell(tank, _muzzle, _shot);
    const prefix = this.mode === "net" && this.selfNetId ? this.selfNetId : tank.team;
    shell.id = `${prefix}-${++this.shellSeq}`;
    this.scene.add(shell.group);
    this.shells.push(shell);
    this.sparks.muzzle(_muzzle, _shot, tank.team === "player" ? 0xffc14a : 0xff5a36);
    playFire(tank.def.caliber >= 110);
    if (tank.team === "player") {
      pulseHaptic("fire");
      this.addKick(0, 0.04 + tank.def.caliber / 3200);
    }
    return shell;
  }

  private updateShells(dt: number): void {
    for (const shell of this.shells) {
      if (!shell.alive) continue;
      shell.age += dt;
      if (shell.age > 3.4) {
        shell.alive = false;
        continue;
      }
      const dist = shell.velocity.length() * dt;
      _shot.copy(shell.velocity).normalize();
      const pad = shell.gameplay && shell.owner.team === "player" ? PLAYER_HIT_PAD : 0;
      const hit = this.raycast(shell.position, _shot, dist + 0.02, shell.owner, 0, pad);
      if (hit) {
        shell.position.copy(hit.point);
        if (shell.gameplay) this.resolveHit(shell, hit);
        else this.sparks.burst(hit.point, 0xf0d7a2, 8, 5, 0.35);
        shell.alive = false;
      } else {
        shell.position.addScaledVector(shell.velocity, dt);
        shell.velocity.y -= SHELL_GRAVITY * dt;
        if (Math.abs(shell.position.x) > 68 || Math.abs(shell.position.z) > 68 || shell.position.y < -4) {
          shell.alive = false;
        }
      }
      shell.sync();
    }
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const shell = this.shells[i];
      if (!shell.alive) {
        this.scene.remove(shell.group);
        shell.dispose();
        this.shells.splice(i, 1);
      }
    }
  }

  private strikeCover(index: number, shell: Shell, point: THREE.Vector3): void {
    const damage = shell.owner.def.damage;
    const result = damageCover(index, shell.id, damage);
    if (!result.applied) {
      this.sparks.burst(point, 0xf0d7a2, 8, 4, 0.3);
      playBlock();
      return;
    }
    this.presentCover(index, result.hp, result.destroyed, point, shell.owner.team === "player");
    if (this.mode === "net") {
      this.room?.send({ type: "cover", index, shellId: shell.id, damage });
    }
  }

  private receiveCover(cover: { index: number; shellId: string; damage: number }): void {
    const result = damageCover(cover.index, cover.shellId, cover.damage);
    if (!result.applied) return;
    const obstacle = OBSTACLES[cover.index];
    const point = new THREE.Vector3(obstacle?.x ?? 0, Math.min(1.4, (obstacle?.h ?? 1) * 0.45), obstacle?.z ?? 0);
    this.presentCover(cover.index, result.hp, result.destroyed, point, false);
  }

  private presentCover(index: number, hp: number, destroyed: boolean, point: THREE.Vector3, local: boolean): void {
    this.world.showCover(index, hp, destroyed);
    if (destroyed) {
      playCoverBreak();
      this.sparks.burst(point, 0xd8b48a, 16, 7, 0.55);
      if (local) this.hud.addFloater(point.x, point.y + 0.6, point.z, "掩体倒塌", "block");
      return;
    }
    playCoverHit();
    this.sparks.burst(point, 0xe7d7b0, 8, 4, 0.35);
    if (local) this.hud.addFloater(point.x, point.y + 0.4, point.z, "掩体", "block");
  }

  private resolveHit(shell: Shell, hit: RayHit): void {
    if (hit.kind === "obstacle" && hit.cover !== undefined) {
      this.strikeCover(hit.cover, shell, hit.point);
      return;
    }
    if (hit.kind !== "tank" || !hit.tank || !hit.plate || !hit.tank.alive) {
      this.sparks.burst(hit.point, 0xf0d7a2, 16, 8, 0.55);
      if (shell.owner.team === "player") {
        this.hud.addFloater(hit.point.x, hit.point.y + 0.5, hit.point.z, "落点", "block");
      }
      playBlock();
      return;
    }
    const tank = hit.tank;
    const shotDir = shell.velocity.clone().normalize();
    if (shell.owner.directionOutsideArc(shotDir)) {
      this.sparks.burst(hit.point, 0xf0d7a2, 8, 4, 0.3);
      return;
    }
    const normal = hit.normal.clone();
    if (normal.dot(shotDir) > 0) normal.multiplyScalar(-1);
    const angle = impactAngleDeg(shotDir, normal);
    const result = resolveImpact({
      nominal: tank.nominalOf(hit.plate),
      angleDeg: angle,
      penetration: shell.owner.def.penetration,
      caliber: shell.owner.def.caliber,
      damage: shell.owner.def.damage,
    });
    tank.flashHit(result.outcome);
    const floater = result.outcome === "pen" ? `击穿 -${result.damage}` : outcomeLabel(result.outcome);
    this.hud.addFloater(hit.point.x, hit.point.y + 0.4, hit.point.z, floater, result.outcome);
    this.pushLog(formatCombatLog({
      shooter: shell.owner.displayName,
      target: tank.displayName,
      outcome: result.outcome,
      plate: hit.plate,
      damage: result.damage,
      angle: result.angleDeg,
      effective: result.effective,
      penetration: result.penetration,
    }));

    const detail =
      result.outcome === "bounce"
        ? `${Math.round(result.angleDeg)}° · ${PLATE_LABEL[hit.plate]}`
        : result.outcome === "pen"
          ? `-${result.damage} · ${PLATE_LABEL[hit.plate]} · 等效 ${Math.round(result.effective)} / 穿深 ${Math.round(result.penetration)}`
          : `等效 ${Math.round(result.effective)} / 穿深 ${Math.round(result.penetration)} · ${PLATE_LABEL[hit.plate]}`;

    if (this.mode === "net" && shell.owner.team === "player" && tank.team === "enemy") {
      tank.hpLock = performance.now() + 700;
      this.room?.send({
        type: "hit",
        shellId: shell.id,
        targetId: tank.netId,
        plate: hit.plate,
        outcome: result.outcome,
        damage: result.damage,
        angle: result.angleDeg,
        effective: result.effective,
        penetration: result.penetration,
        nominal: result.nominal,
      });
    }

    if (shell.owner.team === "player") {
      if (result.outcome === "pen") this.stats.pen += 1;
      else if (result.outcome === "bounce") this.stats.bounce += 1;
      else this.stats.block += 1;
      const lethal = result.damage > 0 && tank.hp - result.damage <= 0;
      if (lethal) {
        this.streak += 1;
        this.kills += 1;
        if (this.mode === "bot" && this.kills >= KILL_GOAL && !this.result) {
          this.result = "win";
          this.phase = "ending";
          this.ending = 1.2;
          this.releasePointer();
        }
      }
      const banner = lethal
        ? (["击毁", "双杀", "三杀", "超神"] as const)[Math.min(this.streak, 4) - 1]
        : result.outcome === "pen"
          ? "击穿"
          : result.outcome === "bounce"
            ? "跳弹"
            : "没打穿";
      this.hud.flashImpact(banner, lethal ? "kill" : result.outcome);
      this.hud.flashCallout("out", banner, detail, lethal ? "pen" : result.outcome);
      if (lethal) {
        this.hud.pulseVignette(0.9);
        this.addKick(0.08, 0.22);
        this.sparks.burst(hit.point.clone(), 0xffe14a, 32, 13, 1);
      } else if (result.outcome === "pen") this.hud.pulseVignette(0.28);
    } else if (tank.team === "player") {
      const hurt = result.outcome === "pen";
      this.hud.flashCallout("in", hurt ? "被击穿" : result.outcome === "bounce" ? "敌弹跳弹" : "未被击穿", detail, hurt ? "hurt" : result.outcome);
      if (hurt) {
        this.hud.pulseVignette(0.75);
        this.showIncomingDir(shell.owner);
        this.addKick(0.09, 0.05);
        if (tank.hp - result.damage <= 0) this.streak = 0;
      }
    }

    const killing = result.damage > 0 && tank.hp - result.damage <= 0;
    if (killing) pulseHaptic("destroy");
    else if (result.outcome === "pen") pulseHaptic(tank.team === "player" ? "hurt" : "hit");
    else if (result.outcome === "bounce") pulseHaptic("bounce");
    if (result.outcome === "pen") {
      playPen();
      this.sparks.stamp(hit.point, "pen");
      this.applyDamage(tank, result.damage, shell.owner.team);
    } else if (result.outcome === "bounce") {
      playBounce();
      this.sparks.stamp(hit.point, "bounce");
    } else {
      playBlock();
      this.sparks.stamp(hit.point, "block");
    }
  }

  private pushLog(line: string): void {
    this.log.unshift(line);
    this.log = this.log.slice(0, 6);
  }

  private applyDamage(tank: Tank, amount: number, from: "player" | "enemy"): void {
    if (!tank.alive || amount <= 0) return;
    const applied = Math.min(amount, tank.hp);
    if (from === "player") this.stats.dealt += applied;
    else this.stats.taken += applied;
    tank.hp -= applied;
    if (tank.hp > 0) return;
    tank.destroy();
    playDeath();
    this.sparks.burst(tank.position.clone().setY(tank.position.y + 1.3), 0xff5a2a, 42, 16, 1.15);
  }

  private showIncomingDir(shooter: Tank): void {
    if (!this.player) return;
    const dx = shooter.position.x - this.player.position.x;
    const dz = shooter.position.z - this.player.position.z;
    const rel = Math.atan2(dx, dz) - this.camYaw;
    this.hud.showHitDir(rel);
  }

  private opponents(): Tank[] {
    if (this.mode === "net") return [...this.remotes.values()].map((remote) => remote.tank);
    return this.practice.map((foe) => foe.tank);
  }

  private syncHud(): void {
    const player = this.player;
    if (!player) return;
    const foes = this.opponents();
    if (this.mode === "bot" && foes.length === 0) return;
    this.hud.setPlayer(player.displayName, player.hp, player.maxHp, player.reload, player.def.reload * player.reloadScale, player.speed);
    this.hud.setWorldBars(
      foes.map((enemy) => {
        const bar = this.project(enemy.position.x, enemy.position.y + 3.2, enemy.position.z);
        return {
          name: enemy.displayName,
          hp: enemy.hp,
          max: enemy.def.hp,
          x: bar.x,
          y: bar.y,
          visible: enemy.alive && !bar.behind && this.hasLos(player, enemy),
        };
      }),
    );
    this.hud.setRoster([
      { name: player.displayName, hp: player.hp, max: player.maxHp, alive: player.alive, self: true },
      ...foes.map((enemy) => ({ name: enemy.displayName, hp: enemy.hp, max: enemy.def.hp, alive: enemy.alive })),
    ]);
    const readout = this.readout(player);
    this.hud.setReadout(readout.full, readout.short);
    this.hud.setPenHint(this.penHint(player));
    this.hud.setLock(this.lockMark());
    this.hud.setLog(this.log);
    this.placeGunMark(player);
    this.hud.drawMini(
      { x: player.position.x, z: player.position.z, yaw: player.hullYaw },
      foes.map((enemy) => ({ x: enemy.position.x, z: enemy.position.z, yaw: enemy.hullYaw, alive: enemy.alive })),
      this.shells.map((shell) => ({ x: shell.position.x, z: shell.position.z, team: shell.owner.team })),
    );
    this.hud.placeFloaters((x, y, z) => this.project(x, y, z));
  }

  private readout(player: Tank): { full: string; short: string } {
    this.shotDirection(player, _barrel);
    player.muzzlePosition(_muzzle);
    const hit = this.raycast(_muzzle, _barrel, 170, player, 0, PLAYER_HIT_PAD);
    const dist = hit ? hit.distance : _muzzle.distanceTo(this.cameraAimPoint());
    const range = Math.round(dist);
    const drop = 0.5 * SHELL_GRAVITY * (dist / SHELL_SPEED) ** 2;
    const lines = [`${range} 米 · 下坠 ${drop.toFixed(1)} 米`];
    if (player.alignError > AIM_FOLLOW_RAD) lines.push("炮口未对齐");
    if (hit?.kind === "tank" && hit.tank && hit.plate && hit.tank.alive) {
      const nominal = hit.tank.nominalOf(hit.plate);
      const angle = impactAngleDeg(_barrel, hit.normal);
      const result = resolveImpact({
        nominal,
        angleDeg: angle,
        penetration: player.def.penetration,
        caliber: player.def.caliber,
        damage: player.def.damage,
      });
      lines.push(`${PLATE_LABEL[hit.plate]} ${nominal} mm`);
      lines.push(`入射 ${Math.round(angle)}° · 等效 ${Math.round(result.effective)}`);
      lines.push(`穿深 ${player.def.penetration} · ${outcomeLabel(result.outcome)}`);
    } else if (hit?.kind === "obstacle") lines.push("弹着点 · 掩体");
    else lines.push("弹着点 · 地面");
    let short = `${range}米`;
    if (hit?.kind === "tank" && hit.tank && hit.plate && hit.tank.alive) {
      const word = lines[lines.length - 1].includes("击穿") && !lines[lines.length - 1].includes("未击穿")
        ? "可穿"
        : lines[lines.length - 1].includes("跳弹")
          ? "难穿"
          : "吃力";
      short = `${hit.tank.displayName} · ${range}米 · ${word}`;
    } else if (hit?.kind === "obstacle") short = `${range}米 · 掩体`;
    return { full: lines.join("\n"), short };
  }

  private penHint(player: Tank): { text: string; kind: string } | null {
    this.shotDirection(player, _barrel);
    player.muzzlePosition(_muzzle);
    const hit = this.raycast(_muzzle, _barrel, 170, player, 0, PLAYER_HIT_PAD);
    if (hit?.kind !== "tank" || !hit.tank || !hit.plate || !hit.tank.alive) return null;
    const result = resolveImpact({
      nominal: hit.tank.nominalOf(hit.plate),
      angleDeg: impactAngleDeg(_barrel, hit.normal),
      penetration: player.def.penetration,
      caliber: player.def.caliber,
      damage: player.def.damage,
    });
    if (result.outcome === "pen") return { text: "能打穿", kind: "pen" };
    if (result.outcome === "bounce") return { text: "会跳弹", kind: "bounce" };
    return { text: "吃力", kind: "hard" };
  }

  private lockMark(): { x: number; y: number } | null {
    const target = this.autoAim ? this.lockTarget : null;
    if (!target?.alive) return null;
    target.aimPivot(_aim);
    const p = this.project(_aim.x, _aim.y, _aim.z);
    if (p.behind) return null;
    return { x: p.x, y: p.y };
  }

  private placeGunMark(player: Tank): void {
    player.muzzlePosition(_muzzle);
    player.barrelDirection(_barrel);
    const aim = this.cameraAimPoint();
    const dist = this.overhead ? 36 : Math.max(8, _muzzle.distanceTo(aim));
    _proj.copy(_muzzle).addScaledVector(_barrel, dist);
    const p = this.project(_proj.x, _proj.y, _proj.z);
    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    const off = Math.hypot(p.x - width / 2, p.y - height / 2);
    const aimPoint = this.overhead ? this.project(_proj.x, _proj.y, _proj.z) : null;
    this.hud.setCrosshair(player.bloom, player.reload <= 0, aimPoint && !aimPoint.behind ? { x: aimPoint.x, y: aimPoint.y } : null, false);
    this.hud.setGunMark(p.x, p.y, false);
    void off;
  }

  private cameraAimPoint(): THREE.Vector3 {
    this.camera.getWorldDirection(_look);
    const hit = this.raycast(this.camera.position, _look, 180, this.player, 0, PLAYER_HIT_PAD);
    if (hit) return _aim.copy(hit.point);
    return _aim.copy(this.camera.position).addScaledVector(_look, 90);
  }

  /** Where this tank's next shell will travel, before random spread. */
  private shotDirection(tank: Tank, out: THREE.Vector3): void {
    tank.barrelDirection(out);
  }

  private applyLook(player: Tank, dt: number, aimScale: number): void {
    const look = this.hud.consumeLook();
    if (this.overhead) {
      this.mouseX = 0;
      this.mouseY = 0;
      this.aimOverhead(player);
      this.camPitch = 0;
      this.trackLockedEnemy(player, dt);
      player.outOfArc = false;
      return;
    }
    let dyaw = (this.mouseX * 0.00215 + look.x * 0.0034) * aimScale;
    let dpitch = -(this.mouseY * 0.0018 + look.y * 0.0028) * aimScale;
    this.mouseX = 0;
    this.mouseY = 0;
    if (this.keys.has("ArrowLeft")) dyaw -= 1.45 * aimScale * dt;
    if (this.keys.has("ArrowRight")) dyaw += 1.45 * aimScale * dt;
    if (this.keys.has("ArrowUp")) dpitch += 0.9 * aimScale * dt;
    if (this.keys.has("ArrowDown")) dpitch -= 0.9 * aimScale * dt;
    this.camYaw += dyaw;
    this.camPitch = clamp(this.camPitch + dpitch, player.def.depression, player.def.elevation);
    this.trackLockedEnemy(player, dt);
    player.outOfArc = false;
  }

  /** Stick to an enemy under the reticle. A drag that carries the aim off them lets go. */
  private trackLockedEnemy(player: Tank, dt: number): void {
    if (!this.autoAim) {
      this.lockTarget = null;
      this.lockGrace = 0;
      return;
    }
    const locked = this.lockTarget;
    if (locked) {
      const still = this.opponents().includes(locked) && locked.alive ? this.aimSolution(player, locked) : null;
      if (!still) {
        this.lockGrace += dt;
        if (this.lockGrace > 0.45 || !locked.alive) {
          this.lockTarget = null;
          this.lockGrace = 0;
        }
        return;
      }
      const off = aimError(this.camYaw, this.camPitch, still.yaw, still.pitch);
      if (off > LOCK_HOLD) {
        this.lockTarget = null;
        this.lockGrace = 0;
        return;
      }
      this.lockGrace = 0;
      this.placeAim(player, still.yaw, still.pitch, dt);
      return;
    }
    let best: { tank: Tank; yaw: number; pitch: number; err: number } | null = null;
    for (const foe of this.opponents()) {
      if (!foe.alive) continue;
      const aim = this.aimSolution(player, foe);
      if (!aim) continue;
      const err = aimError(this.camYaw, this.camPitch, aim.yaw, aim.pitch);
      if (err <= LOCK_ACQUIRE && (!best || err < best.err)) best = { tank: foe, ...aim, err };
    }
    if (!best) return;
    this.lockTarget = best.tank;
    this.lockGrace = 0;
    this.placeAim(player, best.yaw, best.pitch, dt);
  }

  private placeAim(player: Tank, yaw: number, pitch: number, dt: number): void {
    const next = trackTarget(this.camYaw, this.camPitch, yaw, pitch, dt);
    this.camYaw = next.yaw;
    this.camPitch = clamp(next.pitch, player.def.depression, player.def.elevation);
  }

  private aimSolution(player: Tank, foe: Tank): { yaw: number; pitch: number } | null {
    player.aimPivot(_muzzle);
    foe.aimPivot(_aim);
    const dist0 = _muzzle.distanceTo(_aim);
    if (dist0 < 2 || dist0 > 170) return null;
    _aim.addScaledVector(foe.velocity, Math.min(0.45, dist0 / SHELL_SPEED) * 0.7);
    _shot.copy(_aim).sub(_muzzle);
    const dist = _shot.length();
    if (dist < 1) return null;
    _shot.multiplyScalar(1 / dist);
    const blocked = this.raycast(_muzzle, _shot, dist + 0.35, player, 0);
    if (blocked && (blocked.kind !== "tank" || blocked.tank !== foe)) return null;
    const dx = _aim.x - _muzzle.x;
    const dy = _aim.y - _muzzle.y;
    const dz = _aim.z - _muzzle.z;
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.max(Math.hypot(dx, dz), 0.01)) };
  }

  /** Point the overhead gun at the cursor or the right-stick direction. The camera stays put. */
  private aimOverhead(player: Tank): void {
    const stick = this.hud.aimStick;
    if (stick.active && Math.hypot(stick.x, stick.y) > 16) {
      this.camYaw = Math.atan2(stick.x, -stick.y);
      return;
    }
    const ground = this.groundUnderPointer();
    if (!ground) return;
    this.camYaw = Math.atan2(ground.x - player.position.x, ground.z - player.position.z);
  }

  private groundUnderPointer(): { x: number; z: number } | null {
    if (!this.pointerSeen) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const ndcX = ((this.pointerX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((this.pointerY - rect.top) / rect.height) * 2 + 1;
    _proj.set(ndcX, ndcY, 0.5).unproject(this.camera);
    _shot.copy(_proj).sub(this.camera.position);
    if (Math.abs(_shot.y) < 1e-5) return null;
    const t = -this.camera.position.y / _shot.y;
    if (t < 0) return null;
    return { x: this.camera.position.x + _shot.x * t, z: this.camera.position.z + _shot.z * t };
  }

  /** Keep the gun on the shared aim. Yaw is free through a full circle. */
  private clampAimToHull(player: Tank): void {
    const local = Math.atan2(Math.sin(this.camYaw - player.hullYaw), Math.cos(this.camYaw - player.hullYaw));
    this.camYaw = player.hullYaw + local;
    player.localYaw = local;
    player.gunPitch = this.camPitch;
    player.outOfArc = false;
  }

  /** Default is hull-relative. Reticle and map-north stay optional. Stick axes match these keys. */
  private moveInput(player: Tank): { throttle: number; steer: number; follow: boolean } {
    const keyboard = this.keys.has("KeyW") || this.keys.has("KeyA") || this.keys.has("KeyS") || this.keys.has("KeyD");
    let sx = 0;
    let sy = 0;
    if (keyboard) {
      if (this.keys.has("KeyW")) sy += 1;
      if (this.keys.has("KeyS")) sy -= 1;
      if (this.keys.has("KeyA")) sx -= 1;
      if (this.keys.has("KeyD")) sx += 1;
    } else {
      sx = this.hud.touch.steer;
      sy = this.hud.touch.throttle;
    }
    return playerOrder(this.driveStyle, player.hullYaw, this.camYaw, sx, sy);
  }

  private chaseSpeedRatio(): number {
    const player = this.player;
    if (!player || !player.alive || this.phase !== "play") return 0;
    const top = Math.max(0.5, player.def.topSpeed * player.speedScale);
    return clamp(player.speed / top, -1, 1);
  }

  private chaseNow(zoomed: boolean): ChaseFrame {
    const frame = chaseFrame(this.camera.aspect || 1.6);
    const calm = this.reducedMotion || this.overhead || zoomed;
    return chaseBreath(frame, calm ? 0 : this.chaseSpeedRatio(), calm);
  }

  private lookDirection(out: THREE.Vector3): THREE.Vector3 {
    if (this.player && this.phase !== "menu") return this.player.barrelDirection(out);
    const cp = Math.cos(this.camPitch);
    return out.set(Math.sin(this.camYaw) * cp, Math.sin(this.camPitch), Math.cos(this.camYaw) * cp);
  }

  private addKick(x: number, y: number): void {
    if (this.reducedMotion) return;
    this.camKick.x = clamp(this.camKick.x + x, -0.22, 0.22);
    this.camKick.y = clamp(this.camKick.y + y, -0.04, 0.16);
  }

  private toggleOverhead(): void {
    this.overhead = !this.overhead;
    this.hud.setOverhead(this.overhead);
    if (!this.overhead) this.hud.setDriveStyle(this.driveStyle);
  }

  private placeCamera(dt: number): void {
    if (!this.player) return;
    if (this.overhead) {
      this.placeOverhead(dt);
      return;
    }
    this.camera.up.set(0, 1, 0);
    const px = this.player.position.x;
    const py = this.player.position.y;
    const pz = this.player.position.z;
    this.lookDirection(_look);
    const zoomed = this.phase === "play" && (this.zoomHold || this.zoomLatched);
    const frame = this.chaseNow(zoomed);
    _aim.set(px, py + frame.pivotLift, pz);
    const flat = Math.hypot(_look.x, _look.z);
    if (frame.lead > 0 && flat > 0.05) {
      _aim.x += (_look.x / flat) * frame.lead;
      _aim.z += (_look.z / flat) * frame.lead;
    }
    if (!this.camSmoothReady || dt <= 0 || this.reducedMotion) {
      this.camPivot.copy(_aim);
      this.camVel.set(0, 0, 0);
      this.camSmoothReady = true;
    } else {
      const omega = 12;
      _proj.copy(_aim).sub(this.camPivot).multiplyScalar(omega * omega);
      _proj.addScaledVector(this.camVel, -2 * omega);
      this.camVel.addScaledVector(_proj, dt);
      this.camPivot.addScaledVector(this.camVel, dt);
    }
    _proj.copy(this.camPivot).addScaledVector(_look, -frame.distance);
    _proj.y += frame.height;
    _shot.copy(_proj).sub(this.camPivot);
    const backLen = _shot.length();
    if (backLen > 0.001) _shot.multiplyScalar(1 / backLen);
    const blocked = backLen > 0.001 ? this.world.rayStatic(this.camPivot, _shot, backLen) : null;
    let desired = backLen;
    if (blocked && blocked.distance < backLen - 0.25) desired = Math.max(1.8, blocked.distance - 0.45);
    const distRate = desired < this.camDist ? 8 : 5.5;
    if (dt <= 0) this.camDist = desired;
    else this.camDist += (desired - this.camDist) * (1 - Math.exp(-dt * distRate));
    this.camera.position.copy(this.camPivot).addScaledVector(_shot, this.camDist);
    this.keepCameraClear();
    if (!this.reducedMotion && this.camKick.lengthSq() > 1e-8) {
      _right.set(-_look.z, 0, _look.x);
      if (_right.lengthSq() > 1e-6) {
        _right.normalize();
        this.camera.position.addScaledVector(_right, this.camKick.x);
      }
      this.camera.position.y += this.camKick.y;
      const decay = Math.exp(-dt * 9);
      this.camKick.multiplyScalar(decay);
    }
    this.lookDirection(_look);
    _forward.copy(this.camera.position);
    _basis.copy(_forward).add(_look);
    if (this.camBlend < 1) {
      this.camBlend = Math.min(1, this.camBlend + (dt <= 0 ? 0 : dt * 1.8));
      const t = this.camBlend * this.camBlend * (3 - 2 * this.camBlend);
      this.camera.position.lerpVectors(this.menuEye, _forward, t);
      _aim.lerpVectors(this.menuLook, _basis, t);
      this.camera.lookAt(_aim);
      return;
    }
    this.camera.lookAt(_basis);
  }

  private ensurePreview(id: TankClassId): void {
    if (this.preview?.def.id === id) return;
    this.preview?.dispose(this.scene);
    const tank = new Tank(TANKS[id], "player");
    tank.spawn(0, 0, 0.55);
    this.scene.add(tank.root);
    this.preview = tank;
  }

  private posePreview(): void {
    const tank = this.preview;
    if (!tank) return;
    tank.hullYaw = 0.45 + Math.sin(this.menuTime * 0.45) * 0.28;
    tank.localYaw = Math.sin(this.menuTime * 0.3) * 0.18;
    tank.refreshPose();
  }

  private placeMenuCamera(): void {
    const aspect = this.camera.aspect || 1;
    const portrait = aspect < 0.9;
    const frame = chaseFrame(aspect);
    this.camera.fov = frame.fov;
    this.zoomFov = frame.fov;
    this.camera.updateProjectionMatrix();
    this.camera.up.set(0, 1, 0);
    this.menuEye.set(portrait ? 7.2 : 9.5, portrait ? 4.6 : 4.4, portrait ? -10.5 : -12);
    this.menuLook.set(0, portrait ? 2.15 : 1.35, 0);
    this.camera.position.copy(this.menuEye);
    this.camera.lookAt(this.menuLook);
  }

  /** North-up view of the whole arena. Yaw stays fixed; only the gun turns. */
  private placeOverhead(dt: number): void {
    void dt;
    const half = 55;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    const aspect = Math.max(0.35, this.camera.aspect);
    const height = Math.max(half / tan, half / (tan * aspect)) * 1.05 * this.overheadZoom;
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0, height, 0);
    this.camera.lookAt(0, 0, 0);
  }

  private keepCameraClear(): void {
    if (!this.player) return;
    const homeX = this.player.position.x;
    const homeY = this.player.position.y + 3.8;
    const homeZ = this.player.position.z;
    const camera = this.camera.position;
    for (let i = 0; i < 5; i++) {
      if (!pointBlocked(camera.x, camera.y, camera.z)) break;
      camera.x += (homeX - camera.x) * 0.45;
      camera.y += (homeY - camera.y) * 0.45;
      camera.z += (homeZ - camera.z) * 0.45;
    }
    const ground = terrainHeight(camera.x, camera.z) + 0.85;
    if (camera.y < ground) camera.y = ground;
  }

  private hasLos(from: Tank, to: Tank): boolean {
    from.aimPivot(_muzzle);
    to.aimPivot(_barrel);
    _shot.copy(_barrel).sub(_muzzle);
    const dist = _shot.length();
    if (dist < 0.5) return true;
    _shot.multiplyScalar(1 / dist);
    const hit = this.raycast(_muzzle, _shot, dist + 0.2, from, 0);
    return !!hit && hit.kind === "tank" && hit.tank === to;
  }

  private raycast(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    ignore: Tank | null,
    minDist: number,
    pad = 0,
  ): RayHit | null {
    _basis.copy(dir);
    if (_basis.lengthSq() < 1e-8) return null;
    _basis.normalize();
    let best: RayHit | null = null;
    const consider = (hit: RayHit | null) => {
      if (!hit || hit.distance < minDist || hit.distance > maxDist) return;
      if (!best || hit.distance < best.distance) best = hit;
    };
    const solid = this.world.rayStatic(origin, _basis, maxDist);
    if (solid) {
      consider({
        distance: solid.distance,
        point: solid.point,
        normal: solid.normal,
        kind: solid.kind,
        cover: solid.cover,
      });
    }
    for (const tank of [this.player, ...this.opponents()]) {
      if (!tank || tank === ignore) continue;
      const hit = tank.raycast(origin, _basis, maxDist, pad);
      if (!hit) continue;
      consider({
        distance: hit.distance,
        point: hit.point,
        normal: hit.normal,
        kind: "tank",
        tank,
        plate: hit.plate,
      });
    }
    return best;
  }

  private project(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    _proj.set(x, y, z);
    this.camera.getWorldDirection(_forward);
    const behind = _proj.clone().sub(this.camera.position).dot(_forward) <= 0.2;
    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    _proj.project(this.camera);
    return {
      x: (_proj.x * 0.5 + 0.5) * width,
      y: (-_proj.y * 0.5 + 0.5) * height,
      behind,
    };
  }

  private clearMatch(): void {
    this.preview?.dispose(this.scene);
    this.preview = null;
    this.player?.dispose(this.scene);
    for (const foe of this.practice) foe.tank.dispose(this.scene);
    this.practice.length = 0;
    for (const remote of this.remotes.values()) remote.tank.dispose(this.scene);
    this.remotes.clear();
    this.player = null;
    this.enemy = null;
    for (const shell of this.shells) {
      this.scene.remove(shell.group);
      shell.dispose();
    }
    this.shells = [];
    this.sparks.clear();
  }

  private mouseDesktop(): boolean {
    return window.matchMedia("(pointer: fine)").matches;
  }

  private ensureKeySink(): HTMLInputElement {
    if (this.keySink) return this.keySink;
    const input = document.createElement("input");
    input.id = "key-sink";
    input.type = "text";
    input.readOnly = true;
    input.tabIndex = -1;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-hidden", "true");
    input.setAttribute("inputmode", "none");
    document.body.appendChild(input);
    this.keySink = input;
    return input;
  }

  // Keep a readonly field focused so desktop shortcuts that ignore text inputs still deliver D.
  private grabKeys(): void {
    if (!this.mouseDesktop()) return;
    if (this.phase !== "play" && this.phase !== "paused") return;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.id === "room-code") return;
    const sink = this.ensureKeySink();
    if (active === sink) return;
    sink.focus({ preventScroll: true });
  }

  private releaseKeySink(): void {
    if (this.keySink && document.activeElement === this.keySink) this.keySink.blur();
  }

  private lockHeldKeys(): void {
    const keyboard = (navigator as Navigator & {
      keyboard?: { lock?: (codes?: string[]) => Promise<void> };
    }).keyboard;
    if (!keyboard?.lock) return;
    void keyboard.lock(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]).catch(() => undefined);
  }

  private unlockHeldKeys(): void {
    const keyboard = (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard;
    keyboard?.unlock?.();
  }

  private requestLock(): void {
    const canvas = this.renderer.domElement;
    const pending = canvas.requestPointerLock();
    if (pending && typeof (pending as Promise<void>).catch === "function") {
      void (pending as Promise<void>).catch(() => undefined);
    }
  }

  private releasePointer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}

function emptyStats(): Stats {
  return { dealt: 0, taken: 0, pen: 0, bounce: 0, block: 0 };
}

function deviate(dir: THREE.Vector3, degrees: number, out: THREE.Vector3): void {
  out.copy(dir).normalize();
  if (degrees < 0.01) return;
  const rad = THREE.MathUtils.degToRad(degrees) * Math.sqrt(Math.random());
  const ang = Math.random() * Math.PI * 2;
  _up.set(0, 1, 0);
  if (Math.abs(out.y) > 0.92) _up.set(1, 0, 0);
  _right.crossVectors(out, _up).normalize();
  _basis.crossVectors(_right, out).normalize();
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  out.multiplyScalar(c);
  out.addScaledVector(_right, Math.cos(ang) * s);
  out.addScaledVector(_basis, Math.sin(ang) * s);
  out.normalize();
}
