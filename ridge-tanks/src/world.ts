import * as THREE from "three";
import { raySlab } from "./math";
import {
  OBSTACLES,
  coverMaxHp,
  isCoverDown,
  obstacleBounds,
  resetCover,
  terrainHeight,
  terrainNormal,
  type ObstacleData,
} from "./terrain";
import { addOutline, toonGradient, toonMaterial } from "./toon";

export interface StaticHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  kind: "terrain" | "obstacle";
  cover?: number;
}

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class World {
  readonly group = new THREE.Group();
  private readonly intact: THREE.Group[] = [];
  private readonly rubble: THREE.Group[] = [];
  private readonly cracks: THREE.Mesh[] = [];

  constructor() {
    this.group.add(this.buildTerrain());
    OBSTACLES.forEach((obstacle, index) => {
      const intact = this.buildObstacle(obstacle);
      const rubble = this.buildRubble(obstacle);
      const crack = this.buildCrack(obstacle);
      rubble.visible = false;
      crack.visible = false;
      this.intact.push(intact);
      this.rubble.push(rubble);
      this.cracks.push(crack);
      this.group.add(intact, rubble, crack);
      void index;
    });
  }

  restore(): void {
    resetCover();
    for (let i = 0; i < this.intact.length; i++) {
      this.intact[i].visible = true;
      this.rubble[i].visible = false;
      this.cracks[i].visible = false;
    }
  }

  showCover(index: number, hp: number, destroyed: boolean): void {
    const intact = this.intact[index];
    const rubble = this.rubble[index];
    const crack = this.cracks[index];
    if (!intact || !rubble || !crack) return;
    const max = coverMaxHp(OBSTACLES[index]);
    if (destroyed || hp <= 0) {
      intact.visible = false;
      rubble.visible = true;
      crack.visible = false;
      return;
    }
    crack.visible = hp < max * 0.55;
  }

  rayStatic(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): StaticHit | null {
    let best: StaticHit | null = null;
    const consider = (hit: StaticHit | null) => {
      if (!hit) return;
      if (hit.distance < 0 || hit.distance > maxDist) return;
      if (!best || hit.distance < best.distance) best = hit;
    };
    consider(this.rayObstacles(origin, dir, maxDist));
    consider(this.rayTerrain(origin, dir, maxDist));
    return best;
  }

  private rayObstacles(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): StaticHit | null {
    let best: StaticHit | null = null;
    for (let index = 0; index < OBSTACLES.length; index++) {
      if (isCoverDown(index)) continue;
      const obstacle = OBSTACLES[index];
      const b = obstacleBounds(obstacle);
      const hit = raySlab(
        origin.x,
        origin.y,
        origin.z,
        dir.x,
        dir.y,
        dir.z,
        b.minx,
        b.miny,
        b.minz,
        b.maxx,
        b.maxy,
        b.maxz,
      );
      if (!hit || hit.t > maxDist || hit.t < 0) continue;
      if (best && hit.t >= best.distance) continue;
      const point = origin.clone().addScaledVector(dir, hit.t);
      best = {
        distance: hit.t,
        point,
        normal: new THREE.Vector3(hit.nx, hit.ny, hit.nz),
        kind: "obstacle",
        cover: index,
      };
    }
    return best;
  }

  private rayTerrain(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): StaticHit | null {
    const step = 0.85;
    let prevT = 0;
    let prevAbove = origin.y - terrainHeight(origin.x, origin.z);
    for (let t = step; t <= maxDist; t += step) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      const above = y - terrainHeight(x, z);
      if (prevAbove > 0 && above <= 0) {
        let a = prevT;
        let b = t;
        for (let i = 0; i < 8; i++) {
          const m = (a + b) / 2;
          const mx = origin.x + dir.x * m;
          const my = origin.y + dir.y * m;
          const mz = origin.z + dir.z * m;
          if (my > terrainHeight(mx, mz)) a = m;
          else b = m;
        }
        const hx = origin.x + dir.x * b;
        const hz = origin.z + dir.z * b;
        const hy = terrainHeight(hx, hz);
        const n = terrainNormal(hx, hz);
        return {
          distance: b,
          point: new THREE.Vector3(hx, hy, hz),
          normal: new THREE.Vector3(n.x, n.y, n.z),
          kind: "terrain",
        };
      }
      prevT = t;
      prevAbove = above;
    }
    return null;
  }

  private buildTerrain(): THREE.Mesh {
    const size = 116;
    const seg = 110;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const nse = hash(Math.floor(x * 1.7), Math.floor(z * 1.7));
      const patch = hash(Math.floor(x * 0.18), Math.floor(z * 0.18));
      const sand = patch > 0.72;
      const r = sand ? 0.93 : 0.45 + nse * 0.06;
      const g = sand ? 0.84 : 0.78 + nse * 0.08;
      const b = sand ? 0.48 : 0.34 + patch * 0.04;
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshToonMaterial({
      vertexColors: true,
      gradientMap: toonGradient(),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildObstacle(o: ObstacleData): THREE.Group {
    const b = obstacleBounds(o);
    const group = new THREE.Group();
    if (o.kind === "building") {
      const wall = this.prop(group, new THREE.BoxGeometry(o.w, o.h * 0.78, o.d), 0xfff1d4, o.x, b.miny + o.h * 0.39, o.z);
      addOutline(wall, group, 1.02);
      const roof = this.prop(group, new THREE.BoxGeometry(o.w, o.h * 0.24, o.d), 0xe25d45, o.x, b.maxy - o.h * 0.12, o.z);
      addOutline(roof, group, 1.015);
      this.prop(group, new THREE.BoxGeometry(o.w * 0.22, o.h * 0.16, o.d * 0.16), 0xc44934, o.x + o.w * 0.22, b.maxy - o.h * 0.08, o.z - o.d * 0.18);
      const glass = toonMaterial(0x8fd4ff);
      const radius = Math.min(0.38, o.w * 0.1, o.h * 0.08);
      for (const wx of [-0.22, 0.22]) {
        const pane = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.08, 10), glass);
        pane.rotation.x = Math.PI / 2;
        pane.position.set(o.x + o.w * wx, b.miny + o.h * 0.48, b.maxz - 0.02);
        group.add(pane);
      }
      this.prop(group, new THREE.BoxGeometry(o.w * 0.22, o.h * 0.28, 0.08), 0x6b4a32, o.x, b.miny + o.h * 0.16, b.maxz - 0.02);
    } else if (o.kind === "rock") {
      const rock = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), toonMaterial(0xd2b6ee));
      rock.scale.set(o.w * 0.96, o.h * 0.96, o.d * 0.96);
      rock.position.set(o.x, b.miny + o.h * 0.48, o.z);
      rock.castShadow = true;
      group.add(rock);
      const nub = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), toonMaterial(0xf4e9ff));
      nub.scale.set(o.w * 0.42, o.h * 0.36, o.d * 0.42);
      nub.position.set(o.x + o.w * 0.12, b.maxy - o.h * 0.28, o.z - o.d * 0.08);
      group.add(nub);
    } else if (o.kind === "wall") {
      const wall = this.prop(group, new THREE.BoxGeometry(o.w, o.h * 0.78, o.d), 0xf6d7a4, o.x, b.miny + o.h * 0.39, o.z);
      addOutline(wall, group, 1.02);
      const alongX = o.w >= o.d;
      const count = Math.max(2, Math.round((alongX ? o.w : o.d) / 1.6));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count - 0.5;
        this.prop(
          group,
          new THREE.BoxGeometry(alongX ? o.w / count * 0.62 : o.w, o.h * 0.24, alongX ? o.d : o.d / count * 0.62),
          0xd08a42,
          o.x + (alongX ? t * o.w : 0),
          b.maxy - o.h * 0.12,
          o.z + (alongX ? 0 : t * o.d),
        );
      }
    } else {
      const hedge = toonMaterial(0x67c86a, true);
      hedge.side = THREE.DoubleSide;
      const body = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h * 0.72, o.d), hedge);
      body.position.set(o.x, b.miny + o.h * 0.36, o.z);
      body.castShadow = true;
      group.add(body);
      const capGeo = o.w >= o.d
        ? new THREE.CylinderGeometry(Math.min(o.d, o.h) * 0.28, Math.min(o.d, o.h) * 0.28, o.w, 8)
        : new THREE.CylinderGeometry(Math.min(o.w, o.h) * 0.28, Math.min(o.w, o.h) * 0.28, o.d, 8);
      const cap = new THREE.Mesh(capGeo, toonMaterial(0x3f9d4c));
      if (o.w >= o.d) cap.rotation.z = Math.PI / 2;
      else cap.rotation.x = Math.PI / 2;
      cap.position.set(o.x, b.maxy - Math.min(o.w, o.d) * 0.28, o.z);
      group.add(cap);
    }
    return group;
  }

  private buildCrack(o: ObstacleData): THREE.Mesh {
    const crack = new THREE.Mesh(
      new THREE.BoxGeometry(o.w * 0.7, 0.08, o.d * 0.12),
      toonMaterial(0x4a3428),
    );
    crack.position.set(o.x, Math.min(1.2, o.h * 0.45), o.z);
    crack.rotation.y = hash(o.x, o.z) * 1.2;
    return crack;
  }

  private buildRubble(o: ObstacleData): THREE.Group {
    const group = new THREE.Group();
    const count = o.kind === "building" ? 5 : 3;
    const color = o.kind === "building" ? 0xe7d3b0 : o.kind === "rock" ? 0xcbb6e0 : 0xe6c48a;
    for (let i = 0; i < count; i++) {
      const spin = hash(o.x + i * 3.1, o.z + 1.7);
      const slide = hash(o.z + i, o.x + 4);
      const piece = new THREE.Mesh(
        i % 2 === 0
          ? new THREE.BoxGeometry(0.55 + spin * 0.7, 0.22 + slide * 0.25, 0.4 + spin * 0.45)
          : new THREE.SphereGeometry(0.28 + spin * 0.22, 8, 6),
        toonMaterial(color),
      );
      piece.position.set(o.x + (spin - 0.5) * o.w * 0.7, 0.18 + slide * 0.2, o.z + (slide - 0.5) * o.d * 0.7);
      piece.rotation.y = spin * 3;
      piece.castShadow = true;
      group.add(piece);
    }
    return group;
  }

  private prop(group: THREE.Group, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, toonMaterial(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
}
