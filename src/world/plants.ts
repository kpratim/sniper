// Jungle plants, built from strips and tubes with painted leaves. Ported from the howler-monkey jungle of Mudfang (github.com/kpratim/Mudfang).
import { BufferGeometry, DataTexture, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardNodeMaterial, SRGBColorSpace, Vector3, type Material, type Texture } from 'three/webgpu';
import { clamp, lerp, rng, smoothstep, type Rng } from '../core/math.ts';
import { tsl } from '../core/tsl.ts';
import { atmos, staticVelocity } from '../lighting/atmosphere.ts';
import type { PackedTex } from '../core/assets.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
interface Rib { o: Vector3; side: Vector3; up: Vector3; w: number }
type Along = (t: number) => number;

/** Collects strips and tubes into one mesh. Vertex colour is shade, `aSway` how far the wind moves a point, in metres. */
export class Mesher {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; s: number[] = []; i: number[] = [];
  get count() { return this.p.length / 3; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = 1, sway = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.c.push(ao, ao, ao); this.s.push(sway); }

  /** A bendable strip. `at(t)` gives centre, direction across, normal and half width. `fold` creases it along the middle. */
  strip(segs: number, at: (t: number) => Rib, o: { ao?: Along; sway?: Along; fold?: number; normal?: (t: number, q: number, f: Rib) => Vector3 } = {}) {
    const { ao = () => 1, sway = () => 0, fold = 0, normal } = o, cols = fold ? 3 : 2, base = this.count;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, f = at(t);
      for (let c = 0; c < cols; c++) {
        const q = cols === 2 ? c * 2 - 1 : c - 1, drop = fold ? -Math.abs(q) * fold * f.w : 0, n = normal ? normal(t, q, f) : f.up;
        this.vert(f.o.x + f.side.x * q * f.w + f.up.x * drop, f.o.y + f.side.y * q * f.w + f.up.y * drop, f.o.z + f.side.z * q * f.w + f.up.z * drop, n.x, n.y, n.z, (q + 1) / 2, t, ao(t), sway(t));
      }
    }
    for (let k = 0; k < segs; k++) for (let c = 0; c < cols - 1; c++) { const a = base + k * cols + c; this.i.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
  }
  /** A tube along points, with its radius at t and at an angle. */
  tube(pts: Vector3[], segs: number, r: (t: number, a: number, k: number) => number, o: { uRep?: number; vScale?: number; ao?: Along; sway?: Along } = {}) {
    const { uRep = 2, vScale = 0.3, ao = () => 1, sway = () => 0 } = o, base = this.count, n = pts.length, T = V(0, 0, 0), X = V(0, 0, 0), Y = V(0, 0, 0); let len = 0;
    for (let k = 0; k < n; k++) {
      T.subVectors(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize(); X.set(1, 0, 0).addScaledVector(T, -T.x); if (X.lengthSq() < 0.01) X.set(0, 0, 1).addScaledVector(T, -T.z); X.normalize(); Y.crossVectors(T, X); if (k) len += pts[k].distanceTo(pts[k - 1]);
      for (let j = 0; j <= segs; j++) { const a = (j / segs) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), t = k / (n - 1), R = r(t, a, k), nx = X.x * c + Y.x * s, ny = X.y * c + Y.y * s, nz = X.z * c + Y.z * s; this.vert(pts[k].x + nx * R, pts[k].y + ny * R, pts[k].z + nz * R, nx, ny, nz, (j / segs) * uRep, len * vScale, ao(t), sway(t)); }
    }
    for (let k = 0; k < n - 1; k++) for (let j = 0; j < segs; j++) { const a = base + k * (segs + 1) + j; this.i.push(a, a + 1, a + segs + 1, a + 1, a + segs + 2, a + segs + 1); }
  }
  shift(x: number, y: number, z: number) { for (let i = 0; i < this.p.length; i += 3) { this.p[i] += x; this.p[i + 1] += y; this.p[i + 2] += z; } return this; }
  build() {
    const g = new BufferGeometry(), f = (a: number[], k: number) => new Float32BufferAttribute(a, k); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aSway', f(this.s, 1)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

export interface Plant { m: Matrix4; /** Tint. */ c: [number, number, number] }
/** Many copies in one draw. */
export function instanced(geo: BufferGeometry, mat: Material, list: Plant[], shadow = false) {
  const m = new InstancedMesh(geo, mat, list.length), col = new Float32Array(list.length * 3); list.forEach((o, i) => { m.setMatrixAt(i, o.m); col.set(o.c, i * 3); }); m.instanceColor = new InstancedBufferAttribute(col, 3);
  m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.computeBoundingSphere(); return m;
}

// ---- Shapes

/** Fronds arching out from one point: ferns, palms, broad leaves. */
export function fronds(n: number, r: Rng, o: { len: number; wid: number; up0: number; up1: number; segs: number; droop: number; fold?: number; sway?: number; tiers?: number }) {
  const g = new Mesher(), { len, wid, up0, up1, segs, droop, fold = 0.35, sway = 0.16, tiers = 1 } = o;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 * (tiers > 1 ? 2.4 : 1) + (r() - 0.5) * 0.5, L = len * lerp(0.75, 1.1, r()), W = wid * lerp(0.85, 1.1, r()), dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-Math.sin(a), 0, Math.cos(a)), pts = [V(0, 0, 0)], ups: Vector3[] = []; let e = lerp(up0, up1, r());
    for (let k = 1; k <= segs; k++) { e -= (droop * (0.5 + k / segs)) / segs; pts.push(pts[k - 1].clone().addScaledVector(dir, (Math.cos(e) * L) / segs).add(V(0, (Math.sin(e) * L) / segs, 0))); }
    for (let k = 0; k <= segs; k++) { const u = V(0, 0, 0).subVectors(pts[Math.min(segs, k + 1)], pts[Math.max(0, k - 1)]).normalize().cross(side); if (u.y < 0) u.negate(); ups.push(u.normalize()); }
    g.strip(segs, (t) => { const k = Math.round(t * segs); return { o: pts[k], side, up: ups[k], w: W / 2 }; }, { fold, ao: (t) => lerp(0.35, 1, Math.min(1, t * 1.6)), sway: (t) => t * t * sway, normal: (_t, q, f) => V(f.up.x * 0.6 + dir.x * 0.25 + side.x * q * 0.3, f.up.y * 0.6 + 0.6, f.up.z * 0.6 + dir.z * 0.25 + side.z * q * 0.3).normalize() });
  }
  return g;
}
/** Leaf cards scattered through a blob, with normals pointing out of it. */
export function crown(g: Mesher, r: Rng, o: { c: Vector3; rad: number; n: number; size: number; sway?: number; flat?: number; inner?: number; low?: number; /** Cards bend; far away they stay flat. */ bend?: boolean }) {
  const { c, rad, n, size, sway = 0.22, flat = 0.6, inner = 0.45, low = -0.55, bend = true } = o;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, cz = lerp(low, 1, r()), q = Math.sqrt(1 - cz * cz), k = lerp(inner, 1, Math.cbrt(r())), n0 = V(Math.cos(a) * q, cz, Math.sin(a) * q), p = V(c.x + n0.x * rad * k, c.y + n0.y * rad * flat * k, c.z + n0.z * rad * k);
    const up = V(n0.x * 0.9 + (r() - 0.5) * 0.7, n0.y * 0.5 + (r() - 0.35) * 0.6, n0.z * 0.9 + (r() - 0.5) * 0.7).normalize(), side = V(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5).cross(up).normalize(), face = V(0, 0, 0).crossVectors(up, side), S = size * lerp(0.75, 1.2, r()); p.addScaledVector(up, -S * 0.42);
    const ao = clamp(0.32 + (n0.y * 0.5 + 0.5) * 0.45 + (k - 0.5) * 0.55, 0.22, 1);
    g.strip(bend ? 2 : 1, (t) => ({ o: p.clone().addScaledVector(up, t * S).addScaledVector(face, -t * t * S * 0.18), side, up: face, w: S * 0.5 }), { ao: () => ao, sway: (t) => sway * (0.35 + t * 0.65), normal: () => V(n0.x, n0.y * 0.8 + 0.45, n0.z).normalize() });
  }
}
export interface TreeShape { trunk: BufferGeometry; crown: BufferGeometry }
/** Forest giant, 25 m high, with buttress roots. `lod`: 0 close, 1 middle, 2 far. */
export function giant(seed: number, lod: number): TreeShape {
  const r = rng(seed), T = new Mesher(), C = new Mesher(), H = 25, pts: Vector3[] = [], bx = (r() - 0.5) * 2.4, bz = (r() - 0.5) * 2.4, N = lod ? 5 : 13; for (let i = 0; i < N; i++) { const t = (i / (N - 1)) ** (lod ? 1 : 1.7); pts.push(V(bx * t * t, H * t - 0.8, bz * t * t)); }
  const fins = 5 + Math.floor(r() * 2), ph = r() * 6; T.tube(pts, lod ? 6 : 18, (_t, a, k) => { const y = pts[k].y + 0.8; return 0.42 * (1 - (y / H) * 0.5) + Math.exp(-y / 1.35) * (0.28 + 0.95 * (0.5 + 0.5 * Math.cos(a * fins + ph)) ** 5); }, { uRep: 3, vScale: 0.22, ao: (t) => lerp(0.55, 0.9, Math.min(1, t * 6)) });
  const top = pts[N - 1]; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + r(), d = i ? lerp(2.8, 5.2, r()) : 0, e = V(top.x + Math.cos(a) * d, top.y + lerp(-3.2, 1.6, r()), top.z + Math.sin(a) * d); if (!lod) { const s = pts[N - 1].clone().lerp(pts[N - 2], r() * 0.9); T.tube([s, s.clone().lerp(e, 0.5).add(V(0, 0.7, 0)), e], 6, (t) => lerp(0.2, 0.05, t)); } crown(C, r, { c: e, rad: lerp(2.4, 3.5, r()), n: lod === 2 ? 5 : lod ? 9 : 24, size: lod === 2 ? 4.9 : lod ? 3.6 : 2.3, bend: !lod }); }
  return { trunk: T.build(), crown: C.build() };
}
/** Tree of the lower storey, 12.5 m high. */
export function midTree(seed: number, lod: number): TreeShape {
  const r = rng(seed), T = new Mesher(), C = new Mesher(), H = 12.5, pts: Vector3[] = [], N = lod ? 4 : 9, bx = (r() - 0.5) * 3.2, bz = (r() - 0.5) * 3.2, wob = r() * 6; for (let i = 0; i < N; i++) { const t = i / (N - 1); pts.push(V(bx * t * t + Math.sin(t * 5 + wob) * 0.18 * t, H * t - 0.5, bz * t * t + Math.cos(t * 4 + wob) * 0.18 * t)); }
  T.tube(pts, lod ? 5 : 9, (t) => 0.17 * (1 - t * 0.6) + 0.12 * Math.exp(-t * 26), { uRep: 1, ao: (t) => lerp(0.6, 0.9, t) });
  for (let i = 0; i < 5; i++) { const k = pts[Math.min(N - 1, Math.round(lerp(0.55, 1, i / 4) * (N - 1)))], a = i * 2.4 + r(), d = i === 4 ? 0 : lerp(1, 2.4, r()), e = V(k.x + Math.cos(a) * d, k.y + 0.4 + r() * 0.8, k.z + Math.sin(a) * d); if (!lod && d) T.tube([k.clone(), k.clone().lerp(e, 0.55).add(V(0, 0.25, 0)), e], 5, (q) => lerp(0.075, 0.02, q), { uRep: 1 }); crown(C, r, { c: e, rad: lerp(1.3, 2, r()), n: lod === 2 ? 3 : lod ? 6 : 16, size: lod === 2 ? 3.3 : lod ? 2.4 : 1.5, bend: !lod, flat: 0.7, sway: 0.16 }); }
  return { trunk: T.build(), crown: C.build() };
}
/** Palm, 8.6 m high. */
export function palm(seed: number, lod: number): TreeShape {
  const r = rng(seed), T = new Mesher(), H = 8.6, N = lod ? 4 : 10, pts: Vector3[] = [], b = lerp(0.6, 1.8, r()), a = r() * 6.28; for (let i = 0; i < N; i++) { const t = i / (N - 1); pts.push(V(Math.cos(a) * b * t * t, H * t - 0.4, Math.sin(a) * b * t * t)); }
  T.tube(pts, lod ? 5 : 10, (t, _a, k) => 0.15 * (1 - t * 0.25) + 0.09 * Math.exp(-t * 14) + (lod ? 0 : (k % 2) * 0.012), { uRep: 1, vScale: 0.6 }); const top = pts[N - 1];
  return { trunk: T.build(), crown: fronds(lod ? 9 : 17, r, { len: 3.5, wid: 1.15, up0: -0.1, up1: 1.15, segs: lod ? 3 : 7, droop: 1.75, sway: 0.3, fold: 0.5, tiers: 2 }).shift(top.x, top.y, top.z).build() };
}
export function bush(seed: number, n: number, size: number, rad: number) { const g = new Mesher(); crown(g, rng(seed), { c: V(0, rad * 0.45, 0), rad, n, bend: n > 12, size, sway: 0.09, flat: 0.75, inner: 0.35 }); return g.build(); }
export function grass(seed: number) {
  const r = rng(seed), g = new Mesher(); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + r() * 0.4, side = V(Math.cos(a), 0, Math.sin(a)), out = V(-side.z, 0, side.x); g.strip(1, (t) => ({ o: V(out.x * t * 0.12, t * 0.62, out.z * t * 0.12), side, up: out, w: 0.36 }), { ao: (t) => lerp(0.45, 1.05, t), sway: (t) => t * 0.1, normal: () => V(out.x * 0.25, 1, out.z * 0.25).normalize() }); }
  return g.build();
}
/** Moss and creepers hanging down one metre. */
export function curtain(seed: number) { const g = new Mesher(), r = rng(seed); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + r(), side = V(Math.cos(a), 0, Math.sin(a)), n = V(-side.z, 0.3, side.x), x = (r() - 0.5) * 0.5, z = (r() - 0.5) * 0.5, L = lerp(0.7, 1, r()); g.strip(4, (t) => ({ o: V(x, -t * L, z), side, up: n, w: 0.12 }), { ao: (t) => lerp(0.6, 1, t), sway: (t) => t * t * 0.3, normal: () => V(0, 0.8, 0.6) }); } return g.build(); }

// ---- Leaves

type Pen = CanvasRenderingContext2D;
const canvas = (w: number, h: number): [HTMLCanvasElement, Pen] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!]; };
function leaf(g: Pen, x: number, y: number, len: number, wid: number, ang: number, col: string, dark: string, vein = true) {
  g.save(); g.translate(x, y); g.rotate(ang); const gr = g.createLinearGradient(0, -wid, 0, wid); gr.addColorStop(0, col); gr.addColorStop(0.49, col); gr.addColorStop(0.51, dark); gr.addColorStop(1, dark); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.25, -wid * 1.15, len * 0.7, -wid * 0.9, len, 0); g.bezierCurveTo(len * 0.7, wid * 0.9, len * 0.25, wid * 1.15, 0, 0); g.fill(); if (vein) { g.strokeStyle = 'rgba(210,225,150,.35)'; g.lineWidth = Math.max(0.8, wid * 0.07); g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0); g.stroke(); } g.restore();
}
const green = (r: Rng, lo = 0, hi = 1) => { const t = lerp(lo, hi, r()), y = r(); return `rgb(${Math.round(lerp(38, 108, t) + y * 14)},${Math.round(lerp(64, 142, t) + y * 8)},${Math.round(lerp(22, 44, t))})`; };
const shade = (c: string, k: number) => c.replace(/\d+/g, (m) => String(Math.round(+m * k)));

/** Fills the gaps with leaf colour, so that smaller copies get no dark rims, and keeps the leaves as dense in every copy as in the first. */
function finish(c: HTMLCanvasElement, g: Pen, base: number[]): Texture {
  const d = g.getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 250) { const a = d[i + 3] / 255; for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * a + base[k] * (1 - a); }
  interface Level { data: Uint8Array; width: number; height: number } const mips: Level[] = [{ data: new Uint8Array(d), width: c.width, height: c.height }];
  const cover = (l: Level, k: number) => { let n = 0; for (let i = 3; i < l.data.length; i += 4) if (l.data[i] * k > 110) n++; return n / (l.width * l.height); }, want = cover(mips[0], 1);
  for (let p = mips[0]; p.width > 1 || p.height > 1; p = mips[mips.length - 1]) {
    const w = Math.max(1, p.width >> 1), h = Math.max(1, p.height >> 1), o = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) { const x1 = Math.min(p.width - 1, x * 2), y1 = Math.min(p.height - 1, y * 2), x2 = Math.min(p.width - 1, x * 2 + 1), y2 = Math.min(p.height - 1, y * 2 + 1), at = (i: number, j: number) => p.data[(j * p.width + i) * 4 + k]; o[(y * w + x) * 4 + k] = (at(x1, y1) + at(x2, y1) + at(x1, y2) + at(x2, y2)) / 4; }
    mips.push({ data: o, width: w, height: h });
  }
  const sharp = mips.map((m, l) => { if (!l) return m; let lo = 1, hi = 5; for (let i = 0; i < 7; i++) { const k = (lo + hi) / 2; if (cover(m, k) < want) lo = k; else hi = k; } const data = new Uint8Array(m.data); for (let i = 3; i < data.length; i += 4) data[i] = Math.min(255, data[i] * hi); return { ...m, data }; });
  const t = new DataTexture(sharp[0].data, c.width, c.height); t.mipmaps = sharp as any; t.generateMipmaps = false; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.colorSpace = SRGBColorSpace; t.flipY = false; t.needsUpdate = true; return t;
}
/** A twig with many leaves; the stem is at row 0. */
export function sprigTexture(seed: number, o: { leaves: number; len: number; wid: number; lo: number; hi: number; twigs?: number }): Texture {
  const size = 256, [c, g] = canvas(size, size), r = rng(seed), { leaves, len, wid, lo, hi, twigs = 5 } = o;
  for (let t = 0; t < twigs; t++) {
    const a = Math.PI / 2 + ((t + 0.5) / twigs - 0.5) * 2.5, L = 150 + r() * 80, bend = (r() - 0.5) * 0.5, pt = (f: number): [number, number] => [size / 2 + Math.cos(a + bend * f) * L * f, 6 + Math.sin(a + bend * f) * L * f], n = Math.round(leaves / twigs);
    g.strokeStyle = '#4c3e26'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(...pt(0)); for (let f = 0.1; f <= 1; f += 0.1) g.lineTo(...pt(f)); g.stroke();
    for (let i = 0; i <= n; i++) { const f = i === n ? 1 : 0.22 + (i / n) * 0.78, [x, y] = pt(f), col = green(r, lo, hi); leaf(g, x, y, len * (0.7 + r() * 0.5), wid * (0.8 + r() * 0.4), a + bend * f + (i === n ? 0 : (i % 2 ? 1 : -1) * (0.5 + r() * 0.6)), col, shade(col, 0.72)); }
  }
  return finish(c, g, [62, 86, 32]);
}
/** One frond of a fern or a palm; its foot is at row 0. */
export function frondTexture(seed: number, isPalm: boolean): Texture {
  const w = 128, h = 512, [c, g] = canvas(w, h), r = rng(seed), n = isPalm ? 40 : 46; g.strokeStyle = isPalm ? '#77803c' : '#5c5a2a'; g.lineWidth = isPalm ? 5 : 3.4; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h * 0.985); g.stroke();
  for (let i = 0; i < n; i++) {
    const f = (i + 0.6) / n, y = h * (0.05 + f * 0.93), env = isPalm ? Math.sin(Math.min(1, f * 1.05 + 0.1) * Math.PI) ** 0.45 : (1 - f) ** 0.75 * smoothstep(-0.05, 0.16, f) * 1.1;
    for (const s of [-1, 1]) {
      const L = Math.max(4, w * 0.5 * (env || 0)), a = s > 0 ? lerp(0.5, 0.95, f) : Math.PI - lerp(0.5, 0.95, f), col = green(r, isPalm ? 0.2 : 0.35, isPalm ? 0.8 : 1); if (isPalm) { leaf(g, w / 2, y, L * 1.12, 5.4, a, col, shade(col, 0.72), false); continue; }
      for (let j = 0; j < 7; j++) { const q = (j + 0.5) / 7, x = w / 2 + Math.cos(a) * L * q, v = y + Math.sin(a) * L * q; for (const k of [0.8, -0.8]) leaf(g, x, v, 9 * (1 - q * 0.6), 3.3, a + k, col, shade(col, 0.8), false); } leaf(g, w / 2, y, L * 1.02, 3.2, a, col, shade(col, 0.75), false);
    }
  }
  return finish(c, g, [66, 92, 34]);
}
export function grassTexture(seed: number): Texture {
  const [c, g] = canvas(256, 256), r = rng(seed); for (let i = 0; i < 74; i++) { const x = 40 + r() * 176, h = 90 + r() * 150, b = (x - 128) * 0.45 + (r() - 0.5) * 70, w = 3 + r() * 4; g.fillStyle = r() < 0.15 ? '#8f8448' : green(r, 0.25, 1); g.beginPath(); g.moveTo(x - w, 0); g.quadraticCurveTo(x + b * 0.2, h * 0.6, x + b, h); g.quadraticCurveTo(x + b * 0.25 + w, h * 0.55, x + w, 0); g.fill(); }
  return finish(c, g, [72, 94, 36]);
}
/** Big waxy leaf with side veins and tears. */
export function broadleafTexture(seed: number): Texture {
  const [c, g] = canvas(128, 512), r = rng(seed);
  for (let y = 0; y < 512; y++) { const f = clamp(y / 511, 0.004, 0.996), w = 60 * Math.sin(f ** 0.75 * Math.PI) ** 0.55, k = 0.9 + 0.12 * Math.sin(y * 0.55) + (r() - 0.5) * 0.05; for (const s of [-1, 1]) { const b = k * (s > 0 ? 1 : 0.8), gr = g.createLinearGradient(64, 0, 64 + s * 62, 0); gr.addColorStop(0, `rgb(${120 * b},${152 * b},${58 * b})`); gr.addColorStop(0.12, `rgb(${62 * b},${106 * b},${34 * b})`); gr.addColorStop(1, `rgb(${44 * b},${84 * b},${28 * b})`); g.fillStyle = gr; g.fillRect(s > 0 ? 64 : 64 - w, y, w, 1.2); } }
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 11; i++) { const y = 70 + r() * 380, s = r() < 0.5 ? -1 : 1; g.beginPath(); g.moveTo(64 + s * (14 + r() * 26), y); g.lineTo(64 + s * 66, y + 26 + r() * 14); g.lineTo(64 + s * 66, y + 32 + r() * 22); g.fill(); }
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#a9b468'; g.fillRect(62, 0, 4, 500); return finish(c, g, [58, 96, 34]);
}
/** Hanging moss; row 0 is the top. */
export function mossTexture(seed: number): Texture {
  const [c, g] = canvas(128, 512), r = rng(seed); for (let i = 0; i < 26; i++) { const x = 10 + r() * 108, L = 90 + (0.35 + 0.65 * r()) * 400 * (1 - Math.abs(x - 64) / 90); g.strokeStyle = r() < 0.5 ? '#6f7a48' : '#55633a'; g.lineWidth = 2 + r() * 2.5; g.beginPath(); g.moveTo(x, 0); let px = x; for (let y = 0; y < L; y += 14) { px += (r() - 0.5) * 6; g.lineTo(px, y); if (r() < 0.6) { const col = green(r, 0.2, 0.75); leaf(g, px, y, 13, 4, r() * Math.PI, col, shade(col, 0.8), false); } } g.stroke(); }
  return finish(c, g, [88, 100, 56]);
}

// ---- Materials

const { texture, uv, positionLocal, normalLocal, transformNormalToView, attribute, vec2, vec3, float, sin, cos, normalize, max, pow, dot, positionWorld, cameraPosition, mrt, mix } = tsl;
export function foliage(map: Texture, o: { rough?: number; through?: number } = {}) {
  const { rough = 0.62, through = 0.5 } = o, m = new MeshStandardNodeMaterial({ side: DoubleSide, metalness: 0, vertexColors: true }), t = texture(map, uv()), p = positionLocal, s = attribute('aSway', 'float'), time = atmos.uTime, ph = p.x.mul(0.35).add(p.z.mul(0.27));
  m.colorNode = t.rgb; m.opacityNode = t.a; m.alphaTest = 0.42; m.roughnessNode = float(rough);
  m.positionNode = p.add(vec3(sin(time.mul(1.9).add(ph)).add(sin(time.mul(4.3).add(ph.mul(2.7))).mul(0.35)), sin(time.mul(2.6).add(ph.mul(1.7))).mul(0.3), cos(time.mul(1.6).add(ph.mul(1.3)))).mul(s).mul(sin(time.mul(0.7).add(ph.mul(0.2))).mul(0.25).add(0.4)));
  m.normalNode = transformNormalToView(normalize(normalLocal)).toVarying();
  const back = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), atmos.uSunDir), 0), 3).mul(0.8).add(0.12); m.emissiveNode = t.rgb.mul(t.rgb.add(0.25)).mul(vec3(0.85, 1.15, 0.6)).mul(atmos.uSunColor).mul(back).mul(through).mul(atmos.uDay).mul(attribute('color', 'vec3').x);
  (m as any).mrtNode = mrt({ velocity: staticVelocity }); return m;
}
/** Bark made from the scan of old planks, stretched along the trunk, with moss on the shaded side. */
export function bark(planks: PackedTex, noise: Texture, tint: [number, number, number]) {
  const m = new MeshStandardNodeMaterial({ vertexColors: true }), at = uv().yx.mul(vec2(1.6, 1.1)), c = texture(planks.c, at).rgb.div(vec3(...planks.mean)), n = texture(planks.n, at), g = texture(noise, uv().mul(vec2(1, 1.7))), moss = texture(noise, positionWorld.xy.mul(0.13).add(positionWorld.z.mul(0.09)));
  m.colorNode = mix(vec3(...tint).mul(c).mul(g.x.mul(0.8).add(0.55)), vec3(0.05, 0.075, 0.028).mul(g.y.add(0.5)), tsl.smoothstep(0.5, 0.72, moss.x.mul(0.7).add(g.z.mul(0.3)))); m.roughnessNode = float(0.92); m.aoNode = n.w;
  (m as any).mrtNode = mrt({ velocity: staticVelocity }); return m;
}
