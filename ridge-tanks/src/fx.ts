import * as THREE from "three";
import { SHELL_SPEED } from "./defs";
import type { Tank } from "./tank";

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();

const TRAIL = 18;

export class Shell {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  age = 0;
  alive = true;
  gameplay = true;
  id = "";
  private readonly trail = new Float32Array(TRAIL * 3);
  private trailCount = 0;
  private readonly trailAttr: THREE.BufferAttribute;
  private readonly trailGeo: THREE.BufferGeometry;

  constructor(
    readonly owner: Tank,
    position: THREE.Vector3,
    direction: THREE.Vector3,
  ) {
    this.position.copy(position);
    this.velocity.copy(direction).normalize().multiplyScalar(SHELL_SPEED);
    const color = owner.team === "player" ? 0xffe14a : 0xff4d6a;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color }));
    const streak = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 8), new THREE.MeshBasicMaterial({ color }));
    streak.position.z = -4.1;
    this.trailGeo = new THREE.BufferGeometry();
    this.trailAttr = new THREE.BufferAttribute(this.trail, 3);
    this.trailGeo.setAttribute("position", this.trailAttr);
    this.trailGeo.setDrawRange(0, 0);
    const line = new THREE.Line(
      this.trailGeo,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    this.group.add(head, streak, line, new THREE.PointLight(color, 2.8, 10));
    this.pushTrail();
    this.sync();
  }

  sync(): void {
    this.group.position.copy(this.position);
    _dir.copy(this.velocity);
    if (_dir.lengthSq() > 1e-8) {
      _dir.normalize();
      this.group.quaternion.setFromUnitVectors(Z_AXIS, _dir);
    }
    this.pushTrail();
    this.trailAttr.needsUpdate = true;
    this.trailGeo.setDrawRange(0, this.trailCount);
  }

  private pushTrail(): void {
    if (this.trailCount < TRAIL) {
      const i = this.trailCount * 3;
      this.trail[i] = this.position.x;
      this.trail[i + 1] = this.position.y;
      this.trail[i + 2] = this.position.z;
      this.trailCount += 1;
      return;
    }
    this.trail.copyWithin(0, 3);
    const i = (TRAIL - 1) * 3;
    this.trail[i] = this.position.x;
    this.trail[i + 1] = this.position.y;
    this.trail[i + 2] = this.position.z;
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
  }
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  max: number;
  ring?: boolean;
}

export class SparkField {
  private readonly items: Spark[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  burst(point: THREE.Vector3, color: number, count: number, speed: number, life = 0.42): void {
    for (let i = 0; i < count; i++) {
      if (this.items.length > 90) this.kill(0);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.16 + Math.random() * 0.14, 6, 6),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
      );
      mesh.position.copy(point);
      this.scene.add(mesh);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * speed,
        Math.random() * speed * 0.8,
        (Math.random() - 0.5) * speed,
      );
      this.items.push({ mesh, vel, life, max: life });
    }
  }

  stamp(point: THREE.Vector3, outcome: "pen" | "bounce" | "block"): void {
    const color = outcome === "pen" ? 0xff7a2a : outcome === "bounce" ? 0x8fd0ff : 0xf0ece2;
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(outcome === "pen" ? 0.35 : 0.2, outcome === "pen" ? 0.72 : 0.48, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(point);
    mesh.position.y += 0.2;
    this.scene.add(mesh);
    this.items.push({ mesh, vel: new THREE.Vector3(), life: 0.62, max: 0.62, ring: true });
    const count = outcome === "pen" ? 22 : outcome === "bounce" ? 16 : 10;
    this.burst(point, color, count, outcome === "bounce" ? 10 : 8, outcome === "pen" ? 0.7 : 0.45);
  }

  muzzle(point: THREE.Vector3, direction: THREE.Vector3, color: number): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    mesh.position.copy(point).addScaledVector(direction, 0.4);
    this.scene.add(mesh);
    this.items.push({
      mesh,
      vel: direction.clone().multiplyScalar(2),
      life: 0.08,
      max: 0.08,
    });
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const spark = this.items[i];
      spark.life -= dt;
      if (spark.life <= 0) {
        this.kill(i);
        continue;
      }
      const mat = spark.mesh.material as THREE.MeshBasicMaterial;
      if (spark.ring) {
        const t = 1 - spark.life / spark.max;
        spark.mesh.scale.setScalar(1 + t * 5);
        mat.opacity = Math.max(0, spark.life / spark.max);
        continue;
      }
      spark.vel.y -= 6 * dt;
      spark.mesh.position.addScaledVector(spark.vel, dt);
      mat.opacity = Math.max(0, spark.life / spark.max);
      const scale = 0.4 + 0.8 * (spark.life / spark.max);
      spark.mesh.scale.setScalar(scale);
    }
  }

  clear(): void {
    while (this.items.length) this.kill(0);
  }

  private kill(index: number): void {
    const spark = this.items[index];
    this.scene.remove(spark.mesh);
    spark.mesh.geometry.dispose();
    const material = spark.mesh.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material.dispose();
    this.items.splice(index, 1);
  }
}
