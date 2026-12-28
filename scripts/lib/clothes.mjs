// Anatomy under the clothes, the garments draped over it, and load-bearing kit.
import { clamp, lerp, noise3, sstep } from './geo.mjs';
import { add, at, cap, drape, ell, grad, mix3, put, rbox, segDist, strap, surface, union } from './figure.mjs';

const LR = [[1, 'L'], [-1, 'R']], arm = (s) => [0.6222 * s, -0.7828, 0];
/** Ring creases that slant, fork and fade, as cloth gathers on a limb. h: metres along it, a: angle round it. */
const wrinkle = (h, a, seed) => { const n = noise3(Math.sin(a) * 1.5 + seed * 1.7, h * 9, Math.cos(a) * 1.5), q = Math.sin(h * 165 + 1.1 * Math.sin(a + seed) + 3.4 * n), e = Math.sin(h * 97 - 1.5 * Math.sin(a * 2 + seed) + 2.6 * n); return (0.65 * q + 0.55 * e) * (0.55 + 0.6 * noise3(Math.sin(a) * 1.1 + 9 + seed, h * 6, Math.cos(a) * 1.1)); };
/** Bare body. b widens the trunk (1 = lean). */
export function anatomy(b = 1) {
  const Q = [
    ell([0, 0.965, -0.004], [0.158 * b, 0.105, 0.11 * b], { k: 0.04 }), cap([0, 1.02, 0], [0, 1.2, 0], 0.137 * b, 0.143 * b, { sq: 0.76, k: 0.045 }), ell([0, 1.27, -0.006], [0.163, 0.16, 0.115], { k: 0.045 }),
    cap([-0.11, 1.427, -0.016], [0.11, 1.427, -0.016], 0.058, 0.058, { k: 0.045 }), cap([0, 1.42, -0.014], [0, 1.56, -0.012], 0.061, 0.056, { k: 0.03 }),
  ];
  if (b > 1.05) Q.push(ell([0, 1.08, 0.045], [0.125, 0.11, 0.085 * b], { k: 0.04 }));
  for (const [s, L] of LR) {
    const sh = at('upperArm' + L), el = at('foreArm' + L), wr = at('hand' + L), hip = at('thigh' + L), kn = at('shin' + L), an = at('foot' + L), d = arm(s);
    Q.push(ell([0.074 * s, 1.335, 0.062], [0.084, 0.062, 0.052], { k: 0.03 }), ell([0.082 * s, 1.335, -0.072], [0.084, 0.098, 0.046], { k: 0.03 }), cap([0.028 * s, 1.515, -0.03], [0.15 * s, 1.448, -0.02], 0.04, 0.04, { k: 0.03 }), ell([0.07 * s, 0.925, -0.068], [0.082, 0.088, 0.068], { k: 0.03 }));
    Q.push(ell(add(sh, d, 0.03), [0.038, 0.056, 0.042], { k: 0.02 }), cap(sh, el, 0.04, 0.034, { k: 0.02 }), ell(add(mix3(sh, el, 0.55), [0, 0, 0.012]), [0.034, 0.058, 0.034], { k: 0.014 }), ell(add(mix3(sh, el, 0.5), [0, 0, -0.017]), [0.034, 0.066, 0.032], { k: 0.014 }));
    Q.push(cap(el, wr, 0.0375, 0.0265, { k: 0.016 }), ell(mix3(el, wr, 0.25), [0.0395, 0.056, 0.041], { k: 0.016 }));
    Q.push(cap(add(hip, [0, 0.02, 0]), kn, 0.089, 0.0535, { k: 0.03 }), ell(add(mix3(hip, kn, 0.4), [0.006 * s, 0, 0.018]), [0.077, 0.16, 0.074], { k: 0.03 }), ell(add(kn, [0, 0.006, 0.022]), [0.042, 0.05, 0.036], { k: 0.02 }));
    Q.push(cap(kn, an, 0.05, 0.039, { k: 0.02 }), ell(add(kn, [0.002 * s, -0.125, -0.024]), [0.051, 0.1, 0.05], { k: 0.025 }));
  }
  return union(Q);
}

/** Shirt or tunic. o: { m, loose, cuff (0..1 along the forearm), hem (height), collar, flare, extra: shapes } */
export function shirt(g, body, under, o, lods) {
  const hem = o.hem ?? 0.9, cuff = o.cuff ?? 0.95, wear = [], sleeve = [], L0 = o.loose ?? 0.014;
  for (const [s, L] of LR) { const el = at('foreArm' + L), wr = at('hand' + L), c = mix3(el, wr, cuff); wear.push({ s, c, d: (p) => (p[0] * s < 0.29 ? -1 : (p[0] - c[0]) * arm(s)[0] + (p[1] - c[1]) * arm(s)[1]), back: arm(s).map((v) => -v), deep: 0.03 }); sleeve.push(cap(at('upperArm' + L), wr, 0.044 + L0 * 0.7, 0.032 + L0 * 0.8, { k: 0.02 })); }
  const skirt = hem < 0.9 ? [cap([0, 1.05, 0], [0, hem - 0.06, 0.004], 0.158 + L0 * 0.5, 0.158 + (o.flare ?? 0.03) + L0, { sq: 0.8, k: 0.03 })] : [cap([0, 1.05, 0], [0, hem - 0.05, 0], 0.15 + L0 * 0.5, 0.163 + L0, { sq: 0.79, k: 0.03 })];
  const trunk = union([...sleeve, ...skirt, ...(o.extra ?? [])]), top = o.collar ?? 1.512;
  const hems = [...wear, { d: (p) => (Math.abs(p[0]) > 0.3 ? -1 : hem - p[1]), back: [0, 1, 0], deep: hem < 0.9 ? 0.12 : 0.03 }, { d: (p) => (p[1] < 1.44 || Math.abs(p[0]) > 0.12 ? -1 : p[1] - top - p[2] * -0.35), back: [0, -1, 0], deep: 0.03 }];
  const field = (p) => { let d = Math.min(body(p) - L0 * (Math.abs(p[0]) > 0.17 ? lerp(1, 0.55, sstep(0.17, 0.22, Math.abs(p[0]))) : 1), trunk(p)); d = d - 0; for (const h of hems) d = Math.max(d, h.d(p)); return d; };
  const slack = (p, d) => {
    const x = Math.abs(p[0]); if (x > 0.24 || (x > 0.2 && p[1] > 1.3)) { const s = Math.sign(p[0]), a = Math.abs(d[0] * arm(s)[0] + d[1] * arm(s)[1]), t = segDist(p, at(s > 0 ? 'upperArmL' : 'upperArmR'), at(s > 0 ? 'handL' : 'handR'))[1]; return 1 + a * sstep(0.02, 0.2, t) * (0.2 + 0.2 * Math.exp(-(((t - 0.52) / 0.13) ** 2)) + 0.22 * sstep(0.72, 0.95, t / Math.max(cuff, 0.6))) + 0.02 * (1 - a); }
    if (p[1] < 1.02) return 1 + (o.flare ?? 0.01) * 2.4 * (1 - Math.abs(d[1])) + 0.02; return 1 + Math.abs(d[1]) * (0.05 + 0.11 * Math.exp(-(((p[1] - 1.08) / 0.07) ** 2))) + 0.035 * (1 - Math.abs(d[1]));
  };
  const pin = (p) => { let h = sstep(top - 0.032, top - 0.012, p[1] + p[2] * 0.35) * (Math.abs(p[0]) < 0.12 ? 1 : 0); for (const w of wear) h = Math.max(h, sstep(-0.022, -0.01, w.d(p))); return h; };
  const crease = (p) => { const s = Math.sign(p[0]) || 1, A = at(s > 0 ? 'upperArmL' : 'upperArmR'), B = at(s > 0 ? 'handL' : 'handR'), [r, t] = segDist(p, A, B); if (Math.abs(p[0]) > 0.21 && r < 0.12) return wrinkle(t * 0.55, Math.atan2(p[2] - A[2], (p[0] - A[0]) * 0.78 * s + (p[1] - A[1]) * 0.62), o.seed + s) * sstep(0, 0.15, t) * (0.012 + 0.008 * Math.exp(-(((t - 0.5) / 0.14) ** 2)) + 0.007 * sstep(0.68, 0.95, t)); return p[1] < 1.0 ? 0.007 * Math.sin(Math.atan2(p[0], p[2]) * 13 + 2.5 * noise3(p[0] * 9, p[1] * 3, p[2] * 9 + o.seed)) * sstep(1.0, 0.88, p[1]) : wrinkle(p[1], Math.atan2(p[0], p[2]), o.seed) * (0.003 + 0.004 * Math.exp(-(((p[1] - 1.09) / 0.07) ** 2))); };
  const m = drape({ field, body: (p) => Math.min(body(p), under ? under(p) - 0.004 : 1), step: 0.0088, lo: [-0.62, hem - 0.05, -0.26], hi: [0.62, 1.58, 0.26], mat: (p) => (typeof o.m === 'function' ? o.m(p) : o.m), slack, pin, outer: o.outer, hems, crease, press: (p) => { const e = crease(p) * 0.75; return Math.abs(p[0]) > 0.21 ? Math.max(e, e * 0.4) : Math.max(e * 0.7, 0); } });
  g.part(hem < 0.9 ? (p) => (p[1] < 0.97 && Math.abs(p[0]) < 0.28 ? 'skirt' : 'shirt') : 'shirt', lods, () => put(g, m));
  // Collar band and cuffs
  if (o.band !== false) g.part('scarf', [900, 260, 60], () => { const a = Array.from({ length: 25 }, (_, i) => { const q = 0.35 + (i / 24) * 5.58, r = 0.0665, z = Math.cos(q) * r - 0.012; return [Math.sin(q) * r, top - 0.004 - z * 0.35, z]; }); strap(g.use(typeof o.m === 'function' ? o.m([0, 1.5, 0]) : o.m), a, a.map((p) => [p[0], 0.15, p[2] + 0.012]), 0.034, 0.0045); });
  return m;
}

/** Trousers bloused over the boots. o: { m, loose, pockets, extra } */
export function trousers(g, body, o, lods) {
  const L0 = o.loose ?? 0.016, Q = [cap([0, 0.96, -0.002], [0, 1.06, 0], 0.15 + L0 * 0.4, 0.144 + L0 * 0.4, { sq: 0.8, k: 0.03 })];
  for (const [s, L] of LR) { const kn = at('shin' + L), an = at('foot' + L), hip = at('thigh' + L); Q.push(cap(add(hip, [0.004 * s, 0, -0.004]), kn, 0.094 + L0 * 0.8, 0.066 + L0 * 0.75, { k: 0.03 }), cap(kn, add(an, [0, 0.03, -0.01]), 0.061 + L0 * 0.75, 0.055 + L0 * 0.5, { k: 0.03 })); if (o.pockets) Q.push(rbox([0.182 * s, 0.735, -0.004], [0.024, 0.088, 0.066], 0.016, { k: 0.01 })); }
  const shape = union(Q), low = 0.15, hems = [{ d: (p) => low - p[1], back: [0, 1, 0], deep: 0.04 }, { d: (p) => p[1] - 1.055, back: [0, -1, 0] }], field = (p) => Math.max(Math.min(shape(p), body(p) - L0 * 0.7), low - p[1], p[1] - 1.055);
  const slack = (p, d) => { const a = Math.abs(d[1]); return 1 + a * (0.035 + 0.1 * Math.exp(-(((p[1] - 0.52) / 0.09) ** 2)) + 0.24 * sstep(0.36, 0.16, p[1]) + 0.07 * Math.exp(-(((p[1] - 0.88) / 0.06) ** 2))) + (1 - a) * 0.025; };
  const boots = union(LR.map(([, L]) => cap(add(at('foot' + L), [0, 0.18, -0.012]), at('foot' + L), 0.056, 0.05, { k: 0.01 })));
  const m = drape({ field, body: (p) => Math.min(body(p), boots(p)), step: 0.0088, lo: [-0.26, 0.09, -0.24], hi: [0.26, 1.1, 0.24], mat: () => o.m, slack, pin: (p) => Math.max(sstep(1.0, 1.03, p[1]), sstep(0.178, 0.163, p[1])), hems, crease: (p) => { const s = p[0] > 0 ? 0.1 : -0.1; return wrinkle(p[1] * 0.92, Math.atan2(p[0] - s, p[2]), o.seed + s * 30) * (0.0025 + 0.006 * Math.exp(-(((p[1] - 0.5) / 0.09) ** 2)) + 0.009 * sstep(0.36, 0.2, p[1]) + 0.004 * Math.exp(-(((p[1] - 0.86) / 0.07) ** 2))); } });
  g.part((p) => (p[1] < 0.9 && Math.abs(p[0]) > 0.012 ? (p[0] > 0 ? 'legL' : 'legR') : 'pants'), lods, () => put(g, m));
  return (p) => Math.min(shape(p), body(p) - L0 * 0.7) - 0.006;
}

/** Steps outward from the trunk's axis at angle a (0 = front, + = wearer's left) until `off` above the surface. */
export const onto = (field, a, y, off = 0, r0 = 0.05) => { const s = Math.sin(a), c = Math.cos(a); let r = r0; for (let i = 0; i < 90; i++) { const d = field([s * r, y, c * r]); if (d >= off - 0.0004) break; r += Math.max(0.0012, (off - d) * 0.7); } return [s * r, y, c * r]; };
/** Belt or webbing row round part of the trunk. */
export function belt(g, field, y, a0, a1, w, off, th, n = 40, sag = 0) { const P = Array.from({ length: n + 1 }, (_, i) => onto(field, lerp(a0, a1, i / n), y + sag * Math.cos(lerp(a0, a1, i / n)), off)); strap(g, P, P.map((p) => { const q = grad(field, p, 0.01); return [q[0], q[1] * 0.3, q[2]]; }), w, th); }
/** Strap that starts and ends at (angle, height) stations and hugs the surface between them. */
export function harness(g, field, stations, w, off, th, n = 9) {
  const P = []; for (let k = 0; k < stations.length - 1; k++) for (let i = k ? 1 : 0; i <= n; i++) { const t = i / n, A = stations[k], B = stations[k + 1], p = mix3(A, B, t); for (let q = 0; q < 14; q++) { const d = field(p) - off; if (Math.abs(d) < 0.0006) break; const G = grad(field, p, 0.006); for (let c = 0; c < 3; c++) p[c] -= G[c] * d * 0.8; } P.push(p); }
  for (let r = 0; r < 4; r++) for (let i = 1; i < P.length - 1; i++) P[i] = mix3(P[i], mix3(P[i - 1], P[i + 1], 0.5), 0.5);
  strap(g, P, P.map((p) => grad(field, p, 0.008)), w, th);
}
/** Places a block facing outward on the trunk. */
export const mount = (g, field, a, y, off, fn, lean = 0) => { const p = onto(field, a, y, off), n = grad(field, p, 0.012); g.at(p[0], p[1], p[2], lean, Math.atan2(n[0], n[2]), 0, () => fn(g)); };

/** Magazine pouch: body, folded flap with a strap, optional magazine top showing. */
export function pouch(g, m, w, h, d, o = {}) {
  const dark = { ...m, c: [...m.c.slice(0, 3).map((v) => v * 0.7), 0], kind: 0.25 };
  g.use(m).at(0, 0, d / 2, 0.03, 0, 0, () => g.box(w, h, d, Math.min(0.011, d * 0.3)));
  if (o.mag) { g.use({ c: [0.045, 0.042, 0.038, 0], rough: 0.5, metal: 0.4, kind: 0.5 }).at(0, h * 0.54, d * 0.45, 0.1, 0, 0, () => g.box(w * 0.74, h * 0.3, d * 0.62, 0.004)); g.use(dark).at(0, h * 0.42, d + 0.002, 0, 0, 0, () => g.box(w * 0.26, h * 0.34, 0.004, 0.0015)); return; }
  g.at(0, h * 0.3, d * 0.52, 0.05, 0, 0, () => g.box(w * 1.06, h * 0.44, d * 1.07, 0.009)); g.use(dark).at(0, h * 0.02, d * 1.05, 0, 0, 0, () => g.box(w * 0.24, h * 0.56, 0.005, 0.0018)); g.use({ c: [0.03, 0.028, 0.025, 0], rough: 0.5, metal: 0, kind: 0.5 }).at(0, h * 0.06, d * 1.09, 0, 0, 0, () => g.box(w * 0.3, h * 0.08, 0.006, 0.002));
}
/** Soft armour or pack cut from a layer over the trunk. */
export function shell(g, field, lo, hi, inner, outer, shape, m, step = 0.0062, r = 0.008) {
  const f = (p) => { const t = field(p), a = Math.max(t - outer - 0.0018 * noise3(p[0] * 22, p[1] * 22, p[2] * 22), inner - t), b = shape(p); return Math.hypot(Math.max(a + r, 0), Math.max(b + r, 0)) + Math.min(Math.max(a, b) + r, 0) - r; };
  surface(g, f, step, lo, hi, () => m);
}
/** Curved front/back plate outline: distance to a rounded, shoulder-cut rectangle in x,y. */
export const plate = (cx, cy, hw, hh, cut = 0.05) => (p) => { const x = Math.abs(p[0] - cx), y = p[1] - cy, b = Math.max(x - hw, Math.abs(y) - hh), c = (x - hw + (y - hh) + cut) * 0.7071; return Math.max(b, c); };
export { clamp };
