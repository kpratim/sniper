import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Material } from 'three/webgpu';
import { fbm, smoothstep } from '../core/math.ts';
import { heightAt, inDesert, roadZ, ROAD_HALF_WIDTH } from './heightfield.ts';

/** Builds an axis whose spacing is `fine` inside the given spans and grows geometrically outside them. */
function axis(limit: number, spans: [number, number, number][], grow = 1.16): number[] {
  const step = (v: number) => {
    let s = Infinity;
    for (const [a, b, f] of spans) { const d = v < a ? a - v : v > b ? v - b : 0; s = Math.min(s, f + d * (grow - 1)); }
    return s;
  };
  const out = [-limit];
  while (out[out.length - 1] < limit) out.push(Math.min(limit, out[out.length - 1] + step(out[out.length - 1])));
  return out;
}

const axes = (detail: number) => [
  axis(9000, [[-140, 70, 0.7 / detail], [-330, 330, 2.6 / detail], [-900, 900, 13 / detail]]),
  axis(9000, [[-62, 32, 0.7 / detail], [-690, -560, 1.5 / detail], [-1000, -300, 4.5 / detail], [-1900, -1000, 12 / detail]]),
];
const drawn = axes(1);
const cell = (a: number[], v: number) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };
/** Height of the ground as drawn: flat triangles, which differ by some centimetres from the smooth `heightAt`. For things that must lie exactly on it. */
export function surfaceAt(x: number, z: number, y?: number): number {
  if (!inDesert()) return heightAt(x, z, y);
  const [xs, zs] = drawn, i = cell(xs, x), j = cell(zs, z), u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (z - zs[j]) / (zs[j + 1] - zs[j]);
  const b = heightAt(xs[i + 1], zs[j]), c = heightAt(xs[i], zs[j + 1]);
  if (u + v <= 1) { const a = heightAt(xs[i], zs[j]); return a + (b - a) * u + (c - a) * v; }
  const d = heightAt(xs[i + 1], zs[j + 1]); return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

export function buildTerrain(material: Material, detail = 1): Group {
  const [xs, zs] = detail === 1 ? drawn : axes(detail);
  const nx = xs.length, nz = zs.length, n = nx * nz;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), splat = new Uint8Array(n * 4), lane = new Float32Array(n);
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) pos.set([xs[i], heightAt(xs[i], zs[j]), zs[j]], k * 3);
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const x = xs[i], z = zs[j];
    const l = Math.max(i - 1, 0), r = Math.min(i + 1, nx - 1), u = Math.max(j - 1, 0), d = Math.min(j + 1, nz - 1);
    const dx = (pos[(j * nx + l) * 3 + 1] - pos[(j * nx + r) * 3 + 1]) / (xs[r] - xs[l]);
    const dz = (pos[(u * nx + i) * 3 + 1] - pos[(d * nx + i) * 3 + 1]) / (zs[d] - zs[u]);
    const len = Math.hypot(dx, 1, dz);
    nor.set([dx / len, 1 / len, dz / len], k * 3);
    const rd = Math.abs(z - roadZ(x));
    const ridge = smoothstep(-330, -90, z);
    const patches = fbm(x * 0.013 + 20, z * 0.013, 3);
    const pebble = ridge * 0.78 + (1 - ridge) * smoothstep(0.05, 0.5, patches) * 0.42;
    const road = 1 - smoothstep(ROAD_HALF_WIDTH - 0.8, ROAD_HALF_WIDTH + 1.6, rd);
    const crack = smoothstep(0.18, 0.4, fbm(x * 0.03 + 60, z * 0.03 + 9, 2)) * ridge * smoothstep(0.35, 0.1, Math.hypot(dx, dz));
    splat.set([pebble * 255, road * 255, (1 - ridge) * 255, crack * 200], k * 4);
    lane[k] = z - roadZ(x);
  }
  const attrs: [string, BufferAttribute][] = [
    ['position', new BufferAttribute(pos, 3)], ['normal', new BufferAttribute(nor, 3)],
    ['splat', new BufferAttribute(splat, 4, true)], ['lane', new BufferAttribute(lane, 1)],
  ];
  const group = new Group();
  // Tiles share vertex buffers and differ only by index range, so culling costs no extra memory.
  const T = 48;
  for (let tj = 0; tj < nz - 1; tj += T) for (let ti = 0; ti < nx - 1; ti += T) {
    const ej = Math.min(tj + T, nz - 1), ei = Math.min(ti + T, nx - 1);
    const idx = new Uint32Array((ej - tj) * (ei - ti) * 6);
    let o = 0;
    for (let j = tj; j < ej; j++) for (let i = ti; i < ei; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.set([a, c, b, b, c, d], o); o += 6;
    }
    const g = new BufferGeometry();
    for (const [name, attr] of attrs) g.setAttribute(name, attr);
    g.setIndex(new BufferAttribute(idx, 1));
    computeBounds(g, pos, idx);
    const m = new Mesh(g, material);
    m.receiveShadow = true;
    const cz = (zs[tj] + zs[ej]) / 2, cx = (xs[ti] + xs[ei]) / 2;
    m.castShadow = Math.abs(cx) < 700 && cz > -1300 && cz < 80;
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  return group;
}

function computeBounds(g: BufferGeometry, pos: Float32Array, idx: Uint32Array) {
  g.computeBoundingSphere = () => {};
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of idx) for (let a = 0; a < 3; a++) { const p = pos[v * 3 + a]; if (p < lo[a]) lo[a] = p; if (p > hi[a]) hi[a] = p; }
  const c = lo.map((v, a) => (v + hi[a]) / 2);
  g.boundingSphere = new Sphere(new Vector3(c[0], c[1], c[2]), Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2]));
  g.boundingBox = new Box3(new Vector3(...(lo as [number, number, number])), new Vector3(...(hi as [number, number, number])));
}
