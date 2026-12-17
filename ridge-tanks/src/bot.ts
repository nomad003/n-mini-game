import * as THREE from "three";
import { SHELL_GRAVITY, SHELL_SPEED } from "./defs";
import { clamp, shortestAngle } from "./math";
import { circleBlocked } from "./terrain";
import type { DriveOrder, Tank } from "./tank";

const _muzzle = new THREE.Vector3();
const _target = new THREE.Vector3();

export class Bot {
  private flank = Math.random() < 0.5 ? 1 : -1;
  private stuck = 0;
  private reverseFor = 0;
  private losTime = 0;
  private losGap = 0;
  private aimDelay = 0.15;
  private time = 0;
  private readonly last = new THREE.Vector3();
  private primed = false;
  private readonly aim = new THREE.Vector3();

  rearm(): void {
    this.time = 1;
    this.aimDelay = 0.1;
    this.losTime = 0;
    this.losGap = 0;
    this.stuck = 0;
  }

  update(dt: number, self: Tank, enemy: Tank, los: boolean): DriveOrder {
    this.time += dt;

    if (los) {
      this.losTime += dt;
      this.losGap = 0;
    } else {
      this.losGap += dt;
      if (this.losGap > 0.4 && this.losTime > 0) {
        this.losTime = 0;
        this.aimDelay = 0.45 + Math.random() * 0.4;
      }
    }

    const dx = enemy.position.x - self.position.x;
    const dz = enemy.position.z - self.position.z;
    const dist = Math.hypot(dx, dz);
    const toEnemy = Math.atan2(dx, dz);
    const facingErr = Math.abs(shortestAngle(self.hullYaw, toEnemy));

    let throttle = 1;
    let moveYaw = toEnemy;
    if (this.reverseFor > 0) {
      this.reverseFor -= dt;
      throttle = -0.7;
      moveYaw = toEnemy + this.flank * 1.1;
    } else if (dist > 26) {
      throttle = 1;
      moveYaw = toEnemy + this.flank * (los ? 0.35 : 0.7);
    } else {
      throttle = 0.75;
      moveYaw = toEnemy + this.flank * 1.15;
    }
    void facingErr;

    if (Math.abs(throttle) > 0.25) moveYaw = this.avoid(self, moveYaw, throttle > 0);
    let steer = clamp(shortestAngle(self.hullYaw, moveYaw) / 0.32, -1, 1);

    if (this.primed && this.reverseFor <= 0) {
      const moved = Math.hypot(self.position.x - this.last.x, self.position.z - this.last.z);
      if (Math.abs(throttle) > 0.6 && moved < 0.9 * dt) this.stuck += dt;
      else this.stuck = Math.max(0, this.stuck - dt * 0.5);
      if (this.stuck > 0.85) {
        this.reverseFor = 0.7;
        this.flank *= -1;
        this.stuck = 0;
        throttle = -1;
        steer = this.flank;
      }
    }
    this.last.copy(self.position);
    this.primed = true;

    self.muzzlePosition(_muzzle);
    enemy.aimPivot(_target);
    _target.y = enemy.position.y + enemy.def.hull.bottom + enemy.def.hull.h * 0.5;
    const range = Math.max(1, _muzzle.distanceTo(_target));
    const flight = range / SHELL_SPEED;
    _target.addScaledVector(enemy.velocity, flight * 0.55);
    _target.y += 0.5 * SHELL_GRAVITY * flight * flight;
    this.aim.copy(_target);

    const alignDeg = (self.alignError * 180) / Math.PI;
    const fire =
      los &&
      enemy.alive &&
      self.alive &&
      this.time > 0.35 &&
      this.losTime > this.aimDelay &&
      alignDeg < 9 &&
      !self.outOfArc &&
      dist > 6 &&
      dist < 96;

    return { throttle, steer, aimPoint: this.aim, fire };
  }

  private avoid(self: Tank, yaw: number, forward: boolean): number {
    const sign = forward ? 1 : -1;
    const options = [0, 0.4, -0.4, 0.85, -0.85, 1.35, -1.35];
    for (const offset of options) {
      const sample = yaw + offset;
      const x = self.position.x + Math.sin(sample) * 4.4 * sign;
      const z = self.position.z + Math.cos(sample) * 4.4 * sign;
      if (!circleBlocked(x, z, self.def.radius * 0.95)) return sample;
    }
    return yaw + this.flank * 1.2;
  }
}
