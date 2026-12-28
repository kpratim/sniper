// Figure modelling: distance fields, surface extraction, skin weights and an offline cloth simulation.
import { writeSync } from 'node:fs';
import { Geo, clamp, lerp, sstep, noise3 } from './geo.mjs';
import { BONES, BONE } from '../../src/models/skeleton.ts';

export const at = (n) => BONES[BONE[n]].at;
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const ends = { hips: [0, 1.08, 0], spine: at('chest'), chest: at('neck'), neck: at('head'), head: [0, 1.8, 0.02], handL: [0.635, 0.865, -0.01], handR: [-0.635, 0.865, -0.01], footL: [0.12, 0.03, 0.16], footR: [-0.12, 0.03, 0.16] };
const SEG = BONES.map((b, i) => { const kid = BONES.findIndex((k) => k.parent === i); return [b.at, ends[b.name] ?? BONES[kid].at]; });
const GROUP = {
  torso: ['hips', 'spine', 'chest', 'neck'], head: ['neck', 'head'], skirt: ['hips', 'thighL', 'thighR'],
  shirt: ['hips', 'spine', 'chest', 'neck', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR'], pants: ['hips', 'spine', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'],
  scarf: ['chest', 'neck', 'head'], legL: ['hips', 'thighL', 'shinL', 'footL'], legR: ['hips', 'thighR', 'shinR', 'footR'], shoulders: ['chest', 'neck', 'upperArmL', 'upperArmR'],
  bootL: ['shinL', 'footL'], bootR: ['shinR', 'footR'], wristL: ['foreArmL', 'handL'], wristR: ['foreArmR', 'handR'],
};
for (const k of Object.keys(GROUP)) GROUP[k] = GROUP[k].map((n) => BONE[n]);

export const segDist = (p, a, b) => {
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], wx = p[0] - a[0], wy = p[1] - a[1], wz = p[2] - a[2];
  const t = clamp((wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez || 1));
  return [Math.hypot(wx - ex * t, wy - ey * t, wz - ez * t), t];
};
/** Soft bone weights: only bones of the part's own group may pull on it. */
export function weights(p, group) {
  if (Array.isArray(group)) return group; // already worked out by the caller
  const ids = GROUP[group] ?? [BONE[group]];
  if (ids.length === 1) return [[ids[0], 0, 0, 0], [1, 0, 0, 0]];
  const w = ids.map((i) => { const d = segDist(p, ...SEG[i])[0]; return [i, Math.exp(-((d / 0.047) ** 2) * 0.5) + 1e-9 / (d * d + 1e-4)]; }).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = w.reduce((q, v) => q + v[1], 0); while (w.length < 4) w.push([0, 0]);
  return [w.map((v) => v[0]), w.map((v) => v[1] / s)];
}

/** Geometry for bodies. The last misc channel holds the surface kind: 0 woven, .25 webbing, .5 leather and rubber, .75 skin, 1 eye. */
export class Body extends Geo {
  constructor() { super(); this.J = []; this.W = []; this.parts = []; }
  v(p, n, _w, mat = this.mat) { return super.v(p, n, mat.kind ?? 0.5, mat); }
  /** Runs fn, binds everything it adds to a bone or group, and records it as a part with its own triangle budgets. */
  part(group, lods, fn) {
    const n0 = this.count, i0 = this.I.length, t0 = performance.now(); fn(this);
    if (process.env.TIMES) writeSync(1, `${typeof group === 'function' ? 'soft' : group}: ${this.count - n0} vertices, ${Math.round(performance.now() - t0)} ms` + '\n');
    for (let i = n0; i < this.count; i++) { const [J, W] = weights(this.P.slice(i * 3, i * 3 + 3), typeof group === 'function' ? group(this.P.slice(i * 3, i * 3 + 3)) : group); this.J.push(...J); this.W.push(...W); }
    this.parts.push({ from: i0, to: this.I.length, lods }); return this;
  }
}

// ---- Distance fields. A field is a list of shapes joined by a smooth union (or carved when `cut` is set).
export const cap = (a, b, ra, rb = ra, o = {}) => ({ k: 0.02, ...o, lo: [0, 1, 2].map((i) => Math.min(a[i], b[i]) - Math.max(ra, rb)), hi: [0, 1, 2].map((i) => Math.max(a[i], b[i]) + Math.max(ra, rb)), f(p) {
  const s = o.sq ?? 1, [d, t] = segDist([p[0], p[1], p[2] / s], [a[0], a[1], a[2] / s], [b[0], b[1], b[2] / s]);
  return (d - lerp(ra, rb, o.ease ? sstep(0, 1, t) : t)) * Math.min(1, s);
} });
export const ell = (c, r, o = {}) => { // o.rot: turn about z then x, for tilted shapes
  const [cz, sz, cx, sx] = o.rot ? [Math.cos(o.rot[0]), Math.sin(o.rot[0]), Math.cos(o.rot[1]), Math.sin(o.rot[1])] : [1, 0, 1, 0], R = Math.max(...r);
  return { k: 0.02, ...o, lo: c.map((v, i) => v - (o.rot ? R : r[i])), hi: c.map((v, i) => v + (o.rot ? R : r[i])), f(p) {
    let x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2];
    if (o.rot) { [x, y] = [x * cz + y * sz, y * cz - x * sz]; [y, z] = [y * cx + z * sx, z * cx - y * sx]; }
    const a = Math.hypot(x / r[0], y / r[1], z / r[2]), b = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
    return b < 1e-6 ? -Math.min(...r) : (a * (a - 1)) / b;
  } };
};
export const rbox = (c, h, r, o = {}) => ({ k: 0.006, ...o, lo: c.map((v, i) => v - h[i]), hi: c.map((v, i) => v + h[i]), f(p) { const x = Math.abs(p[0] - c[0]) - h[0] + r, y = Math.abs(p[1] - c[1]) - h[1] + r, z = Math.abs(p[2] - c[2]) - h[2] + r; return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r; } });
export const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (a - b)) / k); return lerp(a, b, h) - k * h * (1 - h); };

/** Joins shapes. Returns p => distance, with `.pick(p)` naming the shape that owns the surface there. */
export function union(shapes) {
  const add_ = shapes.filter((q) => !q.cut && !q.late), late = shapes.filter((q) => q.late), cut = shapes.filter((q) => q.cut), M = 0.07;
  const near = (q, p) => !q.lo || (p[0] > q.lo[0] - M && p[0] < q.hi[0] + M && p[1] > q.lo[1] - M && p[1] < q.hi[1] + M && p[2] > q.lo[2] - M && p[2] < q.hi[2] + M);
  const f = (p) => {
    let d = 0.2;
    for (const q of add_) if (near(q, p)) d = smin(d, q.f(p), q.k);
    for (const q of cut) if (near(q, p)) d = -smin(-d, q.f(p), q.k);
    for (const q of late) if (near(q, p)) d = smin(d, q.f(p), q.k);
    return d;
  };
  f.pick = (p) => { let b = 1e9, r = add_[0]; for (const q of [...add_, ...late]) { const v = q.f(p); if (v < b) { b = v; r = q; } } return r; };
  return f;
}

/** Naive surface nets with a coarse pass that skips empty space. Appends to g; `mat(p, n)` colours each vertex. */
export function surface(g, field, step, lo, hi, mat) {
  const B = 4, n = lo.map((v, i) => Math.ceil((hi[i] - v) / step / B) * B + 1), N = n[0] * n[1] * n[2], S = new Float32Array(N).fill(1), idx = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const pos = (i, j, k) => [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step], reach = step * B * 1.9;
  for (let k = 0; k < n[2]; k += B) for (let j = 0; j < n[1]; j += B) for (let i = 0; i < n[0]; i += B) {
    const c = field(pos(i + B / 2, j + B / 2, k + B / 2)), far = Math.abs(c) > reach;
    for (let z = k; z < Math.min(k + B, n[2]); z++) for (let y = j; y < Math.min(j + B, n[1]); y++) for (let x = i; x < Math.min(i + B, n[0]); x++) S[idx(x, y, z)] = far ? c : field(pos(x, y, z));
  }
  const cell = new Int32Array(N).fill(-1), C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Float32Array(8);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let neg = 0; for (let c = 0; c < 8; c++) { v[c] = S[idx(i + C[c][0], j + C[c][1], k + C[c][2])]; if (v[c] < 0) neg++; } if (neg === 0 || neg === 8) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); x += lerp(C[a][0], C[b][0], t); y += lerp(C[a][1], C[b][1], t); z += lerp(C[a][2], C[b][2], t); m++; }
    const p = [lo[0] + (i + x / m) * step, lo[1] + (j + y / m) * step, lo[2] + (k + z / m) * step], nr = grad(field, p, step * 0.4);
    cell[idx(i, j, k)] = g.v(p, nr, 0, mat(p, nr));
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = S[idx(i, j, k)] < 0;
    const face = (o, a, b) => { if (s === S[idx(i + o[0], j + o[1], k + o[2])] < 0) return; const q = [cell[idx(i, j, k)], cell[idx(i - a[0], j - a[1], k - a[2])], cell[idx(i - a[0] - b[0], j - a[1] - b[1], k - a[2] - b[2])], cell[idx(i - b[0], j - b[1], k - b[2])]]; if (q.some((w) => w < 0)) return; if (s) g.quad(...q); else g.quad(q[3], q[2], q[1], q[0]); };
    face([1, 0, 0], [0, 1, 0], [0, 0, 1]); face([0, 1, 0], [0, 0, 1], [1, 0, 0]); face([0, 0, 1], [1, 0, 0], [0, 1, 0]);
  }
  return g;
}
export function grad(f, p, e = 0.002) {
  const r = [0, 1, 2].map((a) => { const q = [...p], w = [...p]; q[a] += e; w[a] -= e; return f(q) - f(w); }), l = Math.hypot(...r) || 1;
  return r.map((q) => q / l);
}

/** Samples a field onto a grid for fast lookups; returns (x, y, z, out) => distance and writes the gradient into out. */
function sampled(f, lo, hi, step) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / step) + 2), S = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0, o = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++, o++) S[o] = f([lo[0] + i * step, lo[1] + j * step, lo[2] + k * step]);
  const nx = n[0], nxy = n[0] * n[1];
  return (x, y, z, g) => {
    const X = clamp((x - lo[0]) / step, 0, n[0] - 1.001), Y = clamp((y - lo[1]) / step, 0, n[1] - 1.001), Z = clamp((z - lo[2]) / step, 0, n[2] - 1.001), i = X | 0, j = Y | 0, k = Z | 0, u = X - i, v = Y - j, w = Z - k, o = i + j * nx + k * nxy;
    const a = S[o], b = S[o + 1], c = S[o + nx], d = S[o + nx + 1], e = S[o + nxy], h = S[o + nxy + 1], q = S[o + nxy + nx], r = S[o + nxy + nx + 1];
    const y0 = lerp(lerp(a, b, u), lerp(c, d, u), v), y1 = lerp(lerp(e, h, u), lerp(q, r, u), v);
    g[0] = lerp(lerp(b - a, d - c, v), lerp(h - e, r - q, v), w); g[1] = lerp(lerp(c - a, d - b, u), lerp(q - e, r - h, u), w); g[2] = y1 - y0;
    const l = Math.hypot(g[0], g[1], g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l;
    return lerp(y0, y1, w);
  };
}

/**
 * Drapes a garment. Its cloth is cut larger than the body (`slack` gives the extra length per direction), so gravity and
 * the body underneath turn the surplus into real folds. Position-based dynamics; deterministic.
 */
export function drape({ field, body, step, lo, hi, mat, slack, pin, gap = 0.004, outer = null, frames = 130, iters = 18, bend = 0.05, hems = [], crease = null, press = null }) {
  const m = surface(new Geo(), field, step, lo, hi, (p) => mat(p));
  // Open the garment where a hem plane cuts it.
  if (hems.length) m.I = m.I.filter((_, i, A) => { const t = i - (i % 3); return !hems.some((h) => [0, 1, 2].every((k) => { const v = A[t + k] * 3; return h.d([m.P[v], m.P[v + 1], m.P[v + 2]]) > -step * 0.75; })); });
  // Starting creases tell the surplus cloth where to buckle.
  const n = m.count, x = new Float32Array(m.P), o = new Float32Array(m.P), q = new Float32Array(m.P), hold = new Float32Array(n), lim = outer ? new Float32Array(n) : null;
  for (let i = 0; i < n; i++) { const p = [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]]; hold[i] = pin(p); if (lim) lim[i] = outer(p); const e = crease ? crease(p) : 0; for (let c = 0; c < 3; c++) { x[i * 3 + c] += m.N[i * 3 + c] * e * (1 - hold[i]); q[i * 3 + c] = x[i * 3 + c]; } }
  const A = [], Bv = [], L = [], K = [], seen = new Map();
  const link = (a, b, k) => { const da = [0, 1, 2].map((c) => o[b * 3 + c] - o[a * 3 + c]), l = Math.hypot(...da); if (l < 1e-6) return; const mid = [0, 1, 2].map((c) => (o[b * 3 + c] + o[a * 3 + c]) / 2), s = slack(mid, da.map((v) => v / l)); A.push(a); Bv.push(b); L.push(l * s); K.push(k); };
  for (let t = 0; t < m.I.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = m.I[t + e], b = m.I[t + ((e + 1) % 3)], c = m.I[t + ((e + 2) % 3)], key = Math.min(a, b) * n + Math.max(a, b), was = seen.get(key);
    if (was === undefined) { seen.set(key, c); link(a, b, 1); } else link(was, c, bend);
  }
  // Shuffling removes the sweep direction from the solver.
  const order = Uint32Array.from(A.keys()); let r = 7; for (let i = order.length - 1; i > 0; i--) { r = (r * 16807) % 2147483647; const j = r % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const ia = Int32Array.from(order, (i) => A[i] * 3), ib = Int32Array.from(order, (i) => Bv[i] * 3), il = Float32Array.from(order, (i) => L[i]), ik = Float32Array.from(order, (i) => K[i]);
  const dist = sampled(body, lo.map((v) => v - 0.05), hi.map((v) => v + 0.05), 0.009), G = [0, 0, 0], g = -9.8 * (1 / 60) ** 2;
  for (let f = 0; f < frames; f++) {
    const damp = f < frames * 0.75 ? 0.94 : 0.8, lim_ = step * 0.45; // no point may cross a limb in one step
    for (let i = 0; i < n; i++) { const h = hold[i]; for (let c = 0; c < 3; c++) { const j = i * 3 + c, v = clamp((x[j] - q[j]) * damp + (c === 1 ? g * 0.03 : 0), -lim_, lim_); q[j] = x[j]; x[j] += v; if (h > 0) x[j] = lerp(x[j], o[j], h); } }
    for (let s = 0; s < iters; s++) for (let c = 0; c < ia.length; c++) {
      const a = ia[c], b = ib[c], dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, wa = 1 - hold[a / 3], wb = 1 - hold[b / 3], w = wa + wb; if (w < 1e-3) continue;
      const e = ((l - il[c]) / l / w) * ik[c] * (l < il[c] ? 0.75 : 1); x[a] += dx * e * wa; x[a + 1] += dy * e * wa; x[a + 2] += dz * e * wa; x[b] -= dx * e * wb; x[b + 1] -= dy * e * wb; x[b + 2] -= dz * e * wb;
    }
    for (let i = 0; i < n; i++) { const j = i * 3, d = dist(x[j], x[j + 1], x[j + 2], G), t = d < gap ? gap - d : lim && d > lim[i] ? lim[i] - d : 0; if (t) { for (let c = 0; c < 3; c++) { x[j + c] += G[c] * t; q[j + c] = lerp(q[j + c], x[j + c], 0.35); } } }
  }
  // One light smoothing pass, then normals from the settled surface.
  const s = new Float32Array(n * 3), w = new Float32Array(n), N = new Float32Array(n * 3);
  for (let c = 0; c < ia.length; c++) if (ik[c] === 1) { for (let k = 0; k < 3; k++) { s[ia[c] + k] += x[ib[c] + k]; s[ib[c] + k] += x[ia[c] + k]; } w[ia[c] / 3]++; w[ib[c] / 3]++; }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) m.P[i * 3 + k] = w[i] ? lerp(x[i * 3 + k], s[i * 3 + k] / w[i], 0.25) : x[i * 3 + k];
  const P = m.P, normals = () => {
  N.fill(0);
  for (let t = 0; t < m.I.length; t += 3) { const [a, b, c] = [m.I[t] * 3, m.I[t + 1] * 3, m.I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; } }
  for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) m.N[i * 3 + k] = N[i * 3 + k] / l; }
  };
  normals();
  // Folds too shallow for the solver to keep are pressed in afterwards.
  if (press) { for (let i = 0; i < n; i++) { const e = press(Array.from(o.subarray(i * 3, i * 3 + 3))) * (1 - hold[i]); for (let k = 0; k < 3; k++) P[i * 3 + k] += m.N[i * 3 + k] * e; } normals(); }
  // Turn every open edge back inside, like a sewn hem.
  const edge = new Map(); for (let t = 0; t < m.I.length; t += 3) for (let e = 0; e < 3; e++) { const a = m.I[t + e], b = m.I[t + ((e + 1) % 3)]; if (edge.has(`${b}_${a}`)) edge.delete(`${b}_${a}`); else edge.set(`${a}_${b}`, [a, b]); }
  const rim = new Map(), ring = (v) => { let h = rim.get(v); if (h) return h; const p = m.P.slice(v * 3, v * 3 + 3), nr = m.N.slice(v * 3, v * 3 + 3), hem = hems.reduce((b, e) => (Math.abs(e.d(o.slice(v * 3, v * 3 + 3))) < Math.abs(b.d(o.slice(v * 3, v * 3 + 3))) ? e : b)), mt = mat(p), up = hem.back; h = [m.v(p, up.map((c, i) => -c * 0.8 + nr[i] * 0.3), 0, mt), m.v(add(p, nr, -0.007), up.map((c) => -c), 0, mt), m.v(add(add(p, nr, -0.011), up, hem.deep ?? 0.05), nr.map((c) => -c), 0, mt)]; rim.set(v, h); return h; };
  for (const [a, b] of hems.length ? edge.values() : []) { const p = ring(a), r2 = ring(b); m.quad(b, a, p[1], r2[1]); m.quad(r2[1], p[1], p[2], r2[2]); }
  return m;
}
/** Copies a loose Geo into a body. */
export const put = (g, m) => { const b = g.count; for (let i = 0; i < m.count; i++) { g.P.push(...m.P.slice(i * 3, i * 3 + 3)); g.N.push(...m.N.slice(i * 3, i * 3 + 3)); } for (const k of ['C', 'M']) for (const v of m[k]) g[k].push(v); for (const i of m.I) g.I.push(i + b); };

/** Flat strap laid along points that already sit on a surface, with a normal at each. */
export function strap(g, pts, nor, width, thick = 0.004) {
  const N = pts.length, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], un = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const rows = pts.map((p, i) => { const t = un(sub(pts[Math.min(i + 1, N - 1)], pts[Math.max(i - 1, 0)])), n = un(nor[i]), s = un(cr(n, t)), w = typeof width === 'function' ? width(i / (N - 1)) : width; const e = (a, b) => add(add(p, s, a * w * 0.5), n, b); return { s, n, a: e(-1, -0.002), b: e(-0.94, thick), c: e(0.94, thick), d: e(1, -0.002) }; });
  const V = rows.map((r) => [g.v(r.a, r.s.map((v) => -v)), g.v(r.b, un(add(r.n, r.s, -0.6))), g.v(r.c, un(add(r.n, r.s, 0.6))), g.v(r.d, r.s)]);
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < 3; k++) g.quad(V[i][k], V[i + 1][k], V[i + 1][k + 1], V[i][k + 1]);
}
