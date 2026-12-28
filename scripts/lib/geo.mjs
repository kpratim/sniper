// Small modelling kit used by the offline model bakes. All units are metres.
// Vertex channels: C = base colour rgb + paint mask, M = roughness, metalness, occlusion, edge wear.
import { Matrix4, Vector3, Quaternion } from 'three';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const curve = (pts) => (v) => { // smooth interpolation through [x, y] pairs
  if (v <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return lerp(p, q, sstep(a, b, v)); }
  return pts[pts.length - 1][1];
};
const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z);
  let r = 0;
  for (let k = 0; k < 8; k++) { const i = k & 1, j = (k >> 1) & 1, l = k >> 2; r += hash(X + i, Y + j, Z + l) * (i ? u : 1 - u) * (j ? v : 1 - v) * (l ? w : 1 - w); }
  return r * 2 - 1;
}

// 2D signed distance shapes (negative inside)
export const sd = {
  poly: (pts) => (x, y) => {
    let d = Infinity, s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[j];
      const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
      d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
      const c1 = y >= ay, c2 = y < by, c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * d;
  },
  box: (cx, cy, hw, hh, r = 0) => (x, y) => { const dx = Math.abs(x - cx) - hw + r, dy = Math.abs(y - cy) - hh + r; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; },
  circle: (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r,
  sub: (a, ...b) => (x, y) => Math.max(a(x, y), ...b.map((f) => -f(x, y))),
  union: (...b) => (x, y) => Math.min(...b.map((f) => f(x, y))),
  round: (a, r) => (x, y) => a(x, y) - r,
};

export const MAT = {
  paint: (c, rough = 0.5) => ({ c: [...c, 1], rough, metal: 0 }),
  steel: { c: [0.2, 0.17, 0.15, 0.35], rough: 0.62, metal: 0.55 },
  dark: { c: [0.035, 0.033, 0.03, 0], rough: 0.85, metal: 0.1 },
  chrome: { c: [0.62, 0.58, 0.52, 0.12], rough: 0.32, metal: 0.95 },
  rubber: { c: [0.05, 0.046, 0.042, 0], rough: 0.92, metal: 0 },
  trim: { c: [0.05, 0.045, 0.04, 0], rough: 0.7, metal: 0 },
  leather: { c: [0.13, 0.085, 0.055, 0], rough: 0.8, metal: 0 },
  canvas: { c: [0.24, 0.2, 0.115, 0], rough: 0.95, metal: 0 },
  rope: { c: [0.46, 0.34, 0.17, 0], rough: 0.95, metal: 0 },
  wood: { c: [0.3, 0.19, 0.1, 0], rough: 0.85, metal: 0 },
};

export class Geo {
  constructor() { this.P = []; this.N = []; this.C = []; this.M = []; this.I = []; this.mat = MAT.steel; this.stack = [new Matrix4()]; }
  get count() { return this.P.length / 3; }
  use(m) { this.mat = m; return this; }
  at(x, y, z, rx = 0, ry = 0, rz = 0, fn) {
    const m = new Matrix4().makeRotationFromEuler({ isEuler: true, _x: rx, _y: ry, _z: rz, x: rx, y: ry, z: rz, order: 'XYZ' }).setPosition(x, y, z);
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m)); fn(this); this.stack.pop(); return this;
  }
  mirrorZ(fn) { for (const s of [1, -1]) { this.stack.push(this.stack[this.stack.length - 1].clone().multiply(new Matrix4().makeScale(1, 1, s))); fn(s); this.stack.pop(); } return this; }
  v(p, n, wear = 0, mat = this.mat) {
    const m = this.stack[this.stack.length - 1];
    const a = new Vector3(...p).applyMatrix4(m), b = new Vector3(...n).transformDirection(m);
    this.P.push(a.x, a.y, a.z); this.N.push(b.x, b.y, b.z); this.C.push(...mat.c); this.M.push(mat.rough, mat.metal, 1, wear);
    return this.count - 1;
  }
  tri(a, b, c) { if (this.stack[this.stack.length - 1].determinant() < 0) this.I.push(a, c, b); else this.I.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  /** Sheet-metal panel: polygonises a 2D shape, bends it onto map(u,v) and gives it thickness and soft edges. */
  panel({ shape, bounds, step = 0.03, map, thick = 0.012, bevel = 0.005, flip = false, inner = null, dent = 0, solid = true }) {
    const [u0, v0, u1, v1] = bounds, nu = Math.ceil((u1 - u0) / step), nv = Math.ceil((v1 - v0) / step);
    const id = new Map(), uv = [], S = [];
    const grid = [], val = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      let u = u0 + (i / nu) * (u1 - u0), v = v0 + (j / nv) * (v1 - v0), s = shape(u, v);
      if (Math.abs(s) < step * 0.4) { // snap to the outline to avoid slivers
        const e = 1e-4, gx = (shape(u + e, v) - shape(u - e, v)) / (2 * e), gy = (shape(u, v + e) - shape(u, v - e)) / (2 * e), l = gx * gx + gy * gy || 1;
        u -= (s * gx) / l; v -= (s * gy) / l; s = 0;
      }
      grid.push([u, v]); val.push(s);
    }
    const vid = (key, u, v, s) => { let k = id.get(key); if (k === undefined) { k = uv.length; id.set(key, k); uv.push([u, v]); S.push(s); } return k; };
    const polys = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const c = [j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i];
      const poly = [];
      for (let k = 0; k < 4; k++) {
        const a = c[k], b = c[(k + 1) % 4], sa = val[a], sb = val[b];
        if (sa <= 0) poly.push(vid(a, ...grid[a], sa));
        if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) { const t = sa / (sa - sb), key = `${Math.min(a, b)}_${Math.max(a, b)}`; poly.push(vid(key, lerp(grid[a][0], grid[b][0], t), lerp(grid[a][1], grid[b][1], t), 0)); }
      }
      if (poly.length >= 3 && !poly.every((p) => S[p] === 0 && shape(...uv[p].map((q, w) => (uv[poly[0]][w] + uv[poly[1]][w] + uv[poly[2]][w]) / 3)) > 1e-4)) polys.push(poly);
    }
    const sgn = flip ? -1 : 1, e = 0.004;
    const nrm = (u, v) => {
      const a = map(u + e, v), b = map(u - e, v), c = map(u, v + e), d = map(u, v - e);
      const n = new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).cross(new Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2])).normalize().multiplyScalar(sgn);
      return n;
    };
    const top = [], bot = [], im = inner ?? this.mat;
    const edgeN = uv.map(([u, v], k) => {
      if (S[k] < -1e-5) return null;
      const h = 1e-3, gx = shape(u + h, v) - shape(u - h, v), gy = shape(u, v + h) - shape(u, v - h);
      const a = map(u, v), b = map(u + gx * 2, v + gy * 2); return new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    });
    uv.forEach(([u, v], k) => {
      const p = map(u, v), n = nrm(u, v), edge = S[k] >= -1e-5;
      if (dent) { const q = noise3(p[0] * 3.1 + 7, p[1] * 3.1, p[2] * 3.1) * dent; p[0] += n.x * q; p[1] += n.y * q; p[2] += n.z * q; }
      const wear = clamp(1 + S[k] / 0.045), on = edge && edgeN[k] ? n.clone().addScaledVector(edgeN[k], 0.75).normalize() : n;
      const o = edge ? bevel : 0;
      top.push(this.v([p[0] - n.x * o, p[1] - n.y * o, p[2] - n.z * o], [on.x, on.y, on.z], wear));
      if (solid) bot.push(this.v([p[0] - n.x * thick, p[1] - n.y * thick, p[2] - n.z * thick], [-n.x, -n.y, -n.z], wear * 0.6, im));
    });
    const edges = new Map();
    const emit = (arr, rev) => { for (const p of polys) for (let k = 1; k < p.length - 1; k++) { const t = [arr[p[0]], arr[p[k]], arr[p[k + 1]]]; if (rev !== flip) this.tri(t[0], t[2], t[1]); else this.tri(...t); } };
    emit(top, false);
    if (solid) {
      emit(bot, true);
      for (const p of polys) for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length]; const r = `${b}_${a}`; if (edges.has(r)) edges.delete(r); else edges.set(`${a}_${b}`, [a, b]); }
      for (const [a, b] of edges.values()) {
        const t = (k) => { const i = top[k] * 3; return new Vector3(this.P[i], this.P[i + 1], this.P[i + 2]); };
        void t;
        if (flip) this.quad(top[b], bot[b], bot[a], top[a]); else this.quad(top[a], bot[a], bot[b], top[b]);
      }
    }
    return this;
  }

  /** Revolves [axial, radius] pairs around local X; mod(axial, angle, r) may displace the radius. */
  lathe(profile, seg = 32, { mod = null, smooth = 0.5, wear = 0, close = false } = {}) {
    const rings = [];
    const n2 = profile.map((_, i) => {
      const a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, profile.length - 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    // Hard corners get split vertices so machined edges stay crisp.
    const pts = [];
    profile.forEach((p, i) => {
      if (i === 0 || i === profile.length - 1) return void pts.push([p, n2[i], i]);
      const a = profile[i - 1], b = profile[i + 1], d1 = [p[0] - a[0], p[1] - a[1]], d2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(...d1) || 1, l2 = Math.hypot(...d2) || 1;
      if ((d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2) < smooth) pts.push([p, [-d1[1] / l1, d1[0] / l1], i], [p, [-d2[1] / l2, d2[0] / l2], i + 0.5]);
      else pts.push([p, n2[i], i]);
    });
    for (const [p, n] of pts) {
      const ring = [];
      for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI * 2, r = mod ? mod(p[0], a, p[1]) : p[1]; ring.push(this.v([p[0], Math.cos(a) * r, Math.sin(a) * r], [n[0], Math.cos(a) * n[1], Math.sin(a) * n[1]], wear)); }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) { if (Number.isInteger(pts[i][2]) && pts[i + 1][2] === pts[i][2] + 0.5) continue; for (let s = 0; s < seg; s++) this.quad(rings[i][s], rings[i][s + 1], rings[i + 1][s + 1], rings[i + 1][s]); }
    void close; return this;
  }

  tube(path, r, seg = 8, { cap = true, wear = 0.2 } = {}) {
    const pts = path.map((p) => new Vector3(...p)), rings = [];
    let up = new Vector3(0.31, 0.9, 0.17);
    pts.forEach((p, i) => {
      const t = new Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      if (Math.abs(up.dot(t)) > 0.95) up = new Vector3(t.y, t.z, t.x);
      const a = new Vector3().crossVectors(t, up).normalize(), b = new Vector3().crossVectors(a, t); up = b.clone();
      const rr = typeof r === 'function' ? r(i / (pts.length - 1)) : r, ring = [];
      for (let s = 0; s <= seg; s++) { const q = (s / seg) * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(q)).addScaledVector(b, Math.sin(q)); ring.push(this.v([p.x + n.x * rr, p.y + n.y * rr, p.z + n.z * rr], [n.x, n.y, n.z], wear)); }
      rings.push(ring);
      if (cap && (i === 0 || i === pts.length - 1)) {
        const n = i === 0 ? t.clone().negate() : t, c = this.v([p.x, p.y, p.z], [n.x, n.y, n.z], wear), e = ring.map((k) => this.v([p.x, p.y, p.z], [n.x, n.y, n.z], wear) && k);
        void e; const start = this.count; for (let s = 0; s <= seg; s++) { const q = (s / seg) * Math.PI * 2, m = a.clone().multiplyScalar(Math.cos(q)).addScaledVector(b, Math.sin(q)); this.v([p.x + m.x * rr, p.y + m.y * rr, p.z + m.z * rr], [n.x, n.y, n.z], wear); }
        for (let s = 0; s < seg; s++) if (i === 0) this.tri(c, start + s + 1, start + s); else this.tri(c, start + s, start + s + 1);
      }
    });
    for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < seg; s++) this.quad(rings[i][s], rings[i + 1][s], rings[i + 1][s + 1], rings[i][s + 1]);
    return this;
  }

  /** Box centred at the origin with chamfered, smoothly shaded edges. */
  box(w, h, d, c = 0.008) {
    c = Math.min(c, w / 2.2, h / 2.2, d / 2.2);
    const H = [w / 2, h / 2, d / 2], faces = [];
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = s;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = a * (H[u] - c); p[v] = b * (H[v] - c); return this.v(p, n, 0.35); });
      if (s > 0) this.quad(...q); else this.quad(q[3], q[2], q[1], q[0]);
      faces.push({ ax, s, u, v, q });
    }
    const get = (ax, s, sg) => { const f = faces.find((k) => k.ax === ax && k.s === s), a = sg[f.u], b = sg[f.v]; return f.q[a < 0 ? (b < 0 ? 0 : 3) : b < 0 ? 1 : 2]; };
    const orient = (idx, out) => { const p = idx.map((i) => new Vector3(...this.P.slice(i * 3, i * 3 + 3))), n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])); const o = new Vector3(...out).transformDirection(this.stack[this.stack.length - 1]); if (n.dot(o) < 0) idx.reverse(); for (let k = 1; k < idx.length - 1; k++) this.I.push(idx[0], idx[k], idx[k + 1]); };
    for (const [a, b, t] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const sa of [1, -1]) for (const sb of [1, -1]) {
      const m = [0, 0, 0], n = [0, 0, 0]; m[a] = n[a] = sa; m[b] = n[b] = sb; m[t] = -1; n[t] = 1; const o = [0, 0, 0]; o[a] = sa; o[b] = sb;
      orient([get(a, sa, m), get(a, sa, n), get(b, sb, n), get(b, sb, m)], o);
    }
    for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) { const g = [x, y, z]; orient([get(0, x, g), get(1, y, g), get(2, z, g)], g); }
    return this;
  }

  /** Free-form sheet over a unit grid, e.g. tarps and cloth. */
  sheet(nu, nv, fn, two = true) {
    const base = this.count, e = 0.01;
    for (const side of two ? [1, -1] : [1]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = fn(u, v), a = fn(u + e, v), b = fn(u - e, v), c = fn(u, v + e), d = fn(u, v - e);
      const n = new Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).cross(new Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2])).normalize().multiplyScalar(side);
      this.v([p[0] + n.x * 0.003, p[1] + n.y * 0.003, p[2] + n.z * 0.003], [n.x, n.y, n.z], 0);
    }
    const row = nu + 1, layer = row * (nv + 1);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * row + i; this.quad(a, a + 1, a + row + 1, a + row);
      if (two) { const b = a + layer; this.quad(b, b + row, b + row + 1, b + 1); }
    }
    return this;
  }
  append(o) { const b = this.count; for (const k of ['P', 'N', 'C', 'M']) for (const v of o[k]) this[k].push(v); for (const i of o.I) this.I.push(i + b); return this; }
}

/** Median-split BVH with any-hit queries for occlusion baking. */
export class Bvh {
  constructor(P, I) {
    this.P = P; const n = I.length / 3; this.t = new Uint32Array(n).map((_, i) => i); this.I = I;
    this.cen = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) this.cen[i * 3 + a] = (P[I[i * 3] * 3 + a] + P[I[i * 3 + 1] * 3 + a] + P[I[i * 3 + 2] * 3 + a]) / 3;
    this.nodes = []; this.build(0, n);
  }
  build(s, e) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], { P, I, t } = this;
    for (let i = s; i < e; i++) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = P[I[t[i] * 3 + k] * 3 + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    const id = this.nodes.length; this.nodes.push({ lo, hi, s, e, l: -1, r: -1 });
    if (e - s > 6) {
      const ax = [0, 1, 2].sort((a, b) => hi[b] - lo[b] - (hi[a] - lo[a]))[0], sub = Array.from(t.subarray(s, e)).sort((a, b) => this.cen[a * 3 + ax] - this.cen[b * 3 + ax]); t.set(sub, s);
      const m = (s + e) >> 1; this.nodes[id].l = this.build(s, m); this.nodes[id].r = this.build(m, e);
    }
    return id;
  }
  hit(ox, oy, oz, dx, dy, dz, max) {
    const { P, I, t, nodes } = this, st = [0], ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let best = max;
    while (st.length) {
      const n = nodes[st.pop()];
      let a = (n.lo[0] - ox) * ix, b = (n.hi[0] - ox) * ix, t0 = Math.min(a, b), t1 = Math.max(a, b);
      a = (n.lo[1] - oy) * iy; b = (n.hi[1] - oy) * iy; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      a = (n.lo[2] - oz) * iz; b = (n.hi[2] - oz) * iz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      if (t1 < Math.max(t0, 0) || t0 > best) continue;
      if (n.l >= 0) { st.push(n.l, n.r); continue; }
      for (let i = n.s; i < n.e; i++) {
        const A = I[t[i] * 3] * 3, B = I[t[i] * 3 + 1] * 3, C = I[t[i] * 3 + 2] * 3;
        const e1x = P[B] - P[A], e1y = P[B + 1] - P[A + 1], e1z = P[B + 2] - P[A + 2], e2x = P[C] - P[A], e2y = P[C + 1] - P[A + 1], e2z = P[C + 2] - P[A + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det, tx = ox - P[A], ty = oy - P[A + 1], tz = oz - P[A + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv; if (d > 1e-4 && d < best) best = d;
      }
    }
    return best;
  }
}

/** Writes ambient occlusion into M.z. `extra` geometry occludes but is not shaded; ground adds a sand plane at y. */
export function bakeAO(g, { rays = 40, dist = 1.1, ground = null, extra = [], eps = 0.004, power = 1 } = {}) {
  const P = [...g.P], I = [...g.I]; for (const o of extra) { const b = P.length / 3; for (const v of o.P) P.push(v); for (const i of o.I) I.push(i + b); }
  const bvh = new Bvh(new Float32Array(P), new Uint32Array(I)), dirs = [];
  for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, a = i * 2.399963, r = Math.sqrt(u); dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]); }
  const cache = new Map();
  for (let i = 0; i < g.count; i++) {
    const n = [g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]], p = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]];
    const key = `${p.map((v) => Math.round(v * 300))}|${n.map((v) => Math.round(v * 4))}`; const hitc = cache.get(key); if (hitc !== undefined) { g.M[i * 4 + 2] = hitc; continue; }
    const s = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], tx = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]], l = Math.hypot(...tx); tx.forEach((_, k) => (tx[k] /= l));
    const by = [n[1] * tx[2] - n[2] * tx[1], n[2] * tx[0] - n[0] * tx[2], n[0] * tx[1] - n[1] * tx[0]];
    let open = 0;
    for (const d of dirs) {
      const w = [0, 1, 2].map((k) => tx[k] * d[0] + by[k] * d[1] + n[k] * d[2]).map((v) => (Math.abs(v) < 1e-6 ? 1e-6 : v));
      const h = bvh.hit(p[0] + n[0] * eps, p[1] + n[1] * eps, p[2] + n[2] * eps, ...w, dist);
      let o = h >= dist ? 1 : (h / dist) ** 1.4 * 0.6;
      if (ground !== null && w[1] < 0) { const gt = (ground - p[1]) / w[1]; if (gt < h) o *= 0.35 + 0.35 * clamp(gt / 1.5); }
      open += o;
    }
    const ao = Math.pow(open / rays, power); g.M[i * 4 + 2] = ao; cache.set(key, ao);
  }
  return g;
}
export { Matrix4, Vector3, Quaternion };
