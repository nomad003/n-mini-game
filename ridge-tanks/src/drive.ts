import { clamp, shortestAngle } from "./math";

export type DriveStyle = "simple" | "world" | "classic";

const STORAGE_KEY = "ridge-drive-style";

/** Reticle is close enough to catch a target. */
export const LOCK_ACQUIRE = (9 * Math.PI) / 180;
/** Drag the reticle this far off a locked tank and the lock lets go. */
export const LOCK_HOLD = (12 * Math.PI) / 180;

const AIM_KEY = "ridge-auto-aim";

export function readDriveStyle(stored: string | null): DriveStyle {
  if (stored === "simple" || stored === "world" || stored === "classic") return stored;
  return "classic";
}

export function loadDriveStyle(): DriveStyle {
  try {
    return readDriveStyle(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "simple";
  }
}

export function saveDriveStyle(style: DriveStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Private browsing can reject storage. The choice still applies this visit.
  }
}

export function loadAutoAim(): boolean {
  try {
    return localStorage.getItem(AIM_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveAutoAim(on: boolean): void {
  try {
    localStorage.setItem(AIM_KEY, on ? "on" : "off");
  } catch {
    // The switch still applies for this visit.
  }
}

/** Quicker hull catch-up used only while driving toward the reticle. */
export function followHull(turn: number, accel: number, bleed: number): { turn: number; accel: number; bleed: number } {
  return { turn: turn * 1.9, accel: accel * 2.6, bleed: bleed * 0.4 };
}

/** Hull turns toward `faceYaw` plus the stick, then drives. `faceYaw` 0 is map +Z. */
export function directedDrive(faceYaw: number, hullYaw: number, sx: number, sy: number): { throttle: number; steer: number } {
  const mag = Math.min(1, Math.hypot(sx, sy));
  if (mag < 0.12) return { throttle: 0, steer: 0 };
  const world = faceYaw + Math.atan2(sx, sy);
  const toNose = Math.atan2(Math.sin(world - hullYaw), Math.cos(world - hullYaw));
  if (Math.abs(toNose) > Math.PI * 0.5) {
    const toTail = Math.atan2(Math.sin(world + Math.PI - hullYaw), Math.cos(world + Math.PI - hullYaw));
    const align = 1 - clamp(Math.abs(toTail) / (Math.PI * 0.45), 0, 1);
    return { throttle: -mag * (0.55 + 0.45 * align), steer: clamp(toTail / 0.28, -1, 1) };
  }
  const align = 1 - clamp(Math.abs(toNose) / (Math.PI * 0.5), 0, 1);
  return { throttle: mag * (0.7 + 0.3 * align), steer: clamp(toNose / 0.28, -1, 1) };
}

/** W/前进 follows the reticle. */
export function cameraDrive(camYaw: number, hullYaw: number, sx: number, sy: number): { throttle: number; steer: number } {
  return directedDrive(camYaw, hullYaw, sx, sy);
}

/** W/前进 is map north (+Z). Positive sx is map east (+X). The camera does not matter. */
export function worldDrive(hullYaw: number, sx: number, sy: number): { throttle: number; steer: number } {
  return directedDrive(0, hullYaw, sx, sy);
}

/** Old PC scheme: W/S along the hull, A/D yaw the hull. */
export function hullDrive(sx: number, sy: number): { throttle: number; steer: number } {
  return { throttle: clamp(sy, -1, 1), steer: clamp(sx, -1, 1) };
}

/**
 * Player left/right only. Positive hull yaw turns the nose toward world +X,
 * and both cameras put +X on the left of the screen, so a right input is negative.
 * Bots do not use this.
 */
export function playerLateral(right: number): number {
  return -right;
}

/** Zero the weaker axis when one direction is clearly dominant, so a straight push stays straight. */
export function snapCardinal(x: number, y: number): { x: number; y: number } {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax < 0.14 && ay < 0.14) return { x: 0, y: 0 };
  if (ax >= ay * 1.75) return { x, y: 0 };
  if (ay >= ax * 1.75) return { x: 0, y };
  return { x, y };
}

/**
 * Stick space: +x is right, +y is screen-down.
 * Returns the same sx/sy the keyboard uses before `playerLateral` (right = +sx, forward = +sy).
 */
export function stickToAxes(nx: number, ny: number): { sx: number; sy: number } {
  const snapped = snapCardinal(nx, ny);
  return { sx: snapped.x, sy: -snapped.y };
}

/** Shared by the keyboard and the stick. `sx` +1 is right / D, `sy` +1 is forward / W. */
export function playerOrder(
  style: DriveStyle,
  hullYaw: number,
  camYaw: number,
  sx: number,
  sy: number,
): { throttle: number; steer: number; follow: boolean } {
  const lateral = playerLateral(sx);
  if (style === "classic") return { ...hullDrive(lateral, sy), follow: false };
  if (style === "world") return { ...worldDrive(hullYaw, lateral, sy), follow: true };
  return { ...cameraDrive(camYaw, hullYaw, lateral, sy), follow: true };
}

/** Pull the shared aim onto a locked tank. Fast enough to track, not a one-frame snap. */
export function trackTarget(
  yaw: number,
  pitch: number,
  targetYaw: number,
  targetPitch: number,
  dt: number,
): { yaw: number; pitch: number } {
  const gain = 1 - Math.exp(-Math.max(dt, 0) * 16);
  return {
    yaw: yaw + shortestAngle(yaw, targetYaw) * gain,
    pitch: pitch + (targetPitch - pitch) * gain,
  };
}

export function aimError(yaw: number, pitch: number, targetYaw: number, targetPitch: number): number {
  return Math.hypot(shortestAngle(yaw, targetYaw), targetPitch - pitch);
}
