import { enemyFor, type TankClassId } from "./defs";

export const ENEMY_MIN = 1;
export const ENEMY_MAX = 7;
export const ENEMY_DEFAULT = 1;

const COUNT_KEY = "ridge-enemy-count";

/** Saved choice wins. A first visit, or anything outside 1–7, is one enemy. */
export function readEnemyCount(stored: string | null): number {
  const count = Number(stored);
  if (!Number.isInteger(count) || count < ENEMY_MIN || count > ENEMY_MAX) return ENEMY_DEFAULT;
  return count;
}

export function loadEnemyCount(): number {
  try {
    return readEnemyCount(localStorage.getItem(COUNT_KEY));
  } catch {
    return ENEMY_DEFAULT;
  }
}

export function saveEnemyCount(count: number): void {
  try {
    localStorage.setItem(COUNT_KEY, String(readEnemyCount(String(count))));
  } catch {
    // Private browsing can reject storage. The choice still applies this visit.
  }
}

/** Seven pads, none on the player's south spawn. The first stays close so one enemy still meets you. */
export const BOT_SPOTS: { x: number; z: number; yaw: number }[] = [
  { x: 0, z: -8, yaw: Math.PI },
  { x: 36, z: -28, yaw: Math.atan2(-36, 28) },
  { x: -36, z: 28, yaw: Math.atan2(36, -28) },
  { x: 0, z: 40, yaw: Math.PI },
  { x: 40, z: 6, yaw: Math.atan2(-40, -46) },
  { x: -40, z: -32, yaw: Math.atan2(40, -8) },
  { x: 14, z: 32, yaw: Math.atan2(-14, -72) },
];

/** Same mix the 3-bot match used, repeated if the player asked for more than three. */
export function botRoster(player: TankClassId, count: number): TankClassId[] {
  const foe = enemyFor(player);
  const kinds: TankClassId[] = [foe, foe === "heavy" ? "td" : "heavy", foe === "medium" ? "td" : "medium"];
  const n = readEnemyCount(String(count));
  return Array.from({ length: n }, (_, index) => kinds[index % kinds.length]);
}
