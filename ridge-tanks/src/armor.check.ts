import { impactAngleDeg, resolveImpact } from "./armor";
import { TANKS } from "./defs";
import { raySlab } from "./math";
import { OBSTACLES, SPAWNS, circleBlocked, collideCircle, coverMaxHp, damageCover, isCoverDown, resetCover, terrainHeight, terrainNormal } from "./terrain";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const heavy = TANKS.heavy;
const medium = TANKS.medium;
const td = TANKS.td;

function hit(nominal: number, angle: number, pen: number, caliber: number, damage: number) {
  return resolveImpact({ nominal, angleDeg: angle, penetration: pen, caliber, damage });
}

const front = heavy.armor.hullFront;
assert(hit(front, 0, medium.penetration, medium.caliber, medium.damage).outcome === "pen", "flat front should pen");
assert(hit(front, 30, medium.penetration, medium.caliber, medium.damage).outcome === "pen", "30° front should pen");
assert(hit(front, 40, medium.penetration, medium.caliber, medium.damage).outcome === "block", "40° front should block");
assert(hit(front, 72, medium.penetration, medium.caliber, medium.damage).outcome === "bounce", "72° should bounce");

const flat = hit(front, 0, medium.penetration, medium.caliber, medium.damage);
const angled = hit(front, 40, medium.penetration, medium.caliber, medium.damage);
assert(angled.effective > flat.effective, "effective armor grows with angle");
assert(angled.damage === 0 && flat.damage === medium.damage, "only pens deal damage");

assert(hit(front, 40, heavy.penetration, heavy.caliber, heavy.damage).outcome === "pen", "heavy gun pens 40°");
assert(hit(front, 45, heavy.penetration, heavy.caliber, heavy.damage).outcome === "block", "heavy gun blocks at 45°");
assert(hit(front, 50, td.penetration, td.caliber, td.damage).outcome === "pen", "td pens 50°");
assert(hit(front, 56, td.penetration, td.caliber, td.damage).outcome === "block", "td blocks at 56°");

assert(
  hit(heavy.armor.hullSide, 60, medium.penetration, medium.caliber, medium.damage).outcome === "pen",
  "side at 60° should pen",
);
assert(
  hit(heavy.armor.hullSide, 70, medium.penetration, medium.caliber, medium.damage).outcome === "bounce",
  "side at 70° should bounce",
);

const overmatch = hit(medium.armor.hullSide, 75, heavy.penetration, heavy.caliber, heavy.damage);
assert(overmatch.outcome === "pen", "two-caliber rule should suppress ricochet on medium side");

const straight = impactAngleDeg({ x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 1 });
assert(Math.abs(straight) < 0.01, "head-on angle is 0");
const graze = impactAngleDeg({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
assert(Math.abs(graze - 90) < 0.01, "parallel shot is 90°");

const slab = raySlab(0, 0, -5, 0, 0, 1, -1, -1, -1, 1, 1, 1);
assert(slab !== null && Math.abs(slab.t - 4) < 1e-6 && slab.nz === -1, "slab hits the near -Z face");
const side = raySlab(5, 0, 0, -1, 0, 0, -1, -1, -1, 1, 1, 1);
assert(side !== null && Math.abs(side.t - 4) < 1e-6 && side.nx === 1, "slab hits the +X face");
assert(raySlab(2, 0, -5, 0, 0, 1, -1, -1, -1, 1, 1, 1) === null, "miss stays a miss");

const spawn = collideCircle(0, -40, 2.2);
assert(Math.abs(spawn.x) < 0.05 && Math.abs(spawn.z + 40) < 0.05, "player spawn is clear");
const enemySpawn = collideCircle(0, 40, 2.2);
assert(Math.abs(enemySpawn.x) < 0.05 && Math.abs(enemySpawn.z - 40) < 0.05, "enemy spawn is clear");
assert(circleBlocked(-34, -4, 2), "building blocks movement");
assert(terrainHeight(0, -40) < 0.05, "spawn pad is flat");
assert(SPAWNS.length === 8, "eight spawn pads");
for (let i = 0; i < SPAWNS.length; i++) {
  const spot = SPAWNS[i];
  const parked = collideCircle(spot.x, spot.z, 2.3);
  assert(Math.hypot(parked.x - spot.x, parked.z - spot.z) < 0.05, `spawn ${i} is blocked`);
  for (let j = i + 1; j < SPAWNS.length; j++) {
    const other = SPAWNS[j];
    assert(Math.hypot(spot.x - other.x, spot.z - other.z) > 15, `spawns ${i} and ${j} are too close`);
  }
}

let maxSlope = 0;
for (let x = -45; x <= 45; x += 2) {
  for (let z = -45; z <= 45; z += 2) {
    const n = terrainNormal(x, z);
    const slope = (Math.acos(clamp01(n.y)) * 180) / Math.PI;
    if (slope > maxSlope) maxSlope = slope;
  }
}
assert(maxSlope < 30, `slope too steep: ${maxSlope.toFixed(1)}°`);

const wall = OBSTACLES.findIndex((obstacle) => obstacle.kind === "wall");
const border = OBSTACLES.findIndex((obstacle) => obstacle.kind === "border");
const wallSpot = OBSTACLES[wall];
assert(circleBlocked(wallSpot.x, wallSpot.z, 0.4), "intact wall blocks a tank");
let left = coverMaxHp(wallSpot);
let fell = false;
while (left > 0) {
  const hit = damageCover(wall, `wall-${left}`, 320);
  assert(hit.applied, "each shell damages the wall once");
  left = hit.hp;
  fell = hit.destroyed || fell;
}
assert(fell && isCoverDown(wall), "the wall collapses");
assert(!circleBlocked(wallSpot.x, wallSpot.z, 0.4), "rubble does not block movement");
assert(!damageCover(wall, "wall-again", 320).applied, "a fallen wall ignores more shells");
const borderHit = damageCover(border, "border-1", 5000);
assert(!borderHit.applied && !isCoverDown(border), "the map border stays up");
resetCover();
assert(!isCoverDown(wall) && circleBlocked(wallSpot.x, wallSpot.z, 0.4), "a new match rebuilds the wall");

function clamp01(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

console.log(`armor checks ok, max slope ${maxSlope.toFixed(1)}°`);
