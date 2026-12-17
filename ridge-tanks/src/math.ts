export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function moveToward(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

/** Signed shortest turn from `from` to `to`, in radians, range (-PI, PI]. */
export function shortestAngle(from: number, to: number): number {
  let d = to - from;
  const pi2 = Math.PI * 2;
  d = ((((d + Math.PI) % pi2) + pi2) % pi2) - Math.PI;
  return d;
}

export interface SlabHit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
}

/** Ray vs axis-aligned box. Direction should be normalized. Returns the entry hit. */
export function raySlab(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minx: number,
  miny: number,
  minz: number,
  maxx: number,
  maxy: number,
  maxz: number,
): SlabHit | null {
  let tmin = 0;
  let tmax = Number.POSITIVE_INFINITY;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  const axes: Array<[number, number, number, number, 0 | 1 | 2]> = [
    [ox, dx, minx, maxx, 0],
    [oy, dy, miny, maxy, 1],
    [oz, dz, minz, maxz, 2],
  ];

  for (const [o, d, mn, mx, axis] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < mn || o > mx) return null;
      continue;
    }
    let t1 = (mn - o) / d;
    let t2 = (mx - o) / d;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = 0;
      nz = 0;
      if (axis === 0) nx = sign;
      else if (axis === 1) ny = sign;
      else nz = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (tmax < 0) return null;
  if (tmin < 0) {
    const faces: Array<[number, number, number, number]> = [
      [ox - minx, -1, 0, 0],
      [maxx - ox, 1, 0, 0],
      [oy - miny, 0, -1, 0],
      [maxy - oy, 0, 1, 0],
      [oz - minz, 0, 0, -1],
      [maxz - oz, 0, 0, 1],
    ];
    let best = Number.POSITIVE_INFINITY;
    nx = 0;
    ny = 0;
    nz = 1;
    for (const [dist, fx, fy, fz] of faces) {
      if (dist < best) {
        best = dist;
        nx = fx;
        ny = fy;
        nz = fz;
      }
    }
    return { t: 0, nx, ny, nz };
  }
  return { t: tmin, nx, ny, nz };
}
