// Heads, hands and boots: the parts of a figure that are modelled directly rather than draped.
import { clamp, lerp, sstep, noise3 } from './geo.mjs';
import { add, at, cap, ell, grad, mix3, put, rbox, strap, surface, union, segDist } from './figure.mjs';

export const mat = (c, rough = 0.95, kind = 0, pat = 0, metal = 0) => ({ c: [...c, pat], rough, metal, kind });
const C = [0, 1.683, 0]; // eye line, centre of the skull
const EYE = [0.0315, 0, 0.0655], BALL = 0.0123;
const mixc = (a, b, t) => a.map((v, i) => lerp(v, b[i], clamp(t)));

/**
 * f: { skin, hair, beard: 0 none | 1 stubble | 2 full, moustache, jaw, nose, brow, squint, age }.
 * Multipliers are around 1, so four settings give four recognisably different men.
 */
export function head(g, f, lods, cover = () => false) {
  const j = f.jaw ?? 1, no = f.nose ?? 1, br = f.brow ?? 1, sq = f.squint ?? 0.5, both = (fn) => [fn(1), fn(-1)], L = (x, y, z) => add(C, [x, y, z]);
  const up = 0.0045 - sq * 0.0022, dn = 0.0052 - sq * 0.0012;
  const shapes = [
    ell(L(0, 0.034, -0.014), [0.0745, 0.074, 0.0935], { k: 0.02 }), ell(L(0, 0.036, 0.026), [0.061, 0.05, 0.057], { k: 0.022 }),
    ell(L(0, -0.034, 0.018), [0.057, 0.072, 0.06], { k: 0.022 }), ell(L(0, -0.005, -0.05), [0.062, 0.075, 0.05], { k: 0.02 }),
    ...both((s) => cap(L(0.05 * s * j, -0.058, 0.004), L(0.014 * s, -0.104, 0.066), 0.0165, 0.0125, { k: 0.02 })), ell(L(0, -0.1, 0.0725), [0.0205 * j, 0.0155, 0.0155], { k: 0.012 }),
    ...both((s) => ell(L(0.0435 * s, -0.024, 0.0475), [0.0205, 0.0155, 0.0195], { k: 0.026 })),
    ...both((s) => cap(L(0.013 * s, 0.0145, 0.0795), L(0.046 * s, 0.0165, 0.061), 0.0085 * br, 0.0075 * br, { k: 0.011 })),
    ell(L(0, -0.062, 0.0655), [0.029, 0.023, 0.0235], { k: 0.015 }), ell(L(0, -0.034, 0.05), [0.044, 0.028, 0.032], { k: 0.02 }),
    ...both((s) => ell(L(EYE[0] * s, EYE[1] - 0.001, EYE[2] + 0.024), [0.0175, 0.0125, 0.019], { cut: true, k: 0.011 })),
    // Lids: slightly larger balls, open across the middle
    ...both((s) => ({ k: 0.0022, late: 1, lo: L(EYE[0] * s - 0.02, -0.02, 0.04), hi: L(EYE[0] * s + 0.02, 0.02, 0.09), lid: 1, f(p) { const x = p[0] - C[0] - EYE[0] * s, y = p[1] - C[1] - EYE[1], z = p[2] - C[2] - EYE[2], d = Math.hypot(x, y, z) - BALL - 0.0017, u = up - 26 * x * x + 0.05 * x * s; return Math.max(d, u - y); } })),
    ...both((s) => ({ k: 0.0022, late: 1, lo: L(EYE[0] * s - 0.02, -0.02, 0.04), hi: L(EYE[0] * s + 0.02, 0.02, 0.09), lid: 1, f(p) { const x = p[0] - C[0] - EYE[0] * s, y = p[1] - C[1] - EYE[1], z = p[2] - C[2] - EYE[2], d = Math.hypot(x, y, z) - BALL - 0.0013, u = -dn + 20 * x * x; return Math.max(d, y - u); } })),
    // Nose: bridge, ball, wings, nostrils
    cap(L(0, 0.006, 0.0815), L(0, -0.03, 0.0985 * (0.94 + 0.06 * no)), 0.0078, 0.0094, { k: 0.012 }), ...both((s) => ell(L(0.0085 * s, -0.026, 0.083), [0.0085, 0.013, 0.01], { k: 0.01 })), ell(L(0, -0.0345, 0.1 * (0.94 + 0.06 * no)), [0.0112, 0.0092, 0.0105 * no], { k: 0.007 }),
    ...both((s) => ell(L(0.0118 * s, -0.0378, 0.0905), [0.0066, 0.0066, 0.0098], { k: 0.005 })), ...both((s) => ell(L(0.0062 * s, -0.0445, 0.0965), [0.0031, 0.004, 0.0055], { cut: true, k: 0.0025 })),
    // Lips and the lines around the mouth
    ...both((s) => cap(L(0.0235 * s, -0.0665, 0.0795), L(0.0045 * s, -0.0622, 0.0893), 0.0028, 0.0044, { k: 0.006, lip: 1 })), cap(L(-0.014, -0.0735, 0.0845), L(0.014, -0.0735, 0.0845), 0.0052, 0.0052, { k: 0.005, lip: 1 }), ell(L(0, -0.0735, 0.087), [0.013, 0.0048, 0.0045], { k: 0.004, lip: 1 }),
    ...both((s) => cap(L(0.026 * s, -0.068, 0.0815), L(0, -0.0676, 0.0955), 0.0013, 0.0013, { cut: true, k: 0.0028 })),
    ...both((s) => cap(L(0.0175 * s, -0.04, 0.093), L(0.031 * s, -0.07, 0.078), 0.0018, 0.0022, { cut: true, k: 0.0075 })), cap(L(-0.012, -0.086, 0.0885), L(0.012, -0.086, 0.0885), 0.004, 0.004, { cut: true, k: 0.008 }),
    ...both((s) => ell(L(0.075 * s, 0.022, 0.05), [0.012, 0.022, 0.018], { cut: true, k: 0.014 })), ...both((s) => ell(L(0.066 * s, -0.056, 0.056), [0.01, 0.018, 0.014], { cut: true, k: 0.014 })),
    // Ears
    ...both((s) => ell(L(0.077 * s, -0.012, -0.012), [0.007, 0.0285, 0.017], { k: 0.005, ear: 1, rot: [-0.16 * s, -0.2] })), ...both((s) => ell(L(0.0845 * s, -0.009, -0.006), [0.0055, 0.0175, 0.0095], { cut: true, k: 0.004, rot: [-0.16 * s, -0.2] })),
    // Neck: column, throat and the two long muscles
    cap(L(0, -0.225, -0.022), L(0, -0.07, -0.018), 0.057, 0.0545, { k: 0.018 }), ell(L(0, -0.143, 0.034), [0.009, 0.013, 0.01], { k: 0.012 }), ...both((s) => cap(L(0.02 * s, -0.215, 0.03), L(0.058 * s, -0.06, -0.02), 0.0095, 0.012, { k: 0.013 })),
  ];
  const beardAt = (p) => { const y = p[1] - C[1], z = p[2] - C[2], x = Math.abs(p[0]); const cheek = 0.006 * noise3(p[0] * 45, 3, p[2] * 45) + lerp(-0.052, -0.03, sstep(0.02, 0.07, x)), side = sstep(0.056, 0.066, x) * sstep(0.03, 0.0, z); return Math.max(sstep(0.008, -0.01, y - cheek), side * sstep(0.02, -0.01, y)) * sstep(-0.165, -0.128, y) * sstep(-0.035, -0.005, z); };
  const mouth = (p) => { const x = p[0], y = p[1] - C[1]; return 1 - sstep(0.9, 1.35, Math.hypot(x / 0.0265, (y + 0.068) / 0.0105)); };
  const tash = (p) => { const x = Math.abs(p[0]), y = p[1] - C[1], z = p[2] - C[2]; return sstep(0.075, 0.083, z) * sstep(0.034, 0.024, x) * sstep(-0.0665 - x * 0.3, -0.061 - x * 0.3, y) * sstep(-0.047, -0.053, y); };
  const strand = (p) => noise3(p[0] * 260, p[1] * 60, p[2] * 260) * 0.5 + noise3(p[0] * 110, p[1] * 34, p[2] * 110) * 0.5;
  const base = union(shapes), beard = f.beard ?? 0;
  const field = (p) => {
    let d = base(p); if (d > 0.03) return d;
    if (beard === 2) { const b = beardAt(p) * (1 - mouth(p)); if (b > 0) d -= b * (0.0075 + 0.005 * sstep(-0.07, -0.115, p[1] - C[1]) + 0.0015 * strand(p)); }
    if (f.moustache) d -= tash(p) * (0.0042 + 0.0012 * strand(p));
    const x = Math.abs(p[0]), y = p[1] - C[1], z = p[2] - C[2]; if (z > 0.04) d -= browAt(x, y) * (0.0016 + 0.0008 * strand(p));
    return d;
  };
  const browAt = f.fineBrow ? (x, y) => { const t = clamp((x - 0.01) / 0.043), mid = 0.0142 + 0.0058 * Math.sin(Math.min(1, t * 1.25) * 1.9) - 0.004 * sstep(0.7, 1, t), half = lerp(0.0036, 0.0012, t ** 1.4); return 0.8 * sstep(half + 0.0016, half - 0.001, Math.abs(y - mid)) * sstep(0.007, 0.018, x) * sstep(0.054, 0.046, x); } : (x, y) => sstep(0.0062, 0.0035, Math.abs(y - 0.0158 - 0.18 * (x - 0.012) * (x < 0.04 ? 1 : -0.6) + (x < 0.04 ? 0 : 0.0051))) * sstep(0.008, 0.014, x) * sstep(0.053, 0.045, x);
  const skin = f.skin, red = [skin[0] * 1.12, skin[1] * 0.72, skin[2] * 0.66], hair = f.hair ?? [0.022, 0.016, 0.012];
  g.part('head', lods, () => surface(g, field, 0.00215, L(-0.1, -0.215, -0.125), L(0.1, 0.12, 0.125), (p) => {
    const x = Math.abs(p[0]), y = p[1] - C[1], z = p[2] - C[2];
    let c = skin.map((v) => v * (1 + 0.1 * noise3(p[0] * 60, p[1] * 60, p[2] * 60)));
    // Blood near the surface: nose, cheeks, ears; thinner, darker skin round the eyes
    c = mixc(c, red, 0.55 * Math.exp(-(((x - 0.04) / 0.018) ** 2 + ((y + 0.028) / 0.016) ** 2)) + 0.6 * Math.exp(-((x / 0.014) ** 2 + ((y + 0.034) / 0.012) ** 2)) * sstep(0.08, 0.095, z) + 0.5 * sstep(0.072, 0.08, x));
    c = mixc(c, skin.map((v) => v * 0.55), 0.55 * Math.exp(-(((x - EYE[0]) / 0.017) ** 2 + ((y + 0.004) / 0.011) ** 2)) * sstep(0.04, 0.06, z));
    let rough = 0.52 - 0.1 * Math.exp(-((x / 0.02) ** 2)) * sstep(0.03, 0.08, z);
    const own = base.pick(p); if (own.lip && z > 0.07) c = mixc(c, [skin[0] * 0.78, skin[1] * 0.5, skin[2] * 0.5], 0.8);
    if (Math.abs(y + 0.0676) < 0.0016 && x < 0.023 && z > 0.075) c = c.map((v) => v * 0.3);
    if (own.lid && Math.abs(y) < 0.0075) c = mixc(c, [0.03, 0.02, 0.016], sstep(0.006, 0.002, Math.abs(y - (y > 0 ? up : -dn) + (y > 0 ? 26 : -20) * (x - EYE[0]) ** 2)) * 0.8);
    let h = 0; if (beard === 2) h = beardAt(p) * (1 - mouth(p)) * 1.25; else if (beard === 1) h = beardAt(p) * (1 - mouth(p)) * (0.62 + 0.45 * strand(p));
    if (f.moustache) h = Math.max(h, tash(p) * 1.3); if (z > 0.04) h = Math.max(h, browAt(x, y) * (1 + 0.35 * strand(p)));
    // Hairline, sideburns and nape
    if (beard !== 0 || f.hair) h = Math.max(h, sstep(0.05, 0.062, y + 0.55 * Math.max(0, 0.03 - z)) * 1.2, x > 0.06 ? sstep(0.018, 0.006, z) * sstep(-0.035, -0.02, y) * 0.95 * sstep(0.074, 0.069, x + (z < -0.03 ? -0.01 : 0)) : 0, sstep(-0.045, -0.06, z) * sstep(-0.075, -0.05, y));
    if (own.ear) h = 0;
    c = mixc(c, hair.map((v) => v * (1 + 0.5 * strand(p))), h); rough = lerp(rough, 0.72, clamp(h));
    return mat(c, rough, 0.75);
  }));
  // Eyeballs: rings of colour from pupil to white, turned very slightly outward
  g.part('head', [900, 260, 0], () => { for (const s of [1, -1]) g.at(C[0] + EYE[0] * s, C[1] + EYE[1], C[2] + EYE[2], 0, -Math.PI / 2 + 0.035 * s, 0, () => {
    const ring = [[0, 0.004], [0.0023, 0.004], [0.0025, 1], [0.0052, 0.75], [0.0058, 0.2], [0.0063, 2], [0.009, 1.9], [0.0115, 1.5], [0.0123, 1.4]], seg = 20, V = ring.map(([r, t]) => { const a = Math.asin(Math.min(1, r / BALL)), c = t === 2 ? [0.42, 0.37, 0.32] : t > 1.2 ? [0.36, 0.28, 0.23] : (f.iris ?? [0.055, 0.026, 0.012]).map((v) => v * t); g.use(mat(c, 0.09, 1)); return Array.from({ length: seg + 1 }, (_, i) => { const q = (i / seg) * 6.2832, n = [Math.cos(a), Math.sin(a) * Math.cos(q), Math.sin(a) * Math.sin(q)]; return g.v(n.map((v) => v * BALL), n); }); });
    for (let i = 0; i < V.length - 1; i++) for (let k = 0; k < seg; k++) g.quad(V[i][k], V[i + 1][k], V[i + 1][k + 1], V[i][k + 1]);
  }); });
  return field;
}

/** Cloth wound round something: overlapping bands that follow `path(u, v)` with lengthwise creases. */
export function bands(g, list, m, seed = 0) {
  for (const [bi, b] of list.entries()) {
    const nu = b.nu ?? 100, nv = b.nv ?? 9;
    g.use(typeof m === 'function' ? m(bi) : m).sheet(nu, nv, (u, v) => {
      const a = u * 6.28318, t = v * 2 - 1, bulge = Math.sqrt(Math.max(0, 1 - t * t * 0.96)), cr = 0.0026 * (b.crease ?? 1) * (Math.sin(v * 13 + 2.4 * noise3(Math.sin(a) * 1.7 + seed, Math.cos(a) * 1.7, bi * 3.1) + bi) + 0.35 * Math.sin(v * 23 + a * 2 + bi * 2));
      const y = b.y + b.tilt * Math.cos(a - b.dir) + t * b.w * (1 + 0.16 * Math.sin(a * 2 + bi)), r = (b.r ?? 1) * 1, th = b.t * bulge + cr;
      return [C[0] + (b.cx ?? 0) + Math.sin(a) * (b.rx * r + th), C[1] + y, C[2] + (b.cz ?? 0) + Math.cos(a) * (b.rz * r + th)];
    }, false);
  }
}
export const HEAD = C;

/** Hand half closed round a grip: palm, knuckles, three-part fingers, thumb. `m` skin or glove. */
export function hand(g, side, m, lods, glove) {
  const s = side === 'L' ? 1 : -1, wr = at('hand' + side), d = [0.62 * s, -0.78, 0], o = [0.78 * s, 0.62, 0], fat = glove ? 1.1 : 1, P = (a, u, w) => add(add(add(wr, d, a), o, u), [0, 0, 1], w), Q = [];
  Q.push(cap(P(-0.05, 0, 0), P(0.012, 0, 0), 0.0285 * fat, 0.026 * fat, { k: 0.016 }));
  Q.push(cap(P(0.02, 0.002, 0.014), P(0.078, 0.004, 0.024), 0.0165, 0.0135, { k: 0.016 }), cap(P(0.02, 0.0, -0.012), P(0.072, 0.002, -0.026), 0.0165, 0.0125, { k: 0.016 }), cap(P(0.03, 0.003, 0), P(0.078, 0.005, 0), 0.0155, 0.0135, { k: 0.016 }));
  Q.push(ell(P(0.042, -0.014, 0.022), [0.017, 0.022, 0.015], { k: 0.012 }), ell(P(0.045, -0.013, -0.02), [0.014, 0.022, 0.012], { k: 0.012 }));
  const K = [];
  for (let i = 0; i < 4; i++) {
    const w = 0.0305 - i * 0.0198, short = [0.003, 0, 0.002, 0.011][i], r = (i === 3 ? 0.0088 : 0.0099) * fat, a = P(0.084 - short * 0.6, 0.006, w), b = P(0.121 - short, -0.008, w * 0.96), c = P(0.127 - short, -0.032, w * 0.92), e = P(0.108 - short * 0.6, -0.05, w * 0.9);
    Q.push(ell(P(0.083 - short * 0.6, 0.0125, w), [0.0095, 0.0085, 0.0085], { k: 0.006 }), cap(a, b, r, r * 0.95, { k: 0.0035 }), cap(b, c, r * 0.95, r * 0.88, { k: 0.003 }), cap(c, e, r * 0.88, r * 0.76, { k: 0.003 }));
    K.push(a, b, c);
  }
  const T = [P(0.022, -0.012, 0.024), P(0.056, -0.034, 0.041), P(0.083, -0.047, 0.0385), P(0.105, -0.053, 0.03)];
  Q.push(cap(T[0], T[1], 0.0155 * fat, 0.0125 * fat, { k: 0.012 }), cap(T[1], T[2], 0.0122 * fat, 0.0108 * fat, { k: 0.004 }), cap(T[2], T[3], 0.0108 * fat, 0.0085 * fat, { k: 0.004 }));
  const base = union(Q), field = (p) => { let v = base(p); if (v > 0.02) return v; for (const k of K) { const q = Math.hypot(p[0] - k[0], p[1] - k[1], p[2] - k[2]); if (q < 0.016) v += 0.0011 * Math.sin(q * 900) * (1 - q / 0.016); } return v; };
  const lo = [0, 1, 2].map((i) => Math.min(wr[i], P(0.14, -0.06, 0)[i], P(-0.05, 0.03, 0)[i]) - 0.055), hi = [0, 1, 2].map((i) => Math.max(wr[i], P(0.14, -0.06, 0)[i], P(0, 0.03, 0)[i]) + 0.055);
  g.part((p) => (segDist(p, wr, P(0.1, 0, 0))[1] > 0.02 ? 'hand' + side : 'wrist' + side), lods, () => surface(g, field, 0.0031, lo, hi, (p) => {
    let q = 1; for (const k of K) q = Math.min(q, Math.hypot(p[0] - k[0], p[1] - k[1], p[2] - k[2]));
    if (glove) return q < 0.012 && noise3(p[0] * 90, p[1] * 90, p[2] * 90) > -0.4 ? { ...m, c: [...m.c.slice(0, 3).map((v) => v * 0.7), 0] } : m;
    return { ...m, c: [...mixc(m.c.slice(0, 3).map((v) => v * (1 + 0.12 * noise3(p[0] * 70, p[1] * 70, p[2] * 70))), [m.c[0] * 0.9, m.c[1] * 0.62, m.c[2] * 0.58], sstep(0.013, 0.004, q) * 0.7), 0] };
  }));
}

/** Laced desert boot with a separate sole, toe cap and pull loop. */
export function boot(g, side, o, lods) {
  const s = side === 'L' ? 1 : -1, a = at('foot' + side), P = (x, y, z) => add(a, [x * s, y, z]);
  const upper = union([
    cap(P(0, 0.17, -0.012), P(0, 0.03, -0.01), 0.053, 0.0445, { k: 0.02 }), ell(P(0, -0.03, -0.022), [0.0385, 0.04, 0.046], { k: 0.02 }), cap(P(0, -0.004, 0.02), P(0.004, -0.034, 0.105), 0.041, 0.031, { k: 0.028 }),
    ell(P(0.004, -0.043, 0.125), [0.0445, 0.031, 0.062], { k: 0.022 }), ell(P(0.003, -0.04, 0.162), [0.036, 0.028, 0.03], { k: 0.014 }), cap(P(-0.018, 0.156, -0.018), P(0.018, 0.156, -0.018), 0.041, 0.041, { k: 0.012 }),
  ]);
  const outline = (p, grow = 0) => { const x = (p[0] - a[0]) * s, z = p[2] - a[2], fore = Math.hypot((x - 0.007) / 0.0475, (z - 0.118) / 0.08), heel = Math.hypot(x / 0.0405, (z + 0.02) / 0.05), waist = Math.max(Math.abs(x - 0.003) - 0.0335, Math.abs(z - 0.045) - 0.055); const u = Math.min((fore - 1) * 0.05, (heel - 1) * 0.042); const h = clamp(0.5 + (0.5 * (u - waist)) / 0.014); return lerp(u, waist, h) - 0.014 * h * (1 - h) - grow; };
  const y0 = a[1] - 0.085;
  const field = (p) => {
    const y = p[1] - y0, z = p[2] - a[2], u = upper(p) - 0.0015 * sstep(0.1, 0.112, z) * sstep(0.05, 0.03, y - 0.012); if (y > 0.075) return u;
    const arch = 0.006 * sstep(0.02, 0.04, z) * sstep(0.075, 0.055, z), lug = y < 0.009 ? 0.0035 * (Math.sin(z * 330) > 0.1 ? 0 : 1) : 0;
    const sole = Math.max(outline(p, 0.0015 + 0.002 * sstep(0.016, 0.02, y) * sstep(0.027, 0.023, y)) + lug, y - 0.026 - 0.004 * sstep(0.12, 0.2, z), 0.001 + arch - y);
    return Math.min(Math.max(u, 0.02 - y), sole);
  };
  const scuff = o.boot.c.slice(0, 3).map((v) => v * 1.5 + 0.03);
  g.part('boot' + side, lods, () => {
    surface(g, field, 0.0041, P(-0.075, -0.09, -0.1).map((v, i) => (i === 0 ? a[0] - 0.075 : v)), [a[0] + 0.075, a[1] + 0.21, a[2] + 0.215], (p) => {
      const y = p[1] - y0, z = p[2] - a[2]; if (y < 0.0275 + 0.004 * sstep(0.12, 0.2, z) && upper(p) > -0.004) return o.sole;
      const w = sstep(0.12, 0.18, z) * 0.6 + sstep(0.2, 0.7, noise3(p[0] * 40, p[1] * 40, p[2] * 40)) * 0.5; return { ...o.boot, c: [...mixc(o.boot.c.slice(0, 3), scuff, w), 0] };
    });
    // Tongue edge, eyelet stays and laces over the instep
    const top = (t) => { const y = lerp(0.135, -0.004, t), z0 = lerp(0.03, 0.062, t * t); let z = z0; for (let i = 0; i < 40; i++) { if (upper(P(0, y, z)) > 0) break; z += 0.002; } return [y, z]; };
    for (const e of [1, -1]) { const pts = Array.from({ length: 9 }, (_, i) => { const [y, z] = top(i / 8); let x = 0.017 * e, zz = z; for (let k = 0; k < 20 && upper(P(x, y, zz)) > 0; k++) zz -= 0.0012; return P(x, y, zz + 0.001); }); strap(g.use({ ...o.boot, c: [...o.boot.c.slice(0, 3).map((v) => v * 0.8), 0] }), pts, pts.map((p) => grad(upper, p)), 0.013, 0.003); }
    g.use(o.lace);
    for (let i = 0; i < 7; i++) { const [y1, z1] = top(i / 7.6), [y2, z2] = top((i + 0.8) / 7.6); for (const e of [1, -1]) g.tube([P(0.019 * e, y1, z1 - 0.004), P(0.006 * e, lerp(y1, y2, 0.35), lerp(z1, z2, 0.35) + 0.005), P(-0.006 * e, lerp(y1, y2, 0.65), lerp(z1, z2, 0.65) + 0.0055), P(-0.019 * e, y2, z2 - 0.004)], 0.0019, 5, { cap: false }); }
  });
}
export { mixc, mix3, rbox, put };
