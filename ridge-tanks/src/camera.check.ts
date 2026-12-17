import { BASE_DISTANCE, BASE_FOV, BASE_HEIGHT, BASE_PIVOT, ZOOM_FOV, chaseBreath, chaseFrame, portraitBlend } from "./camera";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function horizontalFov(verticalDeg: number, aspect: number): number {
  const half = (verticalDeg * Math.PI) / 360;
  return (Math.atan(Math.tan(half) * aspect) * 360) / Math.PI;
}

const desktop = chaseFrame(1280 / 720);
assert(portraitBlend(1280 / 720) === 0, "1280x720 is landscape");
assert(desktop.fov === BASE_FOV && desktop.zoomFov === ZOOM_FOV, "desktop keeps the 66° / 22° pair");
assert(desktop.distance === BASE_DISTANCE && desktop.pivotLift === BASE_PIVOT && desktop.height === BASE_HEIGHT && desktop.lead === 0, "desktop chase offset stays 9.2 / 2.05 / 1.15");

const edge = chaseFrame(1.25);
assert(edge.fov === BASE_FOV && edge.distance === BASE_DISTANCE && edge.lead === 0, "aspect 1.25 is still the desktop frame");

const phone = chaseFrame(390 / 844);
assert(portraitBlend(390 / 844) === 1, "390x844 is full portrait");
assert(Math.abs(phone.fov - 82) < 0.001, "portrait vertical FOV opens to 82°");
assert(Math.abs(phone.zoomFov - ZOOM_FOV * (82 / BASE_FOV)) < 0.001, "sniper FOV scales with the portrait base");
assert(Math.abs(phone.distance - 12.8) < 0.001 && Math.abs(phone.pivotLift - 2.65) < 0.001, "portrait pulls back and lifts the pivot");
assert(Math.abs(phone.height - 2.25) < 0.001 && Math.abs(phone.lead - 1.35) < 0.001, "portrait raises the camera and leads the sightline");
const oldHorizontal = horizontalFov(BASE_FOV, 390 / 844);
const nextHorizontal = horizontalFov(phone.fov, 390 / 844);
assert(nextHorizontal > oldHorizontal + 8, `portrait horizontal FOV should open by more than 8°, ${oldHorizontal.toFixed(1)} -> ${nextHorizontal.toFixed(1)}`);

const mid = chaseFrame(0.75);
assert(mid.fov > BASE_FOV && mid.fov < phone.fov, "a 0.75 aspect sits between desktop and portrait");
assert(mid.distance > BASE_DISTANCE && mid.distance < phone.distance, "mid-aspect distance is between the two frames");
assert(chaseFrame(0.6).fov > mid.fov, "narrower viewports keep opening the vertical FOV");

const still = chaseBreath(phone, 1, true);
assert(still.fov === phone.fov && still.distance === phone.distance, "reduced motion ignores speed");
const fast = chaseBreath(desktop, 1, false);
assert(fast.fov > desktop.fov && fast.distance < desktop.distance, "accelerating opens the view and rides slightly closer");
const reverse = chaseBreath(desktop, -1, false);
assert(reverse.fov < desktop.fov && reverse.distance > desktop.distance, "reversing drops the camera back");
assert(Math.abs(fast.fov - desktop.fov) < 2 && Math.abs(fast.distance - desktop.distance) < 0.5, "the speed breath stays subtle");

console.log("camera checks ok");
