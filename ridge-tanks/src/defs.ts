import type { ArmorProfile, HitOutcome, PlateId } from "./armor";

export type TankClassId = "heavy" | "medium" | "td";
export type TeamId = "player" | "enemy";

export interface TankDef {
  id: TankClassId;
  role: string;
  name: string;
  blurb: string;
  hp: number;
  topSpeed: number;
  reverseSpeed: number;
  accel: number;
  brake: number;
  /** Max hull yaw rate, radians per second. */
  hullTurn: number;
  /** How fast the hull yaw rate can change, radians per second squared. */
  hullYawAccel: number;
  /** Fraction of hull traverse lost at top speed. */
  speedTurn: number;
  /** Extra deceleration while turning at speed, per second. */
  turnBleed: number;
  /** Max turret yaw rate, radians per second. */
  turretTurn: number;
  /** How fast the turret yaw rate can change. */
  turretAccel: number;
  gunPitchRate: number;
  gunPitchAccel: number;
  /** Horizontal traverse half-angle. Math.PI is a full circle, so the gun can aim anywhere. */
  arc: number;
  depression: number;
  elevation: number;
  armor: ArmorProfile;
  penetration: number;
  damage: number;
  reload: number;
  caliber: number;
  /** Base dispersion cone, degrees, when stationary and aimed. */
  accuracy: number;
  moveBloom: number;
  radius: number;
  hull: { w: number; h: number; l: number; bottom: number };
  turret: { w: number; h: number; l: number; z: number };
  gun: { length: number; radius: number };
  body: number;
  dark: number;
}

const DEG = Math.PI / 180;

export const TANKS: Record<TankClassId, TankDef> = {
  heavy: {
    id: "heavy",
    role: "重型坦克",
    name: "堡垒",
    blurb: "慢，但正面很厚。把车体侧过大约 40°，同级炮会打不穿。",
    hp: 1450,
    topSpeed: 12,
    reverseSpeed: 6,
    accel: 5.4,
    brake: 10.5,
    hullTurn: 0.48,
    hullYawAccel: 1.4,
    speedTurn: 0.48,
    turnBleed: 1.15,
    turretTurn: 1.28,
    turretAccel: 8.5,
    gunPitchRate: 1.4,
    gunPitchAccel: 7.5,
    arc: Math.PI,
    depression: -8 * DEG,
    elevation: 18 * DEG,
    armor: {
      hullFront: 150,
      hullSide: 80,
      hullRear: 55,
      hullRoof: 30,
      hullBelly: 25,
      turretFront: 175,
      turretSide: 95,
      turretRear: 60,
      turretRoof: 25,
    },
    penetration: 192,
    damage: 300,
    reload: 6.3,
    caliber: 105,
    accuracy: 0.06,
    moveBloom: 0.28,
    radius: 2.25,
    hull: { w: 2.9, h: 1.15, l: 5.3, bottom: 0.22 },
    turret: { w: 2.25, h: 0.9, l: 2.55, z: 0.25 },
    gun: { length: 3.15, radius: 0.11 },
    body: 0x2f9d86,
    dark: 0x1d4f48,
  },
  medium: {
    id: "medium",
    role: "中型坦克",
    name: "游骑",
    blurb: "快，装甲薄。别和重坦对拼正面，绕到侧面再打。",
    hp: 1400,
    topSpeed: 18.5,
    reverseSpeed: 10,
    accel: 10,
    brake: 17,
    hullTurn: 1.02,
    hullYawAccel: 4.4,
    speedTurn: 0.2,
    turnBleed: 0.32,
    turretTurn: 2.05,
    turretAccel: 16,
    gunPitchRate: 2.05,
    gunPitchAccel: 14,
    arc: Math.PI,
    depression: -8 * DEG,
    elevation: 20 * DEG,
    armor: {
      hullFront: 72,
      hullSide: 40,
      hullRear: 30,
      hullRoof: 20,
      hullBelly: 15,
      turretFront: 88,
      turretSide: 50,
      turretRear: 35,
      turretRoof: 18,
    },
    penetration: 168,
    damage: 320,
    reload: 3.6,
    caliber: 90,
    accuracy: 0.05,
    moveBloom: 0.2,
    radius: 2.05,
    hull: { w: 2.45, h: 1.0, l: 4.7, bottom: 0.2 },
    turret: { w: 1.75, h: 0.7, l: 2.15, z: 0.2 },
    gun: { length: 2.85, radius: 0.09 },
    body: 0x7ec84a,
    dark: 0x3c6b32,
  },
  td: {
    id: "td",
    role: "坦克歼击车",
    name: "穿刺",
    blurb: "穿深很高，炮可以转到任意方向。打完就换位置。",
    hp: 860,
    topSpeed: 15.2,
    reverseSpeed: 7.5,
    accel: 7.2,
    brake: 13.5,
    hullTurn: 0.8,
    hullYawAccel: 2.8,
    speedTurn: 0.36,
    turnBleed: 0.55,
    turretTurn: 0.82,
    turretAccel: 6,
    gunPitchRate: 1.2,
    gunPitchAccel: 6.5,
    arc: Math.PI,
    depression: -6 * DEG,
    elevation: 15 * DEG,
    armor: {
      hullFront: 64,
      hullSide: 32,
      hullRear: 28,
      hullRoof: 18,
      hullBelly: 15,
      turretFront: 96,
      turretSide: 40,
      turretRear: 30,
      turretRoof: 16,
    },
    penetration: 228,
    damage: 490,
    reload: 6.5,
    caliber: 128,
    accuracy: 0.05,
    moveBloom: 0.22,
    radius: 2.15,
    hull: { w: 2.55, h: 0.95, l: 5.5, bottom: 0.2 },
    turret: { w: 2.15, h: 0.55, l: 2.7, z: 0.05 },
    gun: { length: 4.15, radius: 0.1 },
    body: 0xf0a04b,
    dark: 0x8a5424,
  },
};

export const CLASS_ORDER: TankClassId[] = ["heavy", "medium", "td"];

export const SHELL_SPEED = 160;
export const SHELL_GRAVITY = 0.65;

export function enemyFor(id: TankClassId): TankClassId {
  if (id === "heavy") return "td";
  return "heavy";
}

export const PLATE_LABEL: Record<PlateId, string> = {
  hullFront: "车体正面",
  hullSide: "车体侧面",
  hullRear: "车体尾部",
  hullRoof: "车体顶部",
  hullBelly: "车体底部",
  turretFront: "炮塔正面",
  turretSide: "炮塔侧面",
  turretRear: "炮塔尾部",
  turretRoof: "炮塔顶部",
};

export function outcomeLabel(outcome: HitOutcome): string {
  if (outcome === "pen") return "击穿";
  if (outcome === "bounce") return "跳弹";
  return "未击穿";
}

export function formatCombatLog(args: {
  shooter: string;
  target: string;
  outcome: HitOutcome;
  plate: PlateId;
  damage: number;
  angle: number;
  effective: number;
  penetration: number;
}): string {
  const plate = PLATE_LABEL[args.plate];
  if (args.outcome === "pen") {
    return `${args.shooter} 击穿 ${args.target} · ${plate} -${args.damage}`;
  }
  if (args.outcome === "bounce") {
    return `${args.shooter} 打中 ${args.target} · ${plate} 跳弹 ${Math.round(args.angle)}°`;
  }
  return `${args.shooter} 未击穿 ${args.target} · ${plate} 等效 ${Math.round(args.effective)}`;
}
