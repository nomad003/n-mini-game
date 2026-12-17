import { createUserIdentity, joinRoom, type Room } from "trystero";
import type { HitOutcome, PlateId } from "./armor";
import type { TankClassId } from "./defs";
import { electHost, lobbyStatus } from "./lobby";

export const MAX_PLAYERS = 8;

export interface NetPose {
  x: number;
  y: number;
  z: number;
  hullYaw: number;
  localYaw: number;
  gunPitch: number;
  hp: number;
  alive: boolean;
  speed: number;
}

export interface NetFire {
  id: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface NetHit {
  shellId: string;
  targetId: string;
  fromId: string;
  plate: PlateId;
  outcome: HitOutcome;
  damage: number;
  angle: number;
  effective: number;
  penetration: number;
  nominal: number;
}

export interface NetCover {
  index: number;
  shellId: string;
  damage: number;
}

export interface NetCombatant {
  userId: string;
  classId: TankClassId;
  slot: number;
}

export interface RoomHandlers {
  onStatus: (text: string) => void;
  onRoster: (count: number, canStart: boolean, hosting: boolean) => void;
  onStart: (mine: TankClassId, others: NetCombatant[], slot: number) => void;
  onState: (userId: string, pose: NetPose) => void;
  onFire: (userId: string, fire: NetFire) => void;
  onHit: (hit: NetHit) => void;
  onCover: (cover: NetCover) => void;
  onPeerGone: (userId: string) => void;
  onLeave: () => void;
}

const CLASSES = new Set<TankClassId>(["heavy", "medium", "td"]);

export function randomRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

interface SeatRecord {
  classId: TankClassId;
  lead: number;
}

interface SeatMsg {
  classId: TankClassId;
  lead?: number;
}

export class RoomClient {
  readonly code: string;
  host: boolean;
  slot: number | null = null;
  get userId(): string {
    return this.selfId;
  }
  connected = false;
  private started = false;
  private selfId = "";
  private claimLead: number;
  private readonly seats = new Map<string, SeatRecord>();
  private room: Room | null = null;
  private sendState: ((pose: NetPose) => void) | null = null;
  private sendFire: ((fire: NetFire) => void) | null = null;
  private sendHit: ((hit: NetHit) => void) | null = null;
  private sendCover: ((cover: NetCover) => void) | null = null;
  private sendSeat: ((seat: SeatMsg) => void) | null = null;
  private sendBegin: ((msg: { players: { userId: string; classId: TankClassId }[] }) => void) | null = null;
  private sendPlaying: (() => void) | null = null;
  private seatTimer = 0;
  private leaveTimer = 0;

  constructor(
    code: string,
    host: boolean,
    private readonly handlers: RoomHandlers,
  ) {
    this.code = code;
    this.claimLead = host ? 2 : 0;
    this.host = host;
    void this.open();
  }

  sendReady(classId: TankClassId): void {
    this.rememberSeat(classId);
  }

  sendAgain(classId: TankClassId): void {
    this.started = false;
    this.rememberSeat(classId);
  }

  begin(): void {
    if (!this.host || this.started) return;
    const players = this.roster();
    if (players.length < 2 || players.length > MAX_PLAYERS) return;
    this.sendBegin?.({ players });
    this.applyBegin(players);
  }

  send(message: Record<string, unknown> & { type: string }): void {
    if (message.type === "ready" || message.type === "again") {
      if (message.type === "again") this.started = false;
      if (isClass(message.classId)) this.rememberSeat(message.classId);
      return;
    }
    if (message.type === "state") {
      const pose = poseFrom(message);
      if (pose) this.sendState?.(pose);
      return;
    }
    if (message.type === "fire") {
      const fire = fireFrom(message);
      if (fire) this.sendFire?.(fire);
      return;
    }
    if (message.type === "hit") {
      const hit = hitFrom(message);
      if (hit) this.sendHit?.(hit);
      return;
    }
    if (message.type === "cover") {
      const cover = coverFrom(message);
      if (cover) this.sendCover?.(cover);
    }
  }

  close(): void {
    window.clearInterval(this.seatTimer);
    window.clearTimeout(this.leaveTimer);
    void this.room?.leave();
    this.room = null;
    this.connected = false;
  }

  private async open(): Promise<void> {
    this.handlers.onStatus(`房间 ${this.code} · 正在连接`);
    try {
      const identity = await createUserIdentity();
      const room = joinRoom(
        {
          appId: "chenyao223001.ridge-tanks",
          password: this.code,
          maxUsers: MAX_PLAYERS,
          identity,
          relayConfig: {
            urls: [
              "wss://nos.lol",
              "wss://relay.primal.net",
              "wss://nostr.mom",
              "wss://bucket.coracle.social",
            ],
            warnOnRelayFailure: false,
          },
        },
        this.code,
      );
      this.room = room;
      const seat = room.makeAction<SeatMsg>("seat");
      const state = room.makeAction<NetPose>("pose");
      const fire = room.makeAction<NetFire>("fire");
      const hit = room.makeAction<NetHit>("hit");
      const cover = room.makeAction<NetCover>("cover");
      const begin = room.makeAction<{ players: { userId: string; classId: TankClassId }[] }>("begin");
      const playing = room.makeAction<{ phase: "playing" }>("phase");
      this.sendSeat = (value) => void seat.send(value);
      this.sendState = (value) => void state.send(value);
      this.sendFire = (value) => void fire.send(value);
      this.sendHit = (value) => void hit.send(value);
      this.sendCover = (value) => void cover.send(value);
      this.sendBegin = (value) => void begin.send(value);
      this.sendPlaying = () => void playing.send({ phase: "playing" });
      seat.onMessage((value, context) => {
        if (!isClass(value.classId)) return;
        this.seats.set(context.userId, { classId: value.classId, lead: leadOf(value.lead) });
        this.publishRoster();
      });
      state.onMessage((value, context) => {
        const pose = poseFrom(value as unknown as Record<string, unknown>);
        if (pose) this.handlers.onState(context.userId, pose);
      });
      fire.onMessage((value, context) => {
        const shot = fireFrom(value as unknown as Record<string, unknown>);
        if (shot) this.handlers.onFire(context.userId, shot);
      });
      hit.onMessage((value, context) => {
        const landed = hitFrom(value as unknown as Record<string, unknown>);
        if (!landed) return;
        landed.fromId = context.userId;
        this.handlers.onHit(landed);
      });
      cover.onMessage((value) => {
        const broken = coverFrom(value as unknown as Record<string, unknown>);
        if (broken) this.handlers.onCover(broken);
      });
      begin.onMessage((value) => {
        if (Array.isArray(value.players)) this.applyBegin(value.players);
      });
      playing.onMessage(() => {
        if (!this.started) this.handlers.onStatus(`房间 ${this.code} · 这局已经开始`);
      });
      room.onPeerJoin(() => {
        this.pushSeat();
        if (this.started) this.sendPlaying?.();
        else this.publishRoster();
      });
      room.onPeerLeave(() => {
        window.clearTimeout(this.leaveTimer);
        this.leaveTimer = window.setTimeout(() => this.confirmLeaves(), 2000);
      });
      room.onError((error) => {
        if (error.code === "room-full") this.handlers.onStatus(`这个房间已满（最多 ${MAX_PLAYERS} 人）`);
        else this.handlers.onStatus("联机连接失败。可以点「改为快速开战」。");
      });
      await room.ready;
      const self = await room.getSelf();
      this.selfId = self.userId;
      this.connected = true;
      window.clearInterval(this.seatTimer);
      this.seatTimer = window.setInterval(() => {
        if (this.started) {
          window.clearInterval(this.seatTimer);
          return;
        }
        this.pushSeat();
      }, 700);
      const pending = this.seats.get("local");
      if (pending) {
        this.seats.delete("local");
        this.seats.set(this.selfId, pending);
        this.pushSeat();
      }
      this.publishRoster();
    } catch {
      this.handlers.onStatus("联机连接失败。可以点「改为快速开战」。");
    }
  }

  private rememberSeat(classId: TankClassId): void {
    const record = { classId, lead: this.claimLead };
    if (!this.selfId) {
      this.seats.set("local", record);
      return;
    }
    this.seats.set(this.selfId, record);
    this.pushSeat();
    this.publishRoster();
  }

  private pushSeat(): void {
    const mine = this.selfId ? this.seats.get(this.selfId) : undefined;
    if (!mine) return;
    mine.lead = this.claimLead;
    this.sendSeat?.({ classId: mine.classId, lead: this.claimLead });
  }

  private roster(): { userId: string; classId: TankClassId; lead: number }[] {
    return [...this.seats.entries()]
      .filter(([id, seat]) => id !== "local" && isClass(seat.classId))
      .map(([userId, seat]) => ({ userId, classId: seat.classId, lead: seat.lead }))
      .sort((a, b) => (a.userId < b.userId ? -1 : 1));
  }

  private publishRoster(): void {
    this.claimEmptyRoom();
    const players = this.roster();
    const count = players.length;
    if (count === 0) {
      this.handlers.onRoster(0, false, this.host);
      if (!this.started) this.handlers.onStatus(`房间 ${this.code} · 正在连接`);
      return;
    }
    this.host = electHost(players) === this.selfId;
    const canStart = this.host && !this.started && count >= 2 && count <= MAX_PLAYERS;
    this.handlers.onRoster(count, canStart, this.host && !this.started);
    if (this.started) return;
    this.handlers.onStatus(lobbyStatus(this.code, count, this.host));
  }

  /** The only person in a room has to be able to start it once a friend arrives. */
  private claimEmptyRoom(): void {
    if (!this.selfId || this.claimLead >= 1) return;
    const players = this.roster();
    const leader = electHost(players);
    const alone = players.length === 1 && players[0].userId === this.selfId;
    if (!alone && leader !== this.selfId) return;
    this.claimLead = Math.max(this.claimLead, 1);
    const mine = this.seats.get(this.selfId);
    if (mine) mine.lead = this.claimLead;
    this.pushSeat();
  }

  private applyBegin(players: { userId: string; classId: TankClassId }[]): void {
    if (this.started) return;
    const unique = new Map<string, TankClassId>();
    for (const player of players) {
      if (typeof player.userId === "string" && isClass(player.classId)) unique.set(player.userId, player.classId);
    }
    const ordered = [...unique.entries()]
      .map(([userId, classId]) => ({ userId, classId }))
      .sort((a, b) => (a.userId < b.userId ? -1 : 1));
    if (ordered.length < 2 || ordered.length > MAX_PLAYERS) return;
    const slot = ordered.findIndex((player) => player.userId === this.selfId);
    if (slot < 0) return;
    this.started = true;
    this.slot = slot;
    window.clearInterval(this.seatTimer);
    const others: NetCombatant[] = ordered
      .map((player, index) => ({ ...player, slot: index }))
      .filter((player) => player.userId !== this.selfId);
    this.handlers.onStart(ordered[slot].classId, others, slot);
    this.sendPlaying?.();
  }

  private confirmLeaves(): void {
    if (!this.room) return;
    const live = new Set(Object.values(this.room.getPeers()).map((peer) => peer.userId));
    if (live.size === 0) {
      for (const id of [...this.seats.keys()]) {
        if (id !== this.selfId && id !== "local") this.seats.delete(id);
      }
      if (this.started) this.handlers.onLeave();
      else this.publishRoster();
      return;
    }
    for (const id of [...this.seats.keys()]) {
      if (id === this.selfId || id === "local" || live.has(id)) continue;
      this.seats.delete(id);
      if (this.started) this.handlers.onPeerGone(id);
    }
    if (!this.started) this.publishRoster();
  }
}

function leadOf(value: unknown): number {
  return value === 2 ? 2 : value === 1 ? 1 : 0;
}

function isClass(value: unknown): value is TankClassId {
  return typeof value === "string" && CLASSES.has(value as TankClassId);
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function poseFrom(msg: Record<string, unknown>): NetPose | null {
  const x = num(msg.x);
  const y = num(msg.y);
  const z = num(msg.z);
  const hullYaw = num(msg.hullYaw);
  const localYaw = num(msg.localYaw);
  const gunPitch = num(msg.gunPitch);
  const hp = num(msg.hp);
  const speed = num(msg.speed);
  if (x === null || y === null || z === null || hullYaw === null || localYaw === null || gunPitch === null || hp === null || speed === null) {
    return null;
  }
  return { x, y, z, hullYaw, localYaw, gunPitch, hp, speed, alive: msg.alive !== false };
}

function fireFrom(msg: Record<string, unknown>): NetFire | null {
  const id = typeof msg.id === "string" ? msg.id : "";
  const x = num(msg.x);
  const y = num(msg.y);
  const z = num(msg.z);
  const dx = num(msg.dx);
  const dy = num(msg.dy);
  const dz = num(msg.dz);
  if (!id || x === null || y === null || z === null || dx === null || dy === null || dz === null) return null;
  return { id, x, y, z, dx, dy, dz };
}

function coverFrom(msg: Record<string, unknown>): NetCover | null {
  const index = num(msg.index);
  const shellId = typeof msg.shellId === "string" ? msg.shellId : "";
  const damage = num(msg.damage);
  if (index === null || !Number.isInteger(index) || index < 0 || !shellId || damage === null || damage <= 0) return null;
  return { index, shellId, damage };
}

function hitFrom(msg: Record<string, unknown>): NetHit | null {
  const shellId = typeof msg.shellId === "string" ? msg.shellId : "";
  const targetId = typeof msg.targetId === "string" ? msg.targetId : "";
  const fromId = typeof msg.fromId === "string" ? msg.fromId : "";
  const plate = msg.plate;
  const outcome = msg.outcome;
  const damage = num(msg.damage);
  const angle = num(msg.angle);
  const effective = num(msg.effective);
  const penetration = num(msg.penetration);
  const nominal = num(msg.nominal);
  if (!shellId || !targetId || typeof plate !== "string" || (outcome !== "pen" && outcome !== "bounce" && outcome !== "block")) return null;
  if (damage === null || angle === null || effective === null || penetration === null || nominal === null) return null;
  return { shellId, targetId, fromId, plate: plate as PlateId, outcome, damage, angle, effective, penetration, nominal };
}
