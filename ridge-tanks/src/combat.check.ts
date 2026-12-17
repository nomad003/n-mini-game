import * as THREE from "three";
import { impactAngleDeg, resolveImpact } from "./armor";
import { SHELL_GRAVITY, SHELL_SPEED, TANKS } from "./defs";
import { OBSTACLES, damageCover, isCoverDown, resetCover } from "./terrain";
import { Tank } from "./tank";
import { World } from "./world";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const heavy = new Tank(TANKS.heavy, "enemy");
heavy.spawn(0, 0, 0);
const hull = TANKS.heavy.hull;
const front = new THREE.Vector3(0, heavy.position.y + hull.bottom + hull.h * 0.45, heavy.position.z + hull.l / 2 - 0.05);

function shoot(degrees: number): { plate: string; angle: number; outcome: string } {
  const rad = (degrees * Math.PI) / 180;
  const shotDir = new THREE.Vector3(Math.sin(rad), 0, -Math.cos(rad)).normalize();
  const origin = front.clone().addScaledVector(shotDir, -18);
  origin.y = front.y;
  const hit = heavy.raycast(origin, shotDir, 30);
  if (!hit) throw new Error(`expected a hit at ${degrees}°`);
  const angle = impactAngleDeg(shotDir, hit.normal);
  const result = resolveImpact({
    nominal: heavy.nominalOf(hit.plate),
    angleDeg: angle,
    penetration: TANKS.medium.penetration,
    caliber: TANKS.medium.caliber,
    damage: TANKS.medium.damage,
  });
  return { plate: hit.plate, angle, outcome: result.outcome };
}

const flat = shoot(0);
assert(flat.plate === "hullFront", `flat shot should be hull front, got ${flat.plate}`);
assert(flat.outcome === "pen", `flat front should pen, angle ${flat.angle.toFixed(1)}`);

const angled = shoot(42);
assert(angled.plate === "hullFront", `angled shot should still be hull front, got ${angled.plate} at ${angled.angle.toFixed(1)}°`);
assert(angled.angle > 35 && angled.angle < 50, `angle should stay near 42, got ${angled.angle.toFixed(1)}`);
assert(angled.outcome === "block", `42° front should block medium gun, angle ${angled.angle.toFixed(1)} eff plate ${angled.plate}`);

const sideOrigin = new THREE.Vector3(heavy.position.x + hull.w / 2 + 12, front.y, heavy.position.z);
const sideDir = new THREE.Vector3(-1, 0, 0);
const sideHit = heavy.raycast(sideOrigin, sideDir, 30);
if (!sideHit || sideHit.plate !== "hullSide") throw new Error("direct side shot should hit hull side");
const side = resolveImpact({
  nominal: heavy.nominalOf(sideHit.plate),
  angleDeg: impactAngleDeg(sideDir, sideHit.normal),
  penetration: TANKS.medium.penetration,
  caliber: TANKS.medium.caliber,
  damage: TANKS.medium.damage,
});
assert(side.outcome === "pen", "flat side should pen");

const td = new Tank(TANKS.td, "player");
td.spawn(-14, 0, 0);
const aim = new THREE.Vector3();
heavy.aimPivot(aim);
let limited = false;
for (let i = 0; i < 40; i++) {
  td.aim(0.05, aim, false);
  if (td.outOfArc) limited = true;
}
const parked = new Tank(TANKS.heavy, "enemy");
parked.spawn(0, -40, 0);
const parkedHull = TANKS.heavy.hull;
const nearOrigin = new THREE.Vector3(
  parked.position.x + parkedHull.w / 2 + 0.28,
  parked.position.y + parkedHull.bottom + parkedHull.h * 0.5,
  parked.position.z - 6,
);
const nearDir = new THREE.Vector3(0, 0, 1);
const exactMiss = parked.raycast(nearOrigin, nearDir, 20, 0);
const paddedHit = parked.raycast(nearOrigin, nearDir, 20, 0.38);
assert(exactMiss === null, "a 0.28m near miss should miss the exact hull");
if (!paddedHit) throw new Error("the generous hull should catch that near miss");
assert(paddedHit.plate === "hullRear" || paddedHit.plate === "hullSide", `near miss should land on the hull, got ${paddedHit.plate}`);

const dropAt = (meters: number) => 0.5 * SHELL_GRAVITY * (meters / SHELL_SPEED) ** 2;
assert(dropAt(40) < 0.05, `40m drop should be negligible, got ${dropAt(40).toFixed(3)}m`);
assert(dropAt(70) < 0.12, `70m drop should stay small, got ${dropAt(70).toFixed(3)}m`);

assert(!limited, "tank destroyer can traverse toward a target off to the side");
assert(Math.abs(td.localYaw) > 0.7, "tank destroyer gun leaves the old ±20° casemate");

function holdOn(id: "heavy" | "medium" | "td", degrees: number, fire: boolean): Tank {
  const tank = new Tank(TANKS[id], "player");
  tank.spawn(0, 0, 0);
  const rad = (degrees * Math.PI) / 180;
  const point = new THREE.Vector3(Math.sin(rad) * 40, tank.position.y + 1.2, Math.cos(rad) * 40);
  for (let i = 0; i < 80; i++) {
    tank.drive(0.05, 0, 0);
    tank.aim(0.05, point, fire);
  }
  return tank;
}

for (const id of ["heavy", "medium", "td"] as const) {
  assert(TANKS[id].arc >= Math.PI - 0.01, `${id} should traverse a full circle`);
  for (const degrees of [90, 180]) {
    const aimed = holdOn(id, degrees, true);
    assert(!aimed.outOfArc, `${id} should not call ${degrees}° out of arc`);
    assert(!aimed.directionOutsideArc(aimed.barrelDirection(new THREE.Vector3())), `${id} barrel at ${degrees}° should be a legal shot`);
    assert(aimed.reload > 0, `${id} should fire at a target ${degrees}° off the hull`);
    const barrel = aimed.barrelDirection(new THREE.Vector3());
    const yaw = Math.atan2(barrel.x, barrel.z);
    const err = Math.atan2(Math.sin(yaw - (degrees * Math.PI) / 180), Math.cos(yaw - (degrees * Math.PI) / 180));
    assert(Math.abs(err) < 0.2, `${id} gun should face ${degrees}°, off by ${((err * 180) / Math.PI).toFixed(1)}°`);
  }
}

function launch(id: "heavy" | "medium" | "td"): { to8: number; stop: number; firstYaw: number; halfYaw: number; topped: number } {
  const tank = new Tank(TANKS[id], "player");
  tank.spawn(0, -20, 0);
  let to8 = 0;
  let topped = 0;
  for (let i = 0; i < 250; i++) {
    tank.drive(0.016, 1, 0);
    tank.position.set(0, tank.position.y, -20);
    to8 += 0.016;
    if (tank.speed >= 8) break;
  }
  const moving = new Tank(TANKS[id], "player");
  moving.spawn(0, -20, 0);
  for (let i = 0; i < 220; i++) {
    moving.drive(0.016, 1, 0);
    moving.position.set(0, moving.position.y, -20);
  }
  topped = moving.speed;
  let stop = 0;
  for (let i = 0; i < 250; i++) {
    moving.drive(0.016, 0, 0);
    moving.position.set(0, moving.position.y, -20);
    stop += 0.016;
    if (moving.speed < 0.5) break;
  }
  const turn = new Tank(TANKS[id], "player");
  turn.spawn(0, -20, 0);
  turn.drive(0.016, 0, 1);
  const firstYaw = turn.hullYaw;
  for (let i = 0; i < 31; i++) turn.drive(0.016, 0, 1);
  return { to8, stop, firstYaw, halfYaw: turn.hullYaw, topped };
}

const heavyGo = launch("heavy");
const mediumGo = launch("medium");
const tdGo = launch("td");
assert(heavyGo.to8 > mediumGo.to8 + 0.25, `heavy should take longer to get moving (${heavyGo.to8.toFixed(2)} vs ${mediumGo.to8.toFixed(2)})`);
assert(heavyGo.topped < mediumGo.topped - 3, "medium should still be clearly faster");
assert(tdGo.topped > heavyGo.topped && tdGo.topped < mediumGo.topped, "td speed should sit between the other two");
assert(heavyGo.firstYaw < 0.004, `heavy hull snapped on the first frame (${heavyGo.firstYaw.toFixed(4)})`);
assert(mediumGo.firstYaw < heavyGo.firstYaw * 4 + 0.002 && mediumGo.firstYaw > heavyGo.firstYaw, "medium should respond sooner without snapping");
assert(mediumGo.halfYaw > heavyGo.halfYaw * 1.4, "medium should out-turn the heavy");
assert(heavyGo.stop > 0.7, `heavy should coast down, stopped in ${heavyGo.stop.toFixed(2)}s from ${heavyGo.topped.toFixed(1)} m/s (0-8 in ${heavyGo.to8.toFixed(2)}s)`);

const world = new World();
const wallIndex = OBSTACLES.findIndex((obstacle) => obstacle.kind === "wall");
const wall = OBSTACLES[wallIndex];
const origin = new THREE.Vector3(wall.x, 0.7, wall.z - wall.d);
const dir = new THREE.Vector3(0, 0, 1).normalize();
const before = world.rayStatic(origin, dir, 40);
assert(before?.cover === wallIndex, "a shell ray hits the standing wall");
let shot = 0;
while (!isCoverDown(wallIndex)) {
  damageCover(wallIndex, `cover-ray-${shot++}`, 320);
}
world.showCover(wallIndex, 0, true);
const after = world.rayStatic(origin, dir, 40);
assert(after?.cover !== wallIndex, "a collapsed wall no longer stops the shell");
assert(world["rubble"][wallIndex].visible === true, "rubble stays on the ground");
resetCover();
world.restore();
assert(world["intact"][wallIndex].visible === true, "restored cover stands again");

console.log(
  `combat checks ok · flat ${flat.outcome} ${flat.angle.toFixed(0)}° · angled ${angled.outcome} ${angled.angle.toFixed(0)}° · heavy 0-8 ${heavyGo.to8.toFixed(2)}s stop ${heavyGo.stop.toFixed(2)}s · medium 0-8 ${mediumGo.to8.toFixed(2)}s stop ${mediumGo.stop.toFixed(2)}s · td 0-8 ${tdGo.to8.toFixed(2)}s`,
);
