import { LOCK_ACQUIRE, LOCK_HOLD, aimError, cameraDrive, followHull, hullDrive, playerLateral, playerOrder, readDriveStyle, stickToAxes, trackTarget, worldDrive, type DriveStyle } from "./drive";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(readDriveStyle(null) === "classic", "a new player drives along the hull");
assert(readDriveStyle("simple") === "simple", "a saved reticle scheme stays available");
assert(readDriveStyle("classic") === "classic", "stored classic stays classic");
assert(readDriveStyle("world") === "world", "stored world axes stay world axes");
const hullW = hullDrive(0, 1);
const hullS = hullDrive(0, -1);
const hullA = hullDrive(playerLateral(-1), 0);
const hullD = hullDrive(playerLateral(1), 0);
assert(playerLateral(1) === -1 && playerLateral(-1) === 1, "player right is the opposite of positive yaw");
assert(hullW.throttle === 1 && hullW.steer === 0, "classic W is straight ahead along the hull");
assert(hullS.throttle === -1 && hullS.steer === 0, "classic S is reverse along the hull");
assert(hullA.throttle === 0 && hullA.steer === 1, "classic A yaws toward screen left");
assert(hullD.throttle === 0 && hullD.steer === -1, "classic D yaws toward screen right");

const worldNorth = worldDrive(0, 0, 1);
assert(Math.abs(worldNorth.steer) < 0.05 && worldNorth.throttle > 0.9, "absolute W drives map north when the hull already faces +Z");
const lookEast = cameraDrive(Math.PI / 2, 0, 0, 1);
assert(lookEast.steer > 0.5, "reticle-relative W turns toward wherever the camera looks");
const screenRight = worldDrive(0, playerLateral(1), 0);
assert(screenRight.steer < -0.5, "absolute D turns from north toward screen right");
const screenLeft = worldDrive(0, playerLateral(-1), 0);
assert(screenLeft.steer > 0.5, "absolute A turns from north toward screen left");
const aimRight = cameraDrive(0, 0, playerLateral(1), 0);
assert(aimRight.steer < -0.5 && aimRight.throttle > 0.5, "reticle-relative D turns toward the right of the camera");

const straight = cameraDrive(0, 0, 0, 1);
assert(straight.throttle > 0.9 && Math.abs(straight.steer) < 0.05, "forward along the reticle drives ahead");

const wide = cameraDrive(0, 0.7, 0, 1);
assert(wide.steer === -1, "a modest heading error already asks for a full turn");
assert(wide.throttle > 0.65 && wide.throttle < straight.throttle, "the hull still moves while it catches the reticle");

function sameOrder(a: { throttle: number; steer: number; follow: boolean }, b: { throttle: number; steer: number; follow: boolean }): boolean {
  return a.throttle === b.throttle && a.steer === b.steer && a.follow === b.follow;
}
const stickUp = stickToAxes(0, -1);
const stickDown = stickToAxes(0, 1);
const stickLeft = stickToAxes(-1, 0);
const stickRight = stickToAxes(1, 0);
assert(stickUp.sx === 0 && stickUp.sy === 1, "stick up is W");
assert(stickDown.sx === 0 && stickDown.sy === -1, "stick down is S");
assert(stickLeft.sx === -1 && stickLeft.sy === 0, "stick left is A");
assert(stickRight.sx === 1 && stickRight.sy === 0, "stick right is D");
const schemes: DriveStyle[] = ["classic", "world", "simple"];
for (const style of schemes) {
  const yaw = 0.4;
  const cam = 1.1;
  assert(sameOrder(playerOrder(style, yaw, cam, stickUp.sx, stickUp.sy), playerOrder(style, yaw, cam, 0, 1)), `${style} stick up matches W`);
  assert(sameOrder(playerOrder(style, yaw, cam, stickDown.sx, stickDown.sy), playerOrder(style, yaw, cam, 0, -1)), `${style} stick down matches S`);
  assert(sameOrder(playerOrder(style, yaw, cam, stickLeft.sx, stickLeft.sy), playerOrder(style, yaw, cam, -1, 0)), `${style} stick left matches A`);
  assert(sameOrder(playerOrder(style, yaw, cam, stickRight.sx, stickRight.sy), playerOrder(style, yaw, cam, 1, 0)), `${style} stick right matches D`);
}

const classic = hullDrive(playerLateral(-1), 1);
assert(classic.throttle === 1 && classic.steer === 1, "classic W+A stays forward and yaws screen-left");

const quicker = followHull(0.48, 1.4, 1.15);
assert(quicker.turn > 0.48 * 1.5 && quicker.accel > 1.4 * 2, "follow mode yaws the hull faster");
assert(quicker.bleed < 1.15, "follow mode wastes less speed while turning");

const deg = Math.PI / 180;
assert(LOCK_ACQUIRE > 6 * deg && LOCK_ACQUIRE < LOCK_HOLD, "lock catches more than the old 6° tug and breaks farther out");

let yaw = 0;
for (let i = 0; i < 12; i++) yaw = trackTarget(yaw, 0, 20 * deg, 0, 0.016).yaw;
assert(yaw > 14 * deg, `a lock should be on the target within 0.2s, got ${((yaw * 180) / Math.PI).toFixed(1)}°`);

const held = aimError(0, 0, 4 * deg, 0);
assert(held < LOCK_ACQUIRE, "a reticle on the target is inside the catch cone");
const dragged = aimError(0, 0, 20 * deg, 0);
assert(dragged > LOCK_HOLD, "a clear drag sits outside the hold and drops the lock");

console.log("drive checks ok");
