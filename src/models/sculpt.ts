// Sculpts bodies out of soft shapes. Muscles and bones are ellipsoids and tapered limbs that melt into each other; the skin is the surface around all of them.
// Runs while a map loads, so a body takes no space in the download. Pure: no graphics.
export type V3 = [number, number, number];
/** A shape in the clay. `k`: metres over which it melts into what is there. `cut`: taken away instead. */
interface Shape { bone: number; cut: boolean; k: number; /** Middle and reach, to skip it far away. */ c: V3; reach: number; d: (x: number, y: number, z: number) => number }
/** One surface as plain arrays: four bones and weights for each point, and which shape's bone rules it. */
export interface Skin { pos: number[]; nor: number[]; idx: number[]; joint: number[]; weight: number[]; /** How open each point is to the light, 0 to 1. */ open: number[] }

const len = Math.hypot, mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Rows of the inverse of a turn about x, then y, then z. */
function turned([a, b, c]: V3) { const [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)]; return [cc * cb, sc * cb, -sb, cc * sb * sa - sc * ca, sc * sb * sa + cc * ca, cb * sa, cc * sb * ca + sc * sa, sc * sb * ca - cc * sa, cb * ca]; }

export class Clay {
  readonly shapes: Shape[] = []; /** Metres over which one bone hands the skin over to the next. */ soft = 0.05; /** Small raised detail such as scales, in metres outward. */ relief: ((x: number, y: number, z: number) => number) | null = null;
  private add(bone: number, k: number, cut: boolean, c: V3, reach: number, d: Shape['d']) { this.shapes.push({ bone, k, cut, c, reach, d }); return this; }

  /** Ellipsoid. `turn`: radians about x, y and z. */
  ball(bone: number, c: V3, r: V3, k = 0.04, turn: V3 = [0, 0, 0], cut = false) {
    const m = turned(turn), [cx, cy, cz] = c, [ra, rb, rc] = r, small = Math.min(ra, rb, rc), still = !turn[0] && !turn[1] && !turn[2];
    return this.add(bone, k, cut, c, Math.max(ra, rb, rc), (x, y, z) => {
      let u = x - cx, v = y - cy, w = z - cz; if (!still) { const X = u, Y = v, Z = w; u = m[0] * X + m[1] * Y + m[2] * Z; v = m[3] * X + m[4] * Y + m[5] * Z; w = m[6] * X + m[7] * Y + m[8] * Z; }
      const a = u / ra, b = v / rb, e = w / rc, k0 = Math.sqrt(a * a + b * b + e * e); if (k0 < 1e-4) return -small; const g = Math.sqrt((a / ra) ** 2 + (b / rb) ** 2 + (e / rc) ** 2); return (k0 * (k0 - 1)) / g;
    });
  }
  /** Tapered limb from `a` to `b`. */
  limb(bone: number, a: V3, b: V3, ra: number, rb: number, k = 0.04, cut = false) {
    const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, L = dx * dx + dy * dy + dz * dz || 1e-9;
    return this.add(bone, k, cut, [ax + dx / 2, ay + dy / 2, az + dz / 2], Math.sqrt(L) / 2 + Math.max(ra, rb), (x, y, z) => { const u = x - ax, v = y - ay, w = z - az; let t = (u * dx + v * dy + w * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; return len(u - dx * t, v - dy * t, w - dz * t) - mix(ra, rb, t); });
  }
  /** Both sides of the body: `f` gets 1 for the left and -1 for the right. */
  pair(f: (s: 1 | -1) => void) { f(1); f(-1); return this; }

  /** Distance to the skin, negative inside. */
  at(x: number, y: number, z: number, among = this.shapes): number {
    let d = 1e3;
    for (const s of among) { const e = s.cut ? -s.d(x, y, z) : s.d(x, y, z), h = Math.max(s.k - Math.abs(d - e), 0) / s.k, m = (h * h * s.k) / 4; d = s.cut ? Math.max(d, e) + m : Math.min(d, e) - m; }
    return this.relief && d < 0.03 && d > -0.03 ? d - this.relief(x, y, z) : d;
  }
  /** Height of the skin under a point high above it. */
  top(x: number, z: number, from = 2): number { let y = from; for (let i = 0; i < 60; i++) { const d = this.at(x, y, z); if (d < 1e-4) break; y -= d * 0.9; if (y < -2) break; } return y; }

  private bones(x: number, y: number, z: number, among: Shape[]): [number, number][] {
    const near = new Map<number, number>(); let low = 1e3; for (const s of among) if (!s.cut) { const d = s.d(x, y, z), o = near.get(s.bone); if (o === undefined || d < o) near.set(s.bone, d); if (d < low) low = d; }
    const w = [...near].map(([b, d]): [number, number] => [b, Math.max(0, 1 - (d - low) / this.soft) ** 2]).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((a, o) => a + o[1], 0); return w.map(([b, v]) => [b, v / sum]);
  }

  /** The skin as triangles, about `cell` metres apart. Where `fine` is below 0 (head and feet) they are `small` apart instead. */
  skin(cell: number, small = cell, fine: ((x: number, y: number, z: number) => number) | null = null): Skin {
    const out: Skin = { pos: [], nor: [], idx: [], joint: [], weight: [], open: [] }; this.net(out, cell, fine ? (x, y, z) => fine(x, y, z) > -cell * 0.6 : null); if (fine) this.net(out, small, (x, y, z) => fine(x, y, z) < cell * 1.4); return out;
  }
  private net(out: Skin, h: number, keep: ((x: number, y: number, z: number) => boolean) | null) {
    const N = 8, B = N * h, lo = [1e3, 1e3, 1e3], hi = [-1e3, -1e3, -1e3]; for (const s of this.shapes) if (!s.cut) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], s.c[i] - s.reach - 0.03); hi[i] = Math.max(hi[i], s.c[i] + s.reach + 0.03); }
    const n = lo.map((v, i) => Math.ceil((hi[i] - v) / B)), W = n[0] * N + 1, H = n[1] * N + 1, half = (B * Math.sqrt(3)) / 2, V = new Float64Array((N + 1) ** 3), at = (i: number, j: number, k: number) => i + (N + 1) * (j + (N + 1) * k), cells = new Map<number, [number, number]>(), S = N + 1, corner = [0, 1, S, S + 1, S * S, S * S + 1, S * S + S, S * S + S + 1];
    for (let bz = 0; bz < n[2]; bz++) for (let by = 0; by < n[1]; by++) for (let bx = 0; bx < n[0]; bx++) {
      const X = lo[0] + bx * B, Y = lo[1] + by * B, Z = lo[2] + bz * B, mx = X + B / 2, my = Y + B / 2, mz = Z + B / 2, near = this.shapes.filter((s) => len(mx - s.c[0], my - s.c[1], mz - s.c[2]) < s.reach + half + s.k + 0.05 + this.soft); if (!near.some((s) => !s.cut)) continue;
      // Only shapes that can reach the skin inside this block matter, and only blocks the skin passes through.
      let low = 1e3; const far = near.map((s) => { const d = s.d(mx, my, mz); if (!s.cut && d < low) low = d; return d; }); if (low > half * 1.25 + 0.03 || this.at(mx, my, mz, near) < -half * 1.6 - 0.03) continue;
      const some = near.filter((s, i) => (s.cut ? far[i] < half * 1.3 + s.k : far[i] < Math.max(low, 0) + half * 2.4 + s.k * 0.6));
      for (let k = 0; k <= N; k++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) V[at(i, j, k)] = this.at(X + i * h, Y + j * h, Z + k * h, some);
      for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const o = at(i, j, k); let mask = 0; for (let c = 0; c < 8; c++) if (V[o + corner[c]] < 0) mask |= 1 << c; if (!mask || mask === 255) continue; if (keep && !keep(X + (i + 0.5) * h, Y + (j + 0.5) * h, Z + (k + 0.5) * h)) continue;
        let px = 0, py = 0, pz = 0, m = 0; for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) { if (c & b) continue; const e = c | b; if (((mask >> c) & 1) === ((mask >> e) & 1)) continue; const a = V[o + corner[c]], q = V[o + corner[e]], t = a / (a - q); px += (c & 1) + (b === 1 ? t : 0); py += ((c >> 1) & 1) + (b === 2 ? t : 0); pz += ((c >> 2) & 1) + (b === 4 ? t : 0); m++; }
        let x = X + (i + px / m) * h, y = Y + (j + py / m) * h, z = Z + (k + pz / m) * h, g: V3 = [0, 1, 0]; const e = h * 0.35;
        for (let r = 0; r < 2; r++) { const a = this.at(x + e, y - e, z - e, some), b = this.at(x - e, y - e, z + e, some), c = this.at(x - e, y + e, z - e, some), d = this.at(x + e, y + e, z + e, some), u = a - b - c + d, v = -a - b + c + d, w = -a + b - c + d, l = len(u, v, w) || 1; g = [u / l, v / l, w / l]; const f = Math.max(-h * 0.6, Math.min(h * 0.6, this.at(x, y, z, some))); x -= g[0] * f; y -= g[1] * f; z -= g[2] * f; }
        const id = out.pos.length / 3, w = this.bones(x, y, z, some); out.pos.push(x, y, z); out.nor.push(...g); let open = 1; for (const r of [0.03, 0.09]) open *= Math.max(0, Math.min(1, 0.35 + (0.65 * this.at(x + g[0] * r, y + g[1] * r, z + g[2] * r, near)) / r)); out.open.push(open); for (let c = 0; c < 4; c++) { out.joint.push(w[c]?.[0] ?? 0); out.weight.push(w[c]?.[1] ?? 0); } cells.set(bx * N + i + W * (by * N + j + H * (bz * N + k)), [id, mask]);
      }
    }
    // Every edge of the grid that passes through the skin becomes a small square between the four cells round it.
    const step = [1, W, W * H]; for (const [key, [id, mask]] of cells) for (let a = 0; a < 3; a++) { const inside = mask & 1; if (inside === ((mask >> (1 << a)) & 1)) continue; const u = step[(a + 1) % 3], v = step[(a + 2) % 3], p = cells.get(key - u)?.[0], q = cells.get(key - u - v)?.[0], r = cells.get(key - v)?.[0]; if (p === undefined || q === undefined || r === undefined) continue; if (inside) out.idx.push(id, p, q, id, q, r); else out.idx.push(id, q, p, id, r, q); }
  }
}

/** Points spread evenly over a skin, no two closer than `gap` says for that place (10 cm at most). */
export function scatter(s: Skin, gap: (x: number, y: number, z: number, i: number) => number, random: () => number): { x: number; y: number; z: number; r: number }[] {
  const n = s.pos.length / 3, order = Array.from({ length: n }, (_, i) => i), out: { x: number; y: number; z: number; r: number }[] = [], G = 0.1, box = new Map<number, typeof out>(), cell = (v: number) => Math.floor(v / G) + 50, key = (a: number, b: number, c: number) => a + 128 * (b + 128 * c); for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (const i of order) { const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2], r = gap(x, y, z, i); if (r <= 0) continue;
    let free = true; for (let a = -1; a < 2 && free; a++) for (let b = -1; b < 2 && free; b++) for (let c = -1; c < 2 && free; c++) for (const o of box.get(key(cell(x) + a, cell(y) + b, cell(z) + c)) ?? []) if (len(o.x - x, o.y - y, o.z - z) < Math.min(r, o.r) * 0.35 + Math.max(r, o.r) * 0.65) { free = false; break; }
    if (free) { const o = { x, y, z, r }, k = key(cell(x), cell(y), cell(z)); out.push(o); (box.get(k) ?? box.set(k, []).get(k)!).push(o); } }
  return out;
}
