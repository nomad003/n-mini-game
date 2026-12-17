import * as THREE from "three";

let gradient: THREE.DataTexture | null = null;

export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([
    96, 108, 128, 255,
    170, 182, 198, 255,
    228, 234, 240, 255,
    255, 255, 255, 255,
  ]);
  gradient = new THREE.DataTexture(data, 4, 1);
  gradient.format = THREE.RGBAFormat;
  gradient.magFilter = THREE.NearestFilter;
  gradient.minFilter = THREE.NearestFilter;
  gradient.colorSpace = THREE.SRGBColorSpace;
  gradient.needsUpdate = true;
  return gradient;
}

const shared = new Map<string, THREE.MeshToonMaterial>();
let outlineMat: THREE.MeshBasicMaterial | null = null;

export function toonMaterial(color: number, unique = false): THREE.MeshToonMaterial {
  if (!unique) {
    const cached = shared.get(String(color));
    if (cached) return cached;
  }
  const mat = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
  if (!unique) shared.set(String(color), mat);
  return mat;
}

/** A thin dark rim, scaled slightly past the mesh. Not a copied outline shader. */
export function addOutline(mesh: THREE.Mesh, parent: THREE.Object3D, amount = 1.035): void {
  if (!outlineMat) outlineMat = new THREE.MeshBasicMaterial({ color: 0x2a3344, side: THREE.BackSide });
  const shell = new THREE.Mesh(mesh.geometry, outlineMat);
  shell.position.copy(mesh.position);
  shell.rotation.copy(mesh.rotation);
  shell.scale.copy(mesh.scale).multiplyScalar(amount);
  shell.castShadow = false;
  shell.receiveShadow = false;
  parent.add(shell);
}
