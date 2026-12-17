import { clamp } from "./math";

/** Desktop landscape stays on these numbers. Narrower screens blend toward the portrait frame. */
export const LANDSCAPE_ASPECT = 1.25;
export const PORTRAIT_ASPECT = 0.5;
export const BASE_FOV = 66;
export const ZOOM_FOV = 22;
export const BASE_DISTANCE = 9.2;
export const BASE_PIVOT = 2.05;
export const BASE_HEIGHT = 1.15;

const PORTRAIT_FOV = 82;
const PORTRAIT_DISTANCE = 12.8;
const PORTRAIT_PIVOT = 2.65;
const PORTRAIT_HEIGHT = 2.25;
const PORTRAIT_LEAD = 1.35;

export interface ChaseFrame {
  fov: number;
  zoomFov: number;
  distance: number;
  pivotLift: number;
  height: number;
  lead: number;
}

/** 0 on desktop landscape, 1 once the view is phone-portrait narrow. */
export function portraitBlend(aspect: number): number {
  const safe = Number.isFinite(aspect) ? aspect : LANDSCAPE_ASPECT;
  if (safe >= LANDSCAPE_ASPECT) return 0;
  if (safe <= PORTRAIT_ASPECT) return 1;
  const t = (LANDSCAPE_ASPECT - safe) / (LANDSCAPE_ASPECT - PORTRAIT_ASPECT);
  return t * t * (3 - 2 * t);
}

/** Third-person chase framing for the current viewport aspect (width / height). */
export function chaseFrame(aspect: number): ChaseFrame {
  const blend = portraitBlend(aspect);
  const fov = BASE_FOV + (PORTRAIT_FOV - BASE_FOV) * blend;
  return {
    fov,
    zoomFov: ZOOM_FOV * (fov / BASE_FOV),
    distance: BASE_DISTANCE + (PORTRAIT_DISTANCE - BASE_DISTANCE) * blend,
    pivotLift: BASE_PIVOT + (PORTRAIT_PIVOT - BASE_PIVOT) * blend,
    height: BASE_HEIGHT + (PORTRAIT_HEIGHT - BASE_HEIGHT) * blend,
    lead: PORTRAIT_LEAD * blend,
  };
}

/**
 * Subtle speed reaction. Forward opens the view a touch and rides closer;
 * braking or reversing drops back. Reduced motion keeps the still frame.
 */
export function chaseBreath(frame: ChaseFrame, speedRatio: number, reducedMotion: boolean): ChaseFrame {
  if (reducedMotion) return frame;
  const forward = clamp(speedRatio, 0, 1);
  const back = clamp(-speedRatio, 0, 1);
  return {
    ...frame,
    fov: frame.fov + forward * 1.4 - back * 0.6,
    distance: frame.distance - forward * 0.35 + back * 0.55,
  };
}
