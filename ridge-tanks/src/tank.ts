import * as THREE from "three";
import { plateFromLocalNormal, plateThickness, type PlateId } from "./armor";
import type { TankDef, TeamId } from "./defs";
import type { NetPose } from "./net";
import { followHull } from "./drive";
import { clamp, raySlab, shortestAngle } from "./math";
import { collideCircle, terrainHeight, terrainNormal } from "./terrain";
import { addOutline, toonMaterial } from "./toon";

export interface DriveOrder {
  throttle: number;
  steer: number;
  aimPoint: THREE.Vector3 | null;
  fire: boolean;
}

export interface TankRayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  plate: PlateId;
  part: "hull" | "turret";
}

const _up = new THREE.Vector3();
const _heading = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _ortho = new THREE.Vector3();
const _worldDir = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _barrel = new THREE.Vector3();
const _inv = new THREE.Matrix4();

export class Tank {
  readonly def: TankDef;
  readonly team: TeamId;
  hp: number;
  alive = true;
  reload = 0;
  speed = 0;
  hullYaw = 0;
  localYaw = 0;
  gunPitch = 0;
  bloom: number;
  alignError = 0;
  hpLock = 0;
  netId = "";
  label = "";
  outOfArc = false;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly root = new THREE.Group();
  readonly turret = new THREE.Group();
  readonly gunPivot = new THREE.Group();
  private readonly smoothedUp = new THREE.Vector3(0, 1, 0);
  private readonly paint: THREE.MeshToonMaterial[] = [];
  private flash = 0;
  private flashColor = new THREE.Color(0xffaa55);
  private recoil = 0;
  private hullYawRate = 0;
  private turretYawRate = 0;
  private gunPitchRate = 0;
  private leanPitch = 0;
  private leanRoll = 0;
  private readonly wheels: THREE.Object3D[] = [];
  private disposed = false;
  maxHp: number;
  speedScale = 1;
  reloadScale = 1;

  constructor(def: TankDef, team: TeamId) {
    this.def = def;
    this.team = team;
    this.maxHp = def.hp;
    this.hp = def.hp;
    this.bloom = def.accuracy;
    this.root.matrixAutoUpdate = false;
    this.buildMesh();
  }

  get displayName(): string {
    if (this.label) return this.label;
    return `${this.team === "player" ? "己" : "敌"} · ${this.def.name}`;
  }

  spawn(x: number, z: number, yaw: number): void {
    this.position.set(x, terrainHeight(x, z), z);
    this.hullYaw = yaw;
    this.localYaw = 0;
    this.gunPitch = 0;
    this.speed = 0;
    this.hullYawRate = 0;
    this.turretYawRate = 0;
    this.gunPitchRate = 0;
    this.leanPitch = 0;
    this.leanRoll = 0;
    this.velocity.set(0, 0, 0);
    this.hp = this.maxHp;
    this.alive = true;
    this.reload = 0;
    this.bloom = this.def.accuracy;
    this.alignError = Math.PI;
    this.outOfArc = false;
    const n = terrainNormal(x, z);
    this.smoothedUp.set(n.x, n.y, n.z);
    this.writeHullMatrix();
    this.turret.rotation.y = 0;
    this.gunPivot.rotation.x = 0;
    this.root.updateMatrixWorld(true);
  }

  drive(dt: number, throttleIn: number, steerIn: number, follow = false): void {
    const worldTurretYaw = this.hullYaw + this.localYaw;

    if (this.alive) {
      const throttle = clamp(throttleIn, -1, 1);
      const steer = clamp(steerIn, -1, 1);
      const prevSpeed = this.speed;
      const topSpeed = this.def.topSpeed * this.speedScale;
      const reverseSpeed = this.def.reverseSpeed * this.speedScale;
      let targetSpeed = throttle >= 0 ? throttle * topSpeed : throttle * reverseSpeed;
      const aheadX = this.position.x + Math.sin(this.hullYaw);
      const aheadZ = this.position.z + Math.cos(this.hullYaw);
      const slope = terrainHeight(aheadX, aheadZ) - terrainHeight(this.position.x, this.position.z);
      if (targetSpeed > 0 && slope > 0) targetSpeed *= Math.max(0.45, 1 - slope * 1.1);
      if (targetSpeed < 0 && slope < 0) targetSpeed *= Math.max(0.6, 1 - Math.abs(slope) * 0.5);
      const braking = throttle === 0 || (throttle !== 0 && Math.sign(throttle) !== Math.sign(this.speed) && Math.abs(this.speed) > 0.2);
      const speedRatio = Math.min(1, Math.abs(this.speed) / Math.max(0.5, topSpeed));
      const traction = braking ? 1 : 1.1 - 0.34 * speedRatio;
      const rate = (braking ? this.def.brake : this.def.accel * traction);
      this.speed += clamp(targetSpeed - this.speed, -rate * dt, rate * dt);

      const hull = follow ? followHull(this.def.hullTurn, this.def.hullYawAccel, this.def.turnBleed) : null;
      const yawCap = hull ? hull.turn : this.def.hullTurn;
      const yawAccel = hull ? hull.accel : this.def.hullYawAccel;
      const bleed = hull ? hull.bleed : this.def.turnBleed;
      const desiredYawRate = steer * yawCap * (1 - this.def.speedTurn * speedRatio);
      this.hullYawRate = slewRate(this.hullYawRate, desiredYawRate, yawAccel, dt);
      if (Math.abs(steer) < 0.01 && Math.abs(this.hullYawRate) < this.def.hullYawAccel * dt) this.hullYawRate = 0;
      this.hullYaw += this.hullYawRate * dt;
      const turning = Math.min(1, Math.abs(this.hullYawRate) / Math.max(0.05, this.def.hullTurn));
      if (turning > 0.08 && Math.abs(this.speed) > 0.3) {
        this.speed *= Math.exp(-dt * bleed * turning);
      }

      const next = collideCircle(
        this.position.x + Math.sin(this.hullYaw) * this.speed * dt,
        this.position.z + Math.cos(this.hullYaw) * this.speed * dt,
        this.def.radius,
      );
      const movedX = next.x - this.position.x;
      const movedZ = next.z - this.position.z;
      this.position.x = next.x;
      this.position.z = next.z;
      if (Math.hypot(movedX, movedZ) < Math.abs(this.speed) * dt * 0.25) {
        this.speed *= 0.55;
      }
      this.updateLean(dt, (this.speed - prevSpeed) / Math.max(dt, 1e-4), this.hullYawRate);
      this.velocity.set(movedX / Math.max(dt, 1e-4), 0, movedZ / Math.max(dt, 1e-4));
    } else {
      this.speed = 0;
      this.hullYawRate = 0;
      this.velocity.set(0, 0, 0);
      this.updateLean(dt, 0, 0);
    }

    this.localYaw = worldTurretYaw - this.hullYaw;
    if (this.def.arc < Math.PI - 0.01) {
      this.localYaw = clamp(this.localYaw, -this.def.arc, this.def.arc);
    }

    const targetY = terrainHeight(this.position.x, this.position.z);
    this.position.y += (targetY - this.position.y) * (1 - Math.exp(-dt * 12));
    const n = terrainNormal(this.position.x, this.position.z);
    this.smoothedUp.lerp(new THREE.Vector3(n.x, n.y, n.z), 1 - Math.exp(-dt * 8));
    if (this.smoothedUp.lengthSq() < 1e-6) this.smoothedUp.set(0, 1, 0);
    this.smoothedUp.normalize();
    this.writeHullMatrix();
    this.turret.rotation.y = this.localYaw;
    this.gunPivot.rotation.x = -this.gunPitch;
    this.root.updateMatrixWorld(true);

    const moving = Math.min(1, Math.abs(this.speed) / this.def.topSpeed);
    const targetBloom = this.def.accuracy + moving * this.def.moveBloom;
    this.bloom += (targetBloom - this.bloom) * (1 - Math.exp(-dt * 5));
    this.reload = Math.max(0, this.reload - dt);
    this.recoil = Math.max(0, this.recoil - dt * 3.2);
    this.flash = Math.max(0, this.flash - dt * 2.4);
    for (const mat of this.paint) {
      mat.emissive.copy(this.flashColor);
      mat.emissiveIntensity = this.flash;
    }

    const spin = this.speed * dt * 1.6;
    for (const wheel of this.wheels) wheel.rotation.x += spin;
  }

  /** Point the turret at a world position and fire if the gun is ready. */
  aim(dt: number, aimPoint: THREE.Vector3 | null, fire: boolean): boolean {
    this.outOfArc = false;
    if (this.alive && aimPoint) {
      this.turret.getWorldPosition(_pivot);
      _worldDir.copy(aimPoint).sub(_pivot);
      if (_worldDir.lengthSq() > 0.04) {
        _worldDir.normalize();
        _inv.copy(this.root.matrixWorld).invert();
        _localDir.copy(_worldDir).transformDirection(_inv);
        let desiredYaw = Math.atan2(_localDir.x, _localDir.z);
        const desiredPitch = Math.atan2(_localDir.y, Math.hypot(_localDir.x, _localDir.z));
        if (this.def.arc < Math.PI - 0.01 && Math.abs(desiredYaw) > this.def.arc + 0.01) {
          this.outOfArc = true;
        }
        if (this.def.arc < Math.PI - 0.01) desiredYaw = clamp(desiredYaw, -this.def.arc, this.def.arc);
        const yaw = chaseAngle(this.localYaw, this.turretYawRate, desiredYaw, this.def.turretTurn, this.def.turretAccel, dt);
        this.localYaw = yaw.angle;
        this.turretYawRate = yaw.rate;
        const pitchTarget = clamp(desiredPitch, this.def.depression, this.def.elevation);
        const pitch = chaseAngle(this.gunPitch, this.gunPitchRate, pitchTarget, this.def.gunPitchRate, this.def.gunPitchAccel, dt);
        this.gunPitch = pitch.angle;
        this.gunPitchRate = pitch.rate;
      }
    }

    this.turret.rotation.y = this.localYaw;
    this.gunPivot.rotation.x = -this.gunPitch;
    this.gunPivot.position.z = this.def.turret.l / 2 - 0.12 - this.recoil * (0.24 + this.def.caliber / 700);
    this.root.updateMatrixWorld(true);

    if (aimPoint) {
      this.barrelDirection(_barrel);
      this.muzzlePosition(_muzzle);
      _worldDir.copy(aimPoint).sub(_muzzle);
      if (_worldDir.lengthSq() > 0.01) {
        _worldDir.normalize();
        this.alignError = Math.acos(clamp(_barrel.dot(_worldDir), -1, 1));
      }
    }

    if (!this.alive || !fire || this.reload > 0 || this.outOfArc) return false;
    this.reload = this.def.reload * this.reloadScale;
    this.recoil = 1;
    this.leanPitch -= 0.014;
    this.bloom = Math.min(1.2, this.bloom + 0.22);
    return true;
  }

  /** Put the gun exactly on the shared aim and fire along it. No chase lag. */
  lockAim(localYaw: number, pitch: number, fire: boolean): boolean {
    this.localYaw = localYaw;
    this.gunPitch = pitch;
    this.turretYawRate = 0;
    this.gunPitchRate = 0;
    this.alignError = 0;
    this.turret.rotation.y = this.localYaw;
    this.gunPivot.rotation.x = -this.gunPitch;
    this.gunPivot.position.z = this.def.turret.l / 2 - 0.12 - this.recoil * (0.24 + this.def.caliber / 700);
    this.root.updateMatrixWorld(true);
    if (!this.alive || !fire || this.reload > 0 || this.outOfArc) return false;
    this.reload = this.def.reload * this.reloadScale;
    this.recoil = 1;
    this.leanPitch -= 0.014;
    this.bloom = Math.min(1.2, this.bloom + 0.22);
    return true;
  }

  refreshPose(): void {
    this.position.y = terrainHeight(this.position.x, this.position.z);
    this.writeHullMatrix();
    this.turret.rotation.y = this.localYaw;
    this.gunPivot.rotation.x = -this.gunPitch;
    this.root.updateMatrixWorld(true);
  }

  applyNetwork(pose: NetPose, dt: number): void {
    if (!this.alive) return;
    const prevYaw = this.hullYaw;
    const prevSpeed = this.speed;
    const gain = 1 - Math.exp(-dt * 14);
    this.position.x += (pose.x - this.position.x) * gain;
    this.position.z += (pose.z - this.position.z) * gain;
    this.hullYaw += shortestAngle(this.hullYaw, pose.hullYaw) * gain;
    const targetYaw = this.def.arc < Math.PI - 0.01 ? clamp(pose.localYaw, -this.def.arc, this.def.arc) : pose.localYaw;
    this.localYaw += shortestAngle(this.localYaw, targetYaw) * gain;
    if (this.def.arc < Math.PI - 0.01) this.localYaw = clamp(this.localYaw, -this.def.arc, this.def.arc);
    this.gunPitch += (pose.gunPitch - this.gunPitch) * gain;
    const yawRate = shortestAngle(prevYaw, this.hullYaw) / Math.max(dt, 1e-3);
    const fwdAccel = (pose.speed - prevSpeed) / Math.max(dt, 1e-3);
    this.speed = pose.speed;
    this.updateLean(dt, fwdAccel, yawRate);
    if (performance.now() >= this.hpLock || pose.hp <= this.hp) this.hp = Math.max(0, pose.hp);
    if (!pose.alive || this.hp <= 0) {
      this.destroy();
      return;
    }
    this.refreshPose();
  }

  separateFrom(other: Tank): void {
    if (!this.alive && !other.alive) return;
    const dx = other.position.x - this.position.x;
    const dz = other.position.z - this.position.z;
    const min = this.def.radius + other.def.radius;
    const d = Math.hypot(dx, dz);
    if (d >= min || d < 1e-4) {
      if (d < 1e-4) this.position.x -= 0.05;
      return;
    }
    const push = (min - d) / 2;
    const nx = dx / d;
    const nz = dz / d;
    this.position.x -= nx * push;
    this.position.z -= nz * push;
    other.position.x += nx * push;
    other.position.z += nz * push;
    const a = collideCircle(this.position.x, this.position.z, this.def.radius);
    const b = collideCircle(other.position.x, other.position.z, other.def.radius);
    this.position.x = a.x;
    this.position.z = a.z;
    other.position.x = b.x;
    other.position.z = b.z;
  }

  barrelDirection(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, 1).transformDirection(this.gunPivot.matrixWorld);
  }

  /** True when a world direction is outside this tank's forward firing arc. */
  directionOutsideArc(dir: THREE.Vector3): boolean {
    if (this.def.arc >= Math.PI - 0.01) return false;
    const yaw = Math.atan2(dir.x, dir.z);
    const local = Math.atan2(Math.sin(yaw - this.hullYaw), Math.cos(yaw - this.hullYaw));
    return Math.abs(local) > this.def.arc + 0.02;
  }

  muzzlePosition(out: THREE.Vector3): THREE.Vector3 {
    return this.gunPivot.localToWorld(out.set(0, 0.02, this.def.gun.length));
  }

  aimPivot(out: THREE.Vector3): THREE.Vector3 {
    return this.turret.getWorldPosition(out);
  }

  nominalOf(plate: PlateId): number {
    return plateThickness(this.def.armor, plate);
  }

  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number, pad = 0): TankRayHit | null {
    const hull = this.rayPart(
      this.root.matrixWorld,
      -this.def.hull.w / 2 - pad,
      this.def.hull.bottom - pad,
      -this.def.hull.l / 2 - pad,
      this.def.hull.w / 2 + pad,
      this.def.hull.bottom + this.def.hull.h + pad,
      this.def.hull.l / 2 + pad,
      "hull",
      origin,
      dir,
      maxDist,
    );
    const turret = this.rayPart(
      this.turret.matrixWorld,
      -this.def.turret.w / 2 - pad,
      -this.def.turret.h / 2 - pad,
      -this.def.turret.l / 2 - pad,
      this.def.turret.w / 2 + pad,
      this.def.turret.h / 2 + pad,
      this.def.turret.l / 2 + pad,
      "turret",
      origin,
      dir,
      maxDist,
    );
    if (hull && turret) return hull.distance <= turret.distance ? hull : turret;
    return hull ?? turret;
  }

  flashHit(outcome: "pen" | "bounce" | "block"): void {
    this.flash = 1;
    if (outcome === "pen") this.flashColor.setHex(0xff7a2a);
    else if (outcome === "bounce") this.flashColor.setHex(0x8ec8ff);
    else this.flashColor.setHex(0xf0efe6);
  }

  destroy(): void {
    this.alive = false;
    this.hp = 0;
    this.turret.position.y += 0.28;
    this.turret.rotation.z = this.team === "player" ? 0.35 : -0.4;
  }

  dispose(scene: THREE.Scene): void {
    if (this.disposed) return;
    this.disposed = true;
    scene.remove(this.root);
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else if (material) material.dispose();
    });
  }

  private rayPart(
    matrix: THREE.Matrix4,
    minx: number,
    miny: number,
    minz: number,
    maxx: number,
    maxy: number,
    maxz: number,
    part: "hull" | "turret",
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
  ): TankRayHit | null {
    _inv.copy(matrix).invert();
    const localOrigin = origin.clone().applyMatrix4(_inv);
    const localDir = dir.clone().transformDirection(_inv);
    const hit = raySlab(
      localOrigin.x,
      localOrigin.y,
      localOrigin.z,
      localDir.x,
      localDir.y,
      localDir.z,
      minx,
      miny,
      minz,
      maxx,
      maxy,
      maxz,
    );
    if (!hit || hit.t < 0 || hit.t > maxDist) return null;
    const normal = new THREE.Vector3(hit.nx, hit.ny, hit.nz).transformDirection(matrix);
    if (normal.dot(dir) > 0) normal.multiplyScalar(-1);
    return {
      distance: hit.t,
      point: origin.clone().addScaledVector(dir, hit.t),
      normal,
      plate: plateFromLocalNormal(part, { x: hit.nx, y: hit.ny, z: hit.nz }),
      part,
    };
  }

  private updateLean(dt: number, forwardAccel: number, yawRate: number): void {
    const pitchTarget = clamp(-forwardAccel * 0.0038, -0.026, 0.02);
    const rollTarget = clamp(yawRate * 0.055, -0.034, 0.034);
    this.leanPitch += (pitchTarget - this.leanPitch) * (1 - Math.exp(-dt * 5.5));
    this.leanRoll += (rollTarget - this.leanRoll) * (1 - Math.exp(-dt * 7));
  }

  private writeHullMatrix(): void {
    _up.copy(this.smoothedUp);
    _heading.set(Math.sin(this.hullYaw), 0, Math.cos(this.hullYaw));
    _forward.copy(_heading).projectOnPlane(_up);
    if (_forward.lengthSq() < 1e-8) {
      _forward.set(Math.sin(this.hullYaw + 0.01), 0, Math.cos(this.hullYaw + 0.01)).projectOnPlane(_up);
    }
    _forward.normalize();
    _right.crossVectors(_up, _forward).normalize();
    _ortho.crossVectors(_right, _up).normalize();
    applyLean(_right, _up, _ortho, this.leanPitch, this.leanRoll);
    this.root.matrix.makeBasis(_right, _up, _ortho);
    this.root.matrix.setPosition(this.position);
  }

  private buildMesh(): void {
    const { hull, turret, gun } = this.def;
    const id = this.def.id;
    const bodyColor = this.team === "enemy" ? mixColor(this.def.body, 0xff5a6e, 0.72) : this.def.body;
    const accent = this.team === "player" ? 0x3aa0ff : 0xffd15a;
    const bodyMat = toonMaterial(bodyColor, true);
    const turretMat = toonMaterial(mixColor(bodyColor, 0xfff6e4, 0.28), true);
    const darkMat = toonMaterial(this.def.dark, true);
    const gunMat = toonMaterial(0x3a4250, true);
    const accentMat = toonMaterial(accent);
    const cream = toonMaterial(0xfff6e4);
    this.paint.push(bodyMat, gunMat);

    const trackW = hull.w * (id === "heavy" ? 0.22 : id === "td" ? 0.18 : 0.16);
    const trackH = hull.bottom + hull.h * (id === "heavy" ? 0.62 : 0.55);
    const bodyW = Math.max(0.7, hull.w - trackW * 2 + 0.06);
    const body = this.mesh(new THREE.BoxGeometry(bodyW, hull.h * 0.7, hull.l * 0.76), bodyMat, 0, hull.bottom + hull.h * 0.58, id === "td" ? 0.08 : -0.06);
    addOutline(body, this.root);
    const glacis = this.mesh(
      new THREE.BoxGeometry(bodyW * 0.94, hull.h * 0.34, hull.l * 0.32),
      bodyMat,
      0,
      hull.bottom + hull.h * (id === "td" ? 0.6 : 0.68),
      hull.l * 0.3,
    );
    glacis.rotation.x = id === "td" ? -0.58 : -0.38;
    this.mesh(new THREE.BoxGeometry(bodyW * 0.88, hull.h * 0.26, hull.l * 0.14), darkMat, 0, hull.bottom + hull.h * 0.52, -hull.l * 0.38);

    const trackGeo = new THREE.BoxGeometry(trackW, trackH, hull.l * 0.94);
    const wheelGeo = new THREE.CylinderGeometry(trackH * 0.26, trackH * 0.26, trackW * 0.7, 10);
    const shoe = toonMaterial(0x241c16);
    for (const side of [-1, 1] as const) {
      const x = side * (hull.w / 2 - trackW / 2 - 0.01);
      const track = this.mesh(trackGeo, darkMat, x, trackH / 2, 0);
      addOutline(track, this.root, 1.02);
      this.mesh(new THREE.BoxGeometry(trackW * 0.16, trackH * 0.9, hull.l * 0.88), shoe, x + side * trackW * 0.3, trackH / 2, 0);
      for (let i = 0; i < 5; i++) {
        const wheel = new THREE.Mesh(wheelGeo, cream);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, trackH * 0.32, -hull.l * 0.32 + i * (hull.l * 0.16));
        this.root.add(wheel);
        this.wheels.push(wheel);
      }
      for (const end of [-1, 1]) {
        const idler = new THREE.Mesh(new THREE.SphereGeometry(trackH * 0.28, 10, 8), cream);
        idler.scale.set(0.72, 1, 1);
        idler.position.set(x, trackH * 0.34, end * hull.l * 0.4);
        this.root.add(idler);
      }
    }

    this.turret.position.set(0, hull.bottom + hull.h + turret.h / 2 - 0.05, turret.z);
    this.root.add(this.turret);
    if (id === "medium") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), turretMat);
      dome.scale.set(turret.w, turret.h, turret.l);
      this.turret.add(dome);
      addOutline(dome, this.turret, 1.04);
    } else if (id === "td") {
      const casemate = this.mesh(new THREE.BoxGeometry(turret.w, turret.h, turret.l * 0.82), turretMat, 0, 0, -0.04, this.turret);
      addOutline(casemate, this.turret);
      const nose = this.mesh(new THREE.BoxGeometry(turret.w * 0.7, turret.h * 0.62, turret.l * 0.36), turretMat, 0, -0.02, turret.l * 0.38, this.turret);
      nose.rotation.x = -0.4;
    } else {
      const box = this.mesh(new THREE.BoxGeometry(turret.w, turret.h * 0.76, turret.l), turretMat, 0, -turret.h * 0.08, 0, this.turret);
      addOutline(box, this.turret);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(turret.w * 0.26, 12, 8), turretMat);
      cap.scale.y = 0.65;
      cap.position.y = turret.h * 0.26;
      this.turret.add(cap);
    }
    if (id !== "td") {
      this.mesh(new THREE.BoxGeometry(turret.w * 0.7, turret.h * 0.36, turret.l * 0.28), darkMat, 0, -turret.h * 0.05, -turret.l * 0.34, this.turret);
    }
    this.mesh(new THREE.BoxGeometry(turret.w * 0.55, 0.08, turret.l * 0.28), accentMat, 0, turret.h * 0.4, 0.04, this.turret);
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.07, 8), cream);
    hatch.position.set(-turret.w * 0.14, turret.h * 0.42, -turret.l * 0.06);
    this.turret.add(hatch);

    this.gunPivot.position.set(0, id === "td" ? 0 : turret.h * 0.02, turret.l / 2 - 0.04);
    this.turret.add(this.gunPivot);
    const thick = id === "heavy" ? 1.3 : id === "td" ? 1.2 : 1;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(gun.radius * thick, gun.radius * 0.82, gun.length, 10), gunMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = gun.length / 2;
    barrel.castShadow = true;
    this.gunPivot.add(barrel);
    addOutline(barrel, this.gunPivot, 1.06);
    this.mesh(new THREE.BoxGeometry(gun.radius * 4.6, gun.radius * 3.2, 0.26), gunMat, 0, 0, 0.06, this.gunPivot);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(gun.radius * thick * 1.28, gun.radius * thick * 1.1, 0.2, 10), accentMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.z = gun.length - 0.02;
    this.gunPivot.add(muzzle);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.42), accentMat);
    nose.position.set(0, hull.bottom + hull.h * 0.98, hull.l * 0.28);
    this.root.add(nose);
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), accentMat);
      lamp.position.set(side * bodyW * 0.32, hull.bottom + hull.h * 0.74, hull.l * 0.34);
      this.root.add(lamp);
    }
  }

  private mesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D = this.root,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}


function slewRate(current: number, target: number, accel: number, dt: number): number {
  return current + clamp(target - current, -accel * dt, accel * dt);
}

/** Accelerate an angle toward a target without overshooting. */
function chaseAngle(
  angle: number,
  rate: number,
  target: number,
  maxRate: number,
  accel: number,
  dt: number,
): { angle: number; rate: number } {
  const diff = shortestAngle(angle, target);
  if (Math.abs(diff) < 1e-4) {
    const next = slewRate(rate, 0, accel, dt);
    return Math.abs(next) <= accel * dt ? { angle: target, rate: 0 } : { angle, rate: next };
  }
  const stop = (rate * rate) / (2 * accel + 1e-6);
  const sameWay = rate * diff > 0;
  const desired = sameWay && Math.abs(diff) <= stop ? 0 : Math.sign(diff) * maxRate;
  const nextRate = slewRate(rate, desired, accel, dt);
  const step = nextRate * dt;
  if (step * diff > 0 && Math.abs(step) >= Math.abs(diff)) return { angle: angle + diff, rate: 0 };
  return { angle: angle + step, rate: nextRate };
}

function applyLean(right: THREE.Vector3, up: THREE.Vector3, forward: THREE.Vector3, pitch: number, roll: number): void {
  if (Math.abs(pitch) < 1e-5 && Math.abs(roll) < 1e-5) return;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const fx = forward.x;
  const fy = forward.y;
  const fz = forward.z;
  const ux = up.x;
  const uy = up.y;
  const uz = up.z;
  forward.set(fx * cp + ux * sp, fy * cp + uy * sp, fz * cp + uz * sp);
  up.set(ux * cp - fx * sp, uy * cp - fy * sp, uz * cp - fz * sp);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const rx = right.x;
  const ry = right.y;
  const rz = right.z;
  const ux2 = up.x;
  const uy2 = up.y;
  const uz2 = up.z;
  right.set(rx * cr + ux2 * sr, ry * cr + uy2 * sr, rz * cr + uz2 * sr);
  up.set(ux2 * cr - rx * sr, uy2 * cr - ry * sr, uz2 * cr - rz * sr);
  right.normalize();
  up.normalize();
  forward.normalize();
}

function mixColor(a: number, b: number, t: number): number {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  return ca.lerp(cb, t).getHex();
}
