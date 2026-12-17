import { clamp } from "./math";

export const PLAY_HALF = 50;

/** Eight separated pads on the flat map. Yaw faces the center. */
export const SPAWNS: { x: number; z: number; yaw: number }[] = [
  { x: 0, z: -40, yaw: 0 },
  { x: 0, z: 40, yaw: Math.PI },
  { x: 40, z: 6, yaw: Math.atan2(-40, -6) },
  { x: -22, z: 38, yaw: Math.atan2(22, -38) },
  { x: 40, z: -32, yaw: Math.atan2(-40, 32) },
  { x: -40, z: -32, yaw: Math.atan2(40, 32) },
  { x: 14, z: 32, yaw: Math.atan2(-14, -32) },
  { x: -40, z: 28, yaw: Math.atan2(40, -28) },
];

/** Flat arena. Cover is the buildings, low walls, and rocks, not elevation. */
export function terrainHeight(x: number, z: number): number {
  void x;
  void z;
  return 0;
}

export function terrainNormal(x: number, z: number): { x: number; y: number; z: number } {
  void x;
  void z;
  return { x: 0, y: 1, z: 0 };
}

export type ObstacleKind = "building" | "wall" | "rock" | "border";

export interface ObstacleData {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: ObstacleKind;
  color: number;
  roof: number;
}

export const OBSTACLES: ObstacleData[] = [
  { x: -34, z: -4, w: 9, d: 7, h: 8, kind: "building", color: 0x6e675c, roof: 0x4a4038 },
  { x: -32, z: -19, w: 7, d: 8, h: 5.2, kind: "building", color: 0x7a7364, roof: 0x534838 },
  { x: -36, z: 16, w: 8, d: 6.5, h: 7, kind: "building", color: 0x655e52, roof: 0x3e362e },
  { x: -20, z: -30, w: 5.2, d: 5.2, h: 4.2, kind: "building", color: 0x746c5e, roof: 0x4c4338 },

  { x: 24, z: -20, w: 5, d: 4.2, h: 2.7, kind: "rock", color: 0x6a675f, roof: 0x5a574f },
  { x: 29, z: -15, w: 3.4, d: 3.2, h: 2.1, kind: "rock", color: 0x5e5b54, roof: 0x514e48 },
  { x: 26, z: 23, w: 4.6, d: 4, h: 3, kind: "rock", color: 0x726e66, roof: 0x615e57 },
  { x: 33, z: 27, w: 3.1, d: 3, h: 2.2, kind: "rock", color: 0x68645c, roof: 0x57534c },

  { x: 11, z: -8, w: 1.25, d: 12, h: 1.45, kind: "wall", color: 0x8d8778, roof: 0x7a7466 },
  { x: -6, z: 16, w: 11, d: 1.25, h: 1.45, kind: "wall", color: 0x8a8476, roof: 0x787266 },
  { x: 18, z: 10, w: 1.25, d: 9, h: 1.45, kind: "wall", color: 0x918b7c, roof: 0x7e786a },
  { x: -16, z: 2, w: 8, d: 1.25, h: 1.45, kind: "wall", color: 0x868074, roof: 0x746e62 },

  { x: 0, z: 52, w: 112, d: 3.2, h: 8, kind: "border", color: 0x8b8f82, roof: 0x6e7268 },
  { x: 0, z: -52, w: 112, d: 3.2, h: 8, kind: "border", color: 0x8b8f82, roof: 0x6e7268 },
  { x: 52, z: 0, w: 3.2, d: 112, h: 8, kind: "border", color: 0x8b8f82, roof: 0x6e7268 },
  { x: -52, z: 0, w: 3.2, d: 112, h: 8, kind: "border", color: 0x8b8f82, roof: 0x6e7268 },
];

export interface Bounds {
  minx: number;
  miny: number;
  minz: number;
  maxx: number;
  maxy: number;
  maxz: number;
}

export function obstacleBounds(o: ObstacleData): Bounds {
  const ground = o.kind === "border" ? -2 : terrainHeight(o.x, o.z);
  return {
    minx: o.x - o.w / 2,
    maxx: o.x + o.w / 2,
    minz: o.z - o.d / 2,
    maxz: o.z + o.d / 2,
    miny: ground,
    maxy: ground + o.h,
  };
}

const coverHp = OBSTACLES.map((obstacle) => coverMaxHp(obstacle));
const seenCoverHits = new Set<string>();

export function coverMaxHp(obstacle: ObstacleData): number {
  if (obstacle.kind === "border") return Number.POSITIVE_INFINITY;
  if (obstacle.kind === "building") return 1800;
  if (obstacle.kind === "rock") return 960;
  return 640;
}

export function isCoverDown(index: number): boolean {
  return coverHp[index] <= 0;
}

export function coverState(index: number): { hp: number; max: number; down: boolean } {
  const max = coverMaxHp(OBSTACLES[index]);
  const hp = coverHp[index] ?? max;
  return { hp, max, down: hp <= 0 };
}

/** Apply one shell to a piece of cover. The same shell id is ignored after the first time. */
export function damageCover(index: number, shellId: string, damage: number): { applied: boolean; destroyed: boolean; hp: number; max: number } {
  const obstacle = OBSTACLES[index];
  const max = obstacle ? coverMaxHp(obstacle) : 0;
  if (!obstacle || obstacle.kind === "border" || !shellId || damage <= 0 || coverHp[index] <= 0) {
    return { applied: false, destroyed: false, hp: coverHp[index] ?? 0, max };
  }
  if (seenCoverHits.has(shellId)) return { applied: false, destroyed: false, hp: coverHp[index], max };
  seenCoverHits.add(shellId);
  coverHp[index] = Math.max(0, coverHp[index] - damage);
  return { applied: true, destroyed: coverHp[index] <= 0, hp: coverHp[index], max };
}

export function resetCover(): void {
  seenCoverHits.clear();
  for (let i = 0; i < OBSTACLES.length; i++) coverHp[i] = coverMaxHp(OBSTACLES[i]);
}

export function collideCircle(x: number, z: number, radius: number): { x: number; z: number } {
  let cx = x;
  let cz = z;
  for (let iter = 0; iter < 3; iter++) {
    for (let index = 0; index < OBSTACLES.length; index++) {
      if (isCoverDown(index)) continue;
      const o = OBSTACLES[index];
      const b = obstacleBounds(o);
      const qx = clamp(cx, b.minx, b.maxx);
      const qz = clamp(cz, b.minz, b.maxz);
      const dx = cx - qx;
      const dz = cz - qz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 < 1e-10) {
        const left = cx - b.minx;
        const right = b.maxx - cx;
        const down = cz - b.minz;
        const up = b.maxz - cz;
        const m = Math.min(left, right, down, up);
        if (m === left) cx = b.minx - radius - 0.01;
        else if (m === right) cx = b.maxx + radius + 0.01;
        else if (m === down) cz = b.minz - radius - 0.01;
        else cz = b.maxz + radius + 0.01;
      } else {
        const d = Math.sqrt(d2);
        const push = radius - d + 0.001;
        cx += (dx / d) * push;
        cz += (dz / d) * push;
      }
    }
  }
  return { x: cx, z: cz };
}

export function pointBlocked(x: number, y: number, z: number): boolean {
  if (y < terrainHeight(x, z) + 0.4) return true;
  for (let index = 0; index < OBSTACLES.length; index++) {
    if (isCoverDown(index)) continue;
    const obstacle = OBSTACLES[index];
    const bounds = obstacleBounds(obstacle);
    if (
      x >= bounds.minx &&
      x <= bounds.maxx &&
      z >= bounds.minz &&
      z <= bounds.maxz &&
      y >= bounds.miny &&
      y <= bounds.maxy
    ) {
      return true;
    }
  }
  return false;
}

export function circleBlocked(x: number, z: number, radius: number): boolean {
  const next = collideCircle(x, z, radius);
  return (next.x - x) ** 2 + (next.z - z) ** 2 > 0.02;
}
