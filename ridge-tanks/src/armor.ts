import { clamp } from "./math";

export type PlateId =
  | "hullFront"
  | "hullSide"
  | "hullRear"
  | "hullRoof"
  | "hullBelly"
  | "turretFront"
  | "turretSide"
  | "turretRear"
  | "turretRoof";

export type HitOutcome = "pen" | "bounce" | "block";

export interface ArmorProfile {
  hullFront: number;
  hullSide: number;
  hullRear: number;
  hullRoof: number;
  hullBelly: number;
  turretFront: number;
  turretSide: number;
  turretRear: number;
  turretRoof: number;
}

export interface ImpactInput {
  nominal: number;
  /** 0° = straight into the plate normal, 90° = graze. */
  angleDeg: number;
  penetration: number;
  caliber: number;
  damage: number;
}

export interface ImpactResult {
  outcome: HitOutcome;
  damage: number;
  nominal: number;
  effective: number;
  angleDeg: number;
  normalizedAngleDeg: number;
  penetration: number;
}

export const RICOCHET_ANGLE = 70;
export const BASE_NORMALIZATION = 5;

/**
 * Armor resolution used by every shell:
 * effective = nominal / cos(angle - normalization).
 * At or above 70° the shell ricochets, unless its caliber is at least
 * twice the plate thickness (it cannot bounce off armor that thin).
 * At three calibers or more, extra normalization pulls the angle down
 * so very thin plates are harder to "magic bounce".
 */
export function resolveImpact(input: ImpactInput): ImpactResult {
  const angle = clamp(input.angleDeg, 0, 89.5);
  const nominal = Math.max(1, input.nominal);
  const doubleOvermatch = input.caliber >= nominal * 2;
  const tripleOvermatch = input.caliber >= nominal * 3;

  if (angle >= RICOCHET_ANGLE && !doubleOvermatch) {
    const effective = nominal / Math.cos((angle * Math.PI) / 180);
    return {
      outcome: "bounce",
      damage: 0,
      nominal,
      effective,
      angleDeg: angle,
      normalizedAngleDeg: angle,
      penetration: input.penetration,
    };
  }

  let normalization = BASE_NORMALIZATION;
  if (tripleOvermatch) {
    normalization += (input.caliber / nominal - 3) * 8 + 10;
  }
  const normalized = clamp(angle - normalization, 0, 89.5);
  const effective = nominal / Math.cos((normalized * Math.PI) / 180);
  const penetrated = input.penetration >= effective;
  return {
    outcome: penetrated ? "pen" : "block",
    damage: penetrated ? input.damage : 0,
    nominal,
    effective,
    angleDeg: angle,
    normalizedAngleDeg: normalized,
    penetration: input.penetration,
  };
}

export function impactAngleDeg(
  shotDir: { x: number; y: number; z: number },
  outwardNormal: { x: number; y: number; z: number },
): number {
  const dot =
    shotDir.x * outwardNormal.x +
    shotDir.y * outwardNormal.y +
    shotDir.z * outwardNormal.z;
  const cosIncidence = clamp(-dot, 0, 1);
  return (Math.acos(cosIncidence) * 180) / Math.PI;
}

export function plateFromLocalNormal(
  part: "hull" | "turret",
  n: { x: number; y: number; z: number },
): PlateId {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  if (ay >= ax && ay >= az) {
    if (part === "hull") return n.y >= 0 ? "hullRoof" : "hullBelly";
    return "turretRoof";
  }
  if (az >= ax) {
    const front = n.z >= 0;
    if (part === "hull") return front ? "hullFront" : "hullRear";
    return front ? "turretFront" : "turretRear";
  }
  return part === "hull" ? "hullSide" : "turretSide";
}

export function plateThickness(armor: ArmorProfile, plate: PlateId): number {
  return armor[plate];
}
