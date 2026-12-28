// Bakes skinned people and weapons. Clothes are simulated over an anatomical body; heads, hands and boots are sculpted.
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { compact } from './lib/write.mjs';
import { Geo, MAT, sd, noise3, sstep, bakeAO } from './lib/geo.mjs';
import { Body, add, at, cap, ell, grad, rbox, strap, surface, union, weights } from './lib/figure.mjs';
import { BONE } from '../src/models/skeleton.ts';
import { HEAD, bands, boot, hand, head, mat } from './lib/head.mjs';
import { anatomy, belt, harness, mount, onto, plate, pouch, shell, shirt, trousers } from './lib/clothes.mjs';

const OUT = new URL('../public/assets/models/', import.meta.url).pathname;
const cloth = (c, pat = 0, rough = 0.95) => mat(c, rough, 0, pat), webbing = (c) => mat(c, 0.9, 0.25), hard = (c, rough = 0.6, metal = 0) => mat(c, rough, 0.5, 0, metal);
const DARK = hard([0.03, 0.028, 0.026], 0.6, 0.1), STEEL = hard([0.2, 0.18, 0.16], 0.45, 0.6);
const oldPouch = (g, x, y, z, w, h, d, m, ry = 0) => g.at(x, y, z, 0, ry, 0, () => pouch(g, m, w, h, d));

// ---------------------------------------------------------------- Wren
function wren() {
  const CAM = 1; // pattern mask: the shader paints multicam where this is 1
  const camo = cloth([0.21, 0.18, 0.11], CAM), web = webbing([0.1, 0.086, 0.052]), glove = mat([0.125, 0.1, 0.066], 0.82, 0.5);
  const g = new Body(), body = anatomy(1), kit = { boot: mat([0.27, 0.185, 0.115], 0.82, 0.5), sole: mat([0.06, 0.05, 0.04], 0.9, 0.5), lace: webbing([0.16, 0.12, 0.08]) };
  const legs = trousers(g, body, { m: camo, loose: 0.013, pockets: true, seed: 5 }, [17000, 3200]);
  const sleeves = shirt(g, body, legs, { m: camo, loose: 0.011, hem: 0.955, cuff: 0.97, seed: 2 }, [13000, 2400]);
  for (const L of ['L', 'R']) { hand(g, L, glove, [3600, 500], true); boot(g, L, kit, [5200, 700]); }
  head(g, { skin: [0.27, 0.15, 0.095], jaw: 0.94, nose: 0.94, brow: 0.8, fineBrow: true, squint: 0.8, hair: [0.03, 0.018, 0.012], iris: [0.05, 0.05, 0.03] }, [16000]);
  // Hood and shoulder cape that carry the camouflage. The hood stands open round the eyes and has a small peak.
  const H = HEAD, ang = (p) => Math.atan2(p[0], -p[2] - 0.02);
  const hood = union([
    ell(add(H, [0, 0.02, -0.018]), [0.099, 0.111, 0.114], { k: 0.03 }), ell(add(H, [0, 0.062, 0.05]), [0.066, 0.03, 0.056], { k: 0.022 }), cap([0, 1.47, -0.03], [0, 1.6, -0.022], 0.116, 0.09, { k: 0.045, sq: 0.9 }),
    cap([-0.165, 1.446, -0.022], [0.165, 1.446, -0.022], 0.083, 0.083, { k: 0.05 }), ell([0, 1.37, -0.1], [0.178, 0.13, 0.1], { k: 0.05 }), ell(add(H, [0, -0.022, 0.1]), [0.068, 0.07, 0.078], { cut: true, k: 0.012 }),
  ]);
  const hoodF = (p) => {
    const d = hood(p); if (d > 0.04) return d; const y = p[1], a = ang(p), n = noise3(p[0] * 11, y * 8, p[2] * 11), low = sstep(1.68, 1.56, y);
    // Cloth hangs in upright folds from the crown and gathers round the neck.
    return d - (0.0024 + 0.0052 * low * sstep(1.4, 1.47, y)) * Math.sin(a * (y > 1.56 ? 9 : 14) + 4.2 * n) - 0.0045 * low * sstep(1.5, 1.56, y) * Math.sin(y * 150 + 3.2 * n + Math.sin(a * 2)) - 0.0022 * noise3(p[0] * 34, y * 34, p[2] * 34);
  };
  // Near the spine the cape stays with the chest, so that a raised arm does not pull it open.
  const capeW = (p) => { if (p[1] > 1.56) return weights(p, 'head'); const [J, W] = weights(p, 'shoulders'), k = sstep(0.09, 0.2, Math.abs(p[0])), chest = BONE.chest, w = J.map((j, i) => (j === chest || j === BONE.neck ? W[i] : W[i] * k)); let at0 = J.findIndex((j, i) => j === chest && W[i] > 0); if (at0 < 0) { at0 = 3; J[3] = chest; w[3] = 0; } w[at0] += 1 - w.reduce((a, b) => a + b, 0); return [J, w]; };
  g.part(capeW, [11000], () => surface(g, hoodF, 0.0066, [-0.3, 1.2, -0.25], [0.3, 1.84, 0.16], () => cloth([0.165, 0.18, 0.11], CAM)));
  // Desert scarf wound over nose and neck. Pattern mask .3: the shader weaves a checked cloth there.
  const wound = union([ell(add(H, [0, -0.045, 0.02]), [0.074, 0.062, 0.084], { k: 0.026 }), ell(add(H, [0, -0.042, 0.082]), [0.03, 0.03, 0.034], { k: 0.026 }), ell(add(H, [0, -0.09, 0.052]), [0.047, 0.036, 0.047], { k: 0.024 }), cap(add(H, [0, -0.2, -0.004]), add(H, [0, -0.11, 0.002]), 0.092, 0.075, { k: 0.03 })]);
  const rim = (p) => { const x = Math.abs(p[0]); return H[1] - 0.0135 - 0.16 * Math.max(0, x - 0.012) + 0.0022 * noise3(p[0] * 60, 2, 1); };
  const scarfF = (p) => {
    const d = wound(p); if (d > 0.03) return d; const y = p[1] - H[1], a = Math.atan2(p[0], p[2]), n = noise3(p[0] * 15, y * 15, p[2] * 15), neck = sstep(-0.095, -0.13, y);
    const lay = y + 0.03 * Math.abs(a) * (1 - neck) + 0.012 * Math.sin(a + 1), q = Math.sin(lay * 235 + 2.6 * n) * 0.6 + Math.sin(lay * 118 - 1.9 * n + 1) * 0.7, e = p[1] - rim(p);
    return Math.max(d - (0.0017 + 0.0042 * neck) * q - 0.0022 * Math.exp(-(((e + 0.005) / 0.0042) ** 2)), e);
  };
  g.part((p) => (p[1] > 1.585 ? 'head' : 'scarf'), [11000], () => surface(g, scarfF, 0.0036, add(H, [-0.125, -0.245, -0.12]), add(H, [0.125, 0.0, 0.14]), () => cloth([0.27, 0.21, 0.135], 0.3)));
  const top = (p) => Math.min(body(p) - 0.014, legs(p));
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) { // knee pads with straps, which bend with the trousers
    const k = at('shin' + L); g.part('leg' + L, [2200], () => { surface(g, union([ell(add(k, [0, 0.01, 0.04]), [0.06, 0.084, 0.05], { k: 0.008 }), ell(add(k, [0, 0.026, 0.064]), [0.04, 0.034, 0.032], { k: 0.012 }), ell(add(k, [0, -0.03, 0.058]), [0.034, 0.02, 0.03], { k: 0.01 })]), 0.0042, add(k, [-0.08, -0.09, -0.01]), add(k, [0.08, 0.11, 0.12]), () => mat([0.1, 0.085, 0.052], 0.75, 0.5)); for (const y of [0.045, -0.03]) { const P = Array.from({ length: 21 }, (_, i) => { const a = -2.6 + (i / 20) * 5.2 + 3.1416; return add(k, [Math.sin(a) * 0.083, y, Math.cos(a) * 0.083]); }); strap(g.use(web), P, P.map((p) => [p[0] - k[0], 0, p[2] - k[2]]), 0.022, 0.003); } });
    void s;
  }
  // Belt kit
  g.part('hips', [3600, 500], () => {
    belt(g.use(web), top, 1.02, 0, 6.2832, 0.05, 0.004, 0.006, 56);
    for (const [a, w, h, d] of [[2.55, 0.1, 0.13, 0.06], [3.14, 0.12, 0.11, 0.07], [3.72, 0.095, 0.13, 0.06], [2.0, 0.075, 0.14, 0.05], [4.3, 0.08, 0.12, 0.055], [1.45, 0.06, 0.15, 0.045]]) mount(g, top, a, 1.0, 0.008, () => pouch(g, web, w, h, d));
    mount(g, top, 0, 1.02, 0.012, () => g.use(DARK).box(0.055, 0.042, 0.01, 0.004));
  });
  // Drop holster and dump pouch
  g.part('thighR', [900, 160], () => { g.use(web).at(-0.2, 0.79, 0.01, 0.05, 0, 0.06, () => { g.box(0.045, 0.2, 0.1, 0.012); g.use(DARK).at(0, 0.12, -0.025, -0.35, 0, 0, () => g.box(0.026, 0.09, 0.045, 0.008)); }); g.use(web).sheet(24, 2, (u, v) => { const a = u * 6.2832; return [-0.103 + Math.sin(a) * 0.104, 0.755 + v * 0.03, Math.cos(a) * 0.104]; }, false); });
  // Soft low pack, lid roll, radio with whip antenna
  const K = [0, 1.232, -0.176], bag = union([
    rbox(K, [0.132, 0.155, 0.058], 0.045), rbox(add(K, [0, -0.05, -0.062]), [0.098, 0.082, 0.034], 0.026, { k: 0.012 }), rbox(add(K, [0, 0.14, -0.006]), [0.139, 0.038, 0.068], 0.032, { k: 0.007 }),
    ...[1, -1].map((s) => rbox(add(K, [0.146 * s, -0.055, 0.004]), [0.03, 0.08, 0.04], 0.022, { k: 0.01 })),
  ]), packF = (p) => { const d = bag(p); if (d > 0.04) return d; const x = Math.abs(p[0]) - 0.07, y = p[1] - K[1], n = noise3(p[0] * 14, y * 14, p[2] * 14); return d + 0.006 * Math.exp(-((x / 0.017) ** 2)) - 0.0042 * n - 0.0022 * Math.sin(y * 120 + 4 * n + p[0] * 30) * Math.exp(-((x / 0.05) ** 2)) - 0.0014 * noise3(p[0] * 42, y * 42, p[2] * 42); };
  g.part('chest', [9000], () => {
    surface(g, packF, 0.0056, add(K, [-0.2, -0.19, -0.13]), add(K, [0.2, 0.21, 0.09]), () => cloth([0.18, 0.185, 0.11], CAM));
    for (const s of [1, -1]) { harness(g.use(web), packF, [[0.07 * s, 1.41, -0.12], [0.07 * s, 1.4, -0.24], [0.07 * s, 1.24, -0.28], [0.07 * s, 1.085, -0.23]], 0.024, 0.002, 0.003, 12); const b = [0.07 * s, 1.325, -0.246]; g.use(DARK).at(...b, 0.05, 0, 0, () => { g.box(0.034, 0.03, 0.009, 0.003); g.at(0, 0.014, 0.0, 0, 0, 0, () => g.box(0.03, 0.007, 0.013, 0.002)); }); }
    for (const y of [1.15, 1.185, 1.22]) harness(g.use(web), packF, [[-0.09, y, -0.27], [0, y, -0.28], [0.09, y, -0.27]], 0.02, 0.0012, 0.0024, 8);
    g.use(web).tube([[-0.035, 1.405, -0.17], [-0.03, 1.435, -0.172], [0.03, 1.435, -0.172], [0.035, 1.405, -0.17]], 0.006, 8);
  });
  g.part('chest', [5200], () => {
    g.use(cloth([0.16, 0.14, 0.085], 0.8)).at(0, 1.055, -0.185, 0, 0, 0, () => g.lathe([[-0.17, 0.01], [-0.17, 0.055], [-0.155, 0.064], [0.155, 0.064], [0.17, 0.055], [0.17, 0.01]], 22, { mod: (x, a, r) => r * (1 + 0.05 * Math.sin(a * 3 + x * 20)) }));
    g.use(DARK).at(0.115, 1.42, -0.15, 0, 0, 0, () => g.box(0.055, 0.17, 0.035, 0.008));
    g.tube([[0.125, 1.5, -0.15], [0.13, 1.62, -0.152], [0.145, 1.8, -0.17], [0.185, 2.0, -0.2]], (t) => 0.0042 - t * 0.0018, 6);
    for (const s of [1, -1]) harness(g.use(web), top, [[0.085 * s, 1.36, -0.14], [0.09 * s, 1.5, -0.03], [0.09 * s, 1.36, 0.13], [0.12 * s, 1.2, 0.12]], 0.042, 0.006, 0.007);
    for (const a of [-0.55, 0, 0.55]) mount(g, top, a, 1.2, 0.006, () => pouch(g, web, 0.072, 0.13, 0.036));
  });
  bakeAO(compact(g, 1.5), { rays: 32, dist: 0.3, power: 1.1 });

  // Ghillie: tufts of jute and torn burlap knotted to hood, shoulders, upper arms and pack. Each card is one tuft; the shader splits it into threads.
  // Colour alpha = place across the card. Misc = seed of the card, how loose its threads are, occlusion, and place along it, which is also how freely it swings.
  const dyes = [[0.2, 0.15, 0.08], [0.115, 0.1, 0.05], [0.27, 0.205, 0.115], [0.075, 0.064, 0.036], [0.12, 0.116, 0.058], [0.32, 0.25, 0.15], [0.16, 0.115, 0.066]];
  let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, spread = () => rnd() - 0.5;
  const skinF = (p) => Math.min(hoodF(p), packF(p), top(p)), G = new Geo(), spots = []; G.J = []; G.W = [];
  const collect = (m, group, use, share) => { for (let i = 0; i < m.count; i++) { const p = m.P.slice(i * 3, i * 3 + 3), n = m.N.slice(i * 3, i * 3 + 3), k = use(p, n); if (k > 0 && rnd() < k * share) spots.push([p, n, group]); } };
  const net = surface(new Geo(), hoodF, 0.016, [-0.4, 1.1, -0.3], [0.4, 1.9, 0.2], () => camo), sack = surface(new Geo(), packF, 0.016, add(K, [-0.2, -0.19, -0.13]), add(K, [0.2, 0.21, 0.09]), () => camo);
  // The face stays clear, and the chest nearly so, where the rifle goes.
  collect(net, 'hood', (p, n) => { const y = p[1] - H[1]; if (n[1] < -0.45 || skinF(p) < -0.004) return 0; if (y > -0.14 && p[2] > 0.028 && Math.abs(p[0]) < 0.085 && y < 0.082) return 0; if (y < -0.1 && p[2] > 0.035) return 0.25; return y > -0.08 ? 0.8 : 1; }, 0.72);
  collect(sack, 'chest', (p, n) => (n[2] > 0.3 || skinF(p) < -0.004 ? 0 : p[1] > 1.33 ? 0.7 : 0.14), 0.6);
  collect(sleeves, 'shirt', (p, n) => { const x = Math.abs(p[0]); return x > 0.21 && x < 0.36 && p[1] > 1.2 && n[1] - n[2] * 0.6 > -0.1 ? (0.36 - x) * 3 : 0; }, 0.12);
  for (const [p0, n0, kind] of spots) {
    const high = kind === 'hood' && p0[1] > 1.6, [J, W] = kind === 'hood' ? capeW(p0) : weights(p0, kind), loose = rnd() < 0.68 ? 0.65 + rnd() * 0.35 : rnd() * 0.25;
    const len = (high ? 0.07 : kind === 'hood' ? 0.12 : 0.08) + rnd() * rnd() * (high ? 0.1 : 0.17), w = loose > 0.5 ? 0.005 + rnd() * 0.0075 : 0.004 + rnd() * 0.005, seg = 6, b = G.count, id = rnd(), dye = dyes[Math.floor(rnd() * dyes.length)].map((v) => v * (0.8 + rnd() * 0.45)), lift = 0.003 + rnd() * 0.012;
    let p = add(p0, n0, 0.002), run = [spread() * 0.9, -0.55, spread() * 0.9]; const curl = [spread() * 0.5, 0, spread() * 0.5], twist = spread() * 1.5;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, n = grad(skinF, p, 0.006); if (i) {
        // Falls, slides along whatever lies below, and springs out a little on the way.
        run = run.map((v, k) => v * 0.55 + (k === 1 ? -0.62 : 0) + curl[k] * 0.35); const into = run[0] * n[0] + run[1] * n[1] + run[2] * n[2]; if (into < 0) run = run.map((v, k) => v - n[k] * into); const l = Math.hypot(...run) || 1; run = run.map((v) => v / l); p = add(p, run, len / seg);
        const room = lift * Math.sin(Math.min(1, t * 1.7) * 1.57) + 0.003; for (let k = 0; k < 4; k++) { const d = skinF(p); if (d >= room) break; p = add(p, grad(skinF, p, 0.006), room - d); }
      }
      const side = [run[1] * n[2] - run[2] * n[1], run[2] * n[0] - run[0] * n[2], run[0] * n[1] - run[1] * n[0]], sl = Math.hypot(...side) || 1, a = twist * t, half = w * (i ? 1 + loose * 0.55 * t : 0.45), out = [n[0], n[1] + 0.35, n[2]], ol = Math.hypot(...out);
      for (const u of [0, 1]) { const e = (u * 2 - 1) * half; G.mat = { c: [...dye, u], rough: id, metal: loose }; G.v(p.map((v, k) => v + ((side[k] / sl) * Math.cos(a) + n[k] * Math.sin(a)) * e), out.map((v) => v / ol), t); G.M[G.M.length - 2] = 0.42 + 0.58 * sstep(0, 0.6, t) * (0.75 + 0.25 * Math.min(1, lift * 90)); G.J.push(...J); G.W.push(...W); }
      if (i) { const k = b + i * 2; G.quad(k - 2, k, k + 1, k - 1); }
    }
  }
  console.log(`${spots.length} tufts`);
  return { body: g, strips: G };
}

// ---------------------------------------------------------------- Column fighters
const FIGHTERS = {
  // Bearded, wound head cloth, long tunic, chest rig
  a: { build: 1.0, shirt: cloth([0.2, 0.165, 0.115]), pants: cloth([0.12, 0.1, 0.075]), vest: webbing([0.085, 0.085, 0.05]), boot: mat([0.15, 0.095, 0.058], 0.75, 0.5), hem: 0.7, cuff: 0.94, loose: 0.02,
    face: { skin: [0.25, 0.135, 0.08], hair: [0.02, 0.015, 0.012], beard: 2, moustache: true, nose: 1.15, brow: 1.1, squint: 0.7 } },
  // Face wrapped to the eyes, goggles pushed up, rolled sleeves, pack
  b: { build: 0.96, shirt: cloth([0.075, 0.09, 0.105]), pants: cloth([0.15, 0.125, 0.085]), vest: webbing([0.13, 0.1, 0.062]), boot: mat([0.05, 0.043, 0.037], 0.7, 0.5), hem: 0.9, cuff: 0.3, loose: 0.013,
    face: { skin: [0.17, 0.088, 0.052], hair: [0.015, 0.012, 0.01], beard: 1, nose: 0.95, squint: 0.5 } },
  // Field cap, stubble, neck scarf, plate carrier over a camouflage shirt
  c: { build: 1.1, shirt: cloth([0.21, 0.18, 0.12], 1), pants: cloth([0.17, 0.14, 0.095]), vest: webbing([0.115, 0.095, 0.06]), boot: mat([0.2, 0.135, 0.08], 0.8, 0.5), hem: 0.93, cuff: 0.95, loose: 0.013,
    face: { skin: [0.3, 0.17, 0.11], hair: [0.05, 0.03, 0.018], beard: 1, jaw: 1.12, nose: 1.02, brow: 1.2, squint: 0.8, iris: [0.05, 0.06, 0.05] } },
  // Old steel helmet, moustache, flak vest, camouflage trousers
  d: { build: 1.03, shirt: cloth([0.15, 0.122, 0.088]), pants: cloth([0.18, 0.165, 0.105], 1), vest: webbing([0.075, 0.078, 0.048]), boot: mat([0.06, 0.05, 0.042], 0.7, 0.5), hem: 0.9, cuff: 0.95, loose: 0.015,
    face: { skin: [0.22, 0.118, 0.07], hair: [0.024, 0.018, 0.014], beard: 1, moustache: true, jaw: 0.97, nose: 1.1, squint: 0.55 } },
};
const LOD = (a, b, c) => [a, b, c];
/** Clothed body without headgear or kit, shared by fighters and hostages. */
function dress(id, F, glove = null, pockets = false) {
  const g = new Body(), body = anatomy(F.build), sole = mat([0.055, 0.045, 0.037], 0.9, 0.5), skin = mat(F.face.skin, 0.55, 0.75), seed = id.charCodeAt(0);
  const legs = trousers(g, body, { m: F.pants, loose: F.hem < 0.8 ? 0.022 : 0.015, pockets, seed: 3 + seed }, LOD(9500, 1900, 420));
  shirt(g, body, legs, { m: F.shirt, loose: F.loose, hem: F.hem, cuff: F.cuff, band: !!F.collar, flare: 0.05, seed, outer: F.vest && ((p) => (p[1] > 1.06 && p[1] < 1.44 && Math.abs(p[0]) < 0.17 ? F.loose + 0.001 : 1)) }, LOD(9500, 1900, 420));
  // Undershirt, seen between the open collar and the scarf
  g.part('shirt', LOD(900, 200, 40), () => surface(g, (p) => Math.max(body(p) + 0.005, 1.42 - p[1], p[1] - 1.55, Math.abs(p[0]) - 0.125), 0.01, [-0.19, 1.35, -0.16], [0.19, 1.57, 0.14], () => ({ ...F.shirt, c: [...F.shirt.c.slice(0, 3).map((v) => v * 0.8), 0] })));
  for (const L of ['L', 'R']) {
    hand(g, L, glove ?? skin, LOD(2600, 420, 60), !!glove); boot(g, L, { boot: F.boot, sole, lace: webbing(F.boot.c.slice(0, 3).map((v) => v * 0.7)) }, LOD(2600, 420, 70));
    if (F.cuff < 0.9) { const s = L === 'L' ? 1 : -1, el = at('foreArm' + L), wr = at('hand' + L); g.part('wrist' + L, LOD(700, 160, 40), () => surface(g, union([cap(el, wr, 0.0415, 0.0275), ell(add(el, [0.035 * s, -0.045, 0]), [0.043, 0.058, 0.044])]), 0.006, [Math.min(el[0], wr[0]) - 0.06, wr[1] - 0.05, -0.08], [Math.max(el[0], wr[0]) + 0.06, el[1] + 0.05, 0.07], () => skin)); }
  }
  head(g, F.face, LOD(13000, 1100, 150));
  return { g, body, legs };
}

// ---------------------------------------------------------------- Hostages: aid workers, no kit at all
const HOSTAGES = {
  // Short dark hair, stubble, pale work shirt with rolled sleeves
  hostage_a: { build: 0.97, shirt: cloth([0.36, 0.41, 0.45]), pants: cloth([0.075, 0.08, 0.1]), boot: mat([0.13, 0.085, 0.055], 0.75, 0.5), hem: 0.9, cuff: 0.28, loose: 0.013, collar: true,
    face: { skin: [0.29, 0.165, 0.105], hair: [0.02, 0.014, 0.01], beard: 1, jaw: 0.98, nose: 1.0, brow: 0.95, squint: 0.3 } },
  // Woman in a long tunic and a pale headscarf
  hostage_b: { build: 0.88, shirt: cloth([0.33, 0.17, 0.14]), pants: cloth([0.12, 0.1, 0.085]), boot: mat([0.1, 0.07, 0.05], 0.75, 0.5), hem: 0.71, cuff: 0.94, loose: 0.016,
    face: { skin: [0.31, 0.18, 0.12], hair: [0.03, 0.018, 0.012], beard: 0, jaw: 0.86, nose: 0.88, brow: 0.7, squint: 0.2 } },
};
function hostage(id) {
  const { g } = dress(id.slice(-1), HOSTAGES[id]), H = HEAD;
  if (id === 'hostage_a') {
    // Cropped hair with some depth, cut away from the face and ears
    const hair = mat([0.022, 0.016, 0.012], 0.8, 0.75), f = union([ell(add(H, [0, 0.042, -0.016]), [0.0815, 0.0745, 0.1], { k: 0.012 }), ell(add(H, [0, -0.012, -0.056]), [0.068, 0.07, 0.056], { k: 0.02 }), ell(add(H, [0, -0.004, 0.1]), [0.11, 0.062, 0.066], { cut: true, k: 0.01 }), ell(add(H, [0, -0.045, 0.02]), [0.12, 0.062, 0.05], { cut: true, k: 0.012 })]);
    g.part('head', LOD(3600, 520, 90), () => surface(g, (p) => f(p) + 0.0034 * noise3(p[0] * 95, p[1] * 70, p[2] * 60) + 0.002 * noise3(p[0] * 210, p[1] * 120, p[2] * 120), 0.0042, add(H, [-0.11, -0.1, -0.13]), add(H, [0.11, 0.14, 0.12]), () => hair));
  } else {
    const wrap = cloth([0.46, 0.42, 0.34]), f = union([ell(add(H, [0, 0.026, -0.016]), [0.091, 0.1, 0.11], { k: 0.02 }), cap(add(H, [0, -0.17, -0.014]), add(H, [0, -0.06, -0.006]), 0.084, 0.078, { k: 0.03 }), ell(add(H, [0, -0.1, 0.03]), [0.07, 0.05, 0.062], { k: 0.025 }), ell(add(H, [0, -0.012, 0.1]), [0.056, 0.083, 0.072], { cut: true, k: 0.01 })]);
    g.part('head', LOD(5200, 800, 130), () => surface(g, (p) => { const y = p[1] - H[1], a = Math.atan2(p[0], p[2] - H[2]); return f(p) + 0.0026 * Math.sin((y + 0.1 * Math.abs(Math.sin(a * 0.5 + 0.5))) * 190 + 2.4 * noise3(p[0] * 13, y * 13, p[2] * 13)); }, 0.0046, add(H, [-0.12, -0.24, -0.15]), add(H, [0.12, 0.15, 0.13]), () => wrap));
    g.part('scarf', LOD(4400, 420, 80), () => { bands(g, [0, 1, 2].map((i) => ({ y: -0.215 + i * 0.034, tilt: (i % 2 ? 1 : -1) * 0.01, dir: 0.4 + i * 2, w: 0.028, t: 0.022, rx: 0.088 - i * 0.006, rz: 0.088 - i * 0.004, cz: -0.004, crease: 1.1 })), wrap, 5);
      g.use(wrap).sheet(10, 16, (u, v) => { const x = (u - 0.5) * (0.13 - 0.05 * v); return [x + 0.045 + 0.02 * v, 1.5 - v * 0.3, 0.085 + 0.04 * Math.sin(Math.min(1, v * 1.6) * 1.57) - Math.abs(x) * 0.25 + 0.006 * Math.sin(u * 14 + v * 2)]; }); });
  }
  return bakeAO(compact(g), { rays: 26, dist: 0.3, power: 1.1 });
}

function fighter(id) {
  const F = FIGHTERS[id], V = F.vest, armour = id === 'c' || id === 'd', { g, body, legs } = dress(id, F, id === 'd' ? mat([0.07, 0.062, 0.048], 0.8, 0.5) : null, armour);
  const torsoTop = (p) => body(p) - F.loose, field = (p) => Math.min(torsoTop(p), p[1] < 1.06 ? legs(p) : 1);
  headgear(id, g);

  // Belt, holster side and small kit
  g.part('hips', LOD(1500, 260, 40), () => {
    const by = 1.03, low = (p) => Math.min(torsoTop(p), legs(p)); belt(g.use(hard([0.1, 0.065, 0.04], 0.7)), low, by, 0, 6.2832, 0.044, 0.004, 0.005, 44); mount(g, low, 0, by, 0.01, () => g.use(STEEL).box(0.05, 0.04, 0.007, 0.003));
    mount(g, low, 1.9, 0.99, 0.008, () => pouch(g, V, 0.09, 0.12, 0.05)); mount(g, low, -2.2, 0.98, 0.008, () => { g.use(cloth([0.15, 0.13, 0.08])).at(0, 0, 0.035, 0, 0, Math.PI / 2, () => g.lathe([[-0.085, 0.01], [-0.085, 0.036], [-0.07, 0.042], [0.05, 0.042], [0.072, 0.02], [0.09, 0.018], [0.092, 0]], 16)); });
  });
  g.part('chest', LOD(6500, 900, 160), () => {
    if (!armour) { // chest rig and harness
      const w = id === 'a' ? 4 : 3, span = id === 'a' ? 0.46 : 0.62;
      shell(g, field, [-0.22, 1.09, -0.05], [0.22, 1.3, 0.24], 0.001, 0.011, (p) => Math.max(Math.abs(p[1] - 1.195) - 0.078, 0.02 - p[2]), V);
      for (let i = 0; i < w; i++) mount(g, field, (i - (w - 1) / 2) * span, 1.192, 0.009, () => pouch(g, V, id === 'a' ? 0.064 : 0.078, 0.15, 0.036, { mag: id === 'b' }));
      belt(g.use(V), field, 1.16, 1.15, 5.13, 0.03, 0.003, 0.004, 24);
      for (const s of [1, -1]) harness(g.use(V), field, [[0.09 * s, 1.26, 0.13], [0.085 * s, 1.4, 0.11], [0.085 * s, 1.5, -0.02], [0.05 * s, 1.36, -0.13], [-0.06 * s, 1.18, -0.12]], 0.036, 0.003, 0.0045);
      if (id === 'b') { g.use(cloth([0.12, 0.105, 0.07])).at(0, 1.275, -0.2, 0.05, 0, 0, () => { g.box(0.26, 0.31, 0.12, 0.045); g.at(0, -0.055, -0.068, 0, 0, 0, () => g.box(0.19, 0.14, 0.05, 0.022)); g.at(0, 0.12, -0.01, 0.12, 0, 0, () => g.box(0.27, 0.09, 0.14, 0.035)); for (const x of [-0.07, 0.07]) g.use(V).at(x, 0.02, -0.066, 0, 0, 0, () => g.box(0.022, 0.3, 0.012, 0.003)); }); }
      else { const c = webbing([0.12, 0.075, 0.042]); harness(g.use(c), field, [[-0.13, 1.44, 0.03], [-0.02, 1.33, 0.13], [0.13, 1.13, 0.1]], 0.046, 0.012, 0.007, 12); for (let i = 0; i < 9; i++) { const t = 0.12 + i * 0.09, p = [-0.13 + t * 0.26, 1.44 - t * 0.31, 0.14]; let q = p; for (let k = 0; k < 12; k++) { const d = field(q) - 0.021, G = grad(field, q, 0.008); q = q.map((v, n) => v - G[n] * d * 0.8); } g.use(hard([0.32, 0.2, 0.075], 0.4, 0.6)).at(q[0], q[1], q[2], 0, 0, -0.72, () => g.lathe([[-0.022, 0], [-0.022, 0.0052], [0.02, 0.0052], [0.026, 0.0045], [0.026, 0]], 8)); } }
    } else { // plates front and back, cummerbund, webbing rows
      const hh = id === 'c' ? 0.155 : 0.175, cy = id === 'c' ? 1.262 : 1.245, th = id === 'c' ? 0.03 : 0.024;
      for (const s of [1, -1]) { const P = plate(0, cy, 0.135, hh, 0.055); shell(g, field, s > 0 ? [-0.18, 1.04, 0.03] : [-0.18, 1.04, -0.26], s > 0 ? [0.18, 1.46, 0.27] : [0.18, 1.46, -0.03], 0.001, th, (p) => Math.max(P(p), 0.045 - p[2] * s), V); }
      shell(g, field, [-0.25, 1.05, -0.2], [0.25, 1.25, 0.2], 0.001, id === 'c' ? 0.012 : 0.018, (p) => Math.max(Math.abs(p[1] - 1.145) - 0.072, 0.1 - Math.abs(p[0]) * 1.0), V);
      for (const s of [1, -1]) harness(g.use(V), field, [[0.095 * s, 1.36, 0.14], [0.09 * s, 1.46, 0.07], [0.09 * s, 1.5, -0.02], [0.095 * s, 1.36, -0.14]], 0.056, 0.006, 0.013);
      const row = { ...V, c: [...V.c.slice(0, 3).map((v) => v * 0.82), 0] };
      for (let i = 0; i < 5; i++) { belt(g.use(row), field, 1.14 + i * 0.05, -0.72, 0.72, 0.024, th + 0.0005, 0.0025, 14); belt(g.use(row), field, 1.14 + i * 0.05, Math.PI - 0.72, Math.PI + 0.72, 0.024, th + 0.0005, 0.0025, 14); }
      for (let i = -1; i <= 1; i++) mount(g, field, i * 0.56, 1.165, th, () => pouch(g, V, 0.08, 0.15, 0.036, { mag: id === 'c' }));
      if (id === 'c') { mount(g, field, 0.22, 1.345, th, () => pouch(g, V, 0.12, 0.07, 0.022)); mount(g, field, -0.72, 1.33, th - 0.004, () => { g.use(DARK).at(0, 0, 0.02, 0, 0, 0, () => g.box(0.05, 0.11, 0.03, 0.007)); g.tube([[0.014, 0.05, 0.02], [0.015, 0.2, 0.014], [0.02, 0.33, 0]], 0.0032, 6); }); }
      else { mount(g, field, Math.PI, 1.2, th, () => g.use(V).at(0, 0, 0.045, 0, 0, 0, () => g.box(0.2, 0.2, 0.09, 0.03))); }
    }
    // Rifle sling across the back
    harness(g.use(webbing([0.07, 0.058, 0.04])), (p) => field(p) - (armour ? 0.026 : 0.013), [[0.1, 1.3, 0.14], [0.088, 1.46, 0.06], [0.085, 1.5, -0.03], [0.05, 1.42, -0.12], [-0.03, 1.28, -0.15], [-0.15, 1.12, -0.09], [-0.175, 1.035, -0.02]], 0.03, 0.004, 0.0035, 9);
  });
  return bakeAO(compact(g), { rays: 26, dist: 0.3, power: 1.1 });
}

function headgear(id, g) {
  const H = HEAD, wrap = { a: cloth([0.34, 0.3, 0.22]), b: cloth([0.2, 0.06, 0.042]), c: cloth([0.15, 0.13, 0.08]), d: cloth([0.12, 0.11, 0.07]) }[id];
  const ring = (n, y0, y1, o) => Array.from({ length: n }, (_, i) => { const t = n > 1 ? i / (n - 1) : 0; return { y: y0 + (y1 - y0) * t, tilt: (i % 2 ? 1 : -1) * (o.tilt ?? 0.01), dir: i * 2.1 + (o.dir ?? 0), w: o.w, t: o.t * (1 - 0.25 * t), rx: o.rx(t), rz: o.rz(t), cz: o.cz ?? -0.01, crease: o.crease ?? 1 }; });
  const neck = (n, y0, y1) => bands(g, ring(n, y0, y1, { w: 0.027, t: 0.021, tilt: 0.009, dir: 0.4, rx: (t) => 0.082 - 0.014 * t, rz: (t) => 0.082 - 0.01 * t, cz: -0.006, crease: 1.1 }), wrap, 5);
  if (id === 'a') {
    g.part('head', LOD(6500, 950, 150), () => {
      surface(g, union([ell(add(H, [0, 0.055, -0.014]), [0.086, 0.064, 0.102])]), 0.008, add(H, [-0.12, 0.02, -0.14]), add(H, [0.12, 0.14, 0.12]), () => wrap);
      bands(g, ring(7, 0.052, 0.108, { w: 0.021, t: 0.024, tilt: 0.015, rx: (t) => 0.079 - 0.03 * t * t, rz: (t) => 0.098 - 0.032 * t * t, cz: -0.012 }), wrap, 1);
      // Loose end hanging behind the shoulder
      g.use(wrap).sheet(10, 22, (u, v) => { const x = (u - 0.5) * 0.085 * (0.7 + 0.5 * v); return [H[0] + 0.03 + x, H[1] + 0.05 - v * 0.33, H[2] - 0.115 - 0.03 * Math.sin(v * 2.6) + 0.009 * Math.sin(u * 13 + v * 3)]; });
    });
    g.part('scarf', LOD(3000, 300, 60), () => neck(2, -0.2, -0.165));
  }
  if (id === 'b') {
    // Cloth drawn over the skull and across the nose; an opening is left for the eyes
    const f = union([ell(add(H, [0, 0.024, -0.014]), [0.0905, 0.1, 0.108], { k: 0.02 }), ell(add(H, [0, -0.048, 0.024]), [0.073, 0.066, 0.083], { k: 0.026 }), ell(add(H, [0, -0.045, 0.082]), [0.034, 0.03, 0.036], { k: 0.024 }), ell(add(H, [0, -0.09, 0.055]), [0.045, 0.034, 0.045], { k: 0.024 }), cap(add(H, [0, -0.17, -0.012]), add(H, [0, -0.06, -0.01]), 0.078, 0.07, { k: 0.03 }), ell(add(H, [0, 0.001, 0.105]), [0.056, 0.0145, 0.06], { cut: true, k: 0.006 })]);
    g.part('head', LOD(5200, 800, 130), () => { surface(g, (p) => { const y = p[1] - H[1], a = Math.atan2(p[0], p[2] - H[2]); return f(p) + 0.0026 * Math.sin((y + 0.16 * Math.abs(Math.sin(a * 0.5 + 0.5)) * 0.5) * 210 + 2.2 * noise3(p[0] * 13, y * 13, p[2] * 13)) * sstep(0.13, 0.03, y); }, 0.0046, add(H, [-0.115, -0.2, -0.15]), add(H, [0.115, 0.14, 0.14]), () => wrap); bands(g, [{ y: -0.047, tilt: 0.02, dir: 3.1, w: 0.024, t: 0.011, rx: 0.077, rz: 0.099, cz: 0.004 }, { y: 0.052, tilt: 0.016, dir: 2.7, w: 0.022, t: 0.009, rx: 0.086, rz: 0.106, cz: -0.012 }], wrap, 8); });
    g.part('scarf', LOD(4400, 420, 80), () => { neck(3, -0.215, -0.14); g.use(wrap).sheet(10, 14, (u, v) => { const x = (u - 0.5) * (0.17 - 0.13 * v); return [x + 0.02, 1.53 - v * 0.24, 0.074 + 0.052 * Math.sin(Math.min(1, v * 1.6) * 1.57) - Math.abs(x) * 0.25 + 0.006 * Math.sin(u * 14 + v * 2)]; }); });
    g.part('head', LOD(1300, 240, 40), () => { // goggles pushed up on the brow
      const top = (p) => f(p); belt(g.use(DARK), (p) => top(add(p, [0, 0, 0])), H[1] + 0.066, 0.75, 5.53, 0.026, 0.004, 0.004, 26);
      for (const s of [1, -1]) g.at(0.036 * s, H[1] + 0.064, H[2] + 0.088, -0.32, 0.36 * s, 0, () => { g.use(DARK).box(0.066, 0.044, 0.026, 0.012); g.use(mat([0.05, 0.022, 0.008], 0.07, 1)).at(0, 0, 0.0135, 0, 0, 0, () => g.box(0.054, 0.032, 0.005, 0.002)); }); });
  }
  if (id === 'c') {
    const cap2 = cloth([0.2, 0.17, 0.11], 1), crown = union([ell(add(H, [0, 0.052, -0.012]), [0.0845, 0.055, 0.103], { k: 0.012 }), cap(add(H, [0, 0.04, -0.012]), add(H, [0, 0.058, -0.018]), 0.0835, 0.076, { k: 0.015, sq: 1.16 })]);
    g.part('head', LOD(3400, 560, 110), () => {
      surface(g, (p) => Math.max(crown(p) + 0.0016 * noise3(p[0] * 30, p[1] * 30, p[2] * 30), H[1] + 0.036 - p[1]), 0.0052, add(H, [-0.11, 0.02, -0.14]), add(H, [0.11, 0.145, 0.115]), () => cap2);
      g.use(cap2).sheet(22, 9, (u, v) => { const a = (u - 0.5) * 2.1, r = v * 0.072 * Math.cos(a * 0.62); return [Math.sin(a) * (0.081 + r * 0.35), H[1] + 0.041 - 0.02 * v * v - 0.03 * (1 - Math.cos(a)) * (0.5 + v * 0.5), H[2] - 0.012 + Math.cos(a) * 0.096 + r]; });
      belt(g.use(DARK), crown, H[1] + 0.05, 0.9, 5.38, 0.016, 0.002, 0.003, 26); // headset band and ear cups
      for (const s of [1, -1]) g.use(DARK).at(0.088 * s, H[1] - 0.012, H[2] - 0.012, 0, 0, 0, () => g.box(0.03, 0.074, 0.056, 0.013)); g.tube([[0.09, H[1] - 0.03, H[2] + 0.01], [0.078, H[1] - 0.062, H[2] + 0.06], [0.034, H[1] - 0.07, H[2] + 0.099]], 0.0028, 6);
    });
    g.part('scarf', LOD(4200, 380, 70), () => neck(3, -0.212, -0.142));
  }
  if (id === 'd') {
    const out = union([ell(add(H, [0, 0.046, -0.014]), [0.114, 0.094, 0.132], { k: 0.02 })]), rim = (p) => H[1] + 0.03 - 0.026 * sstep(0.03, -0.05, p[2] - H[2]) - p[1], m = mat([0.12, 0.112, 0.068], 0.62, 0.5);
    g.part('head', LOD(3400, 560, 110), () => {
      surface(g, (p) => { const d = out(p), flare = 0.01 * sstep(0.03, 0, p[1] - H[1] - 0.03 + 0.026 * sstep(0.03, -0.05, p[2] - H[2])); return Math.max(d - flare, -(d + 0.016 - flare), rim(p)); }, 0.0048, add(H, [-0.14, -0.02, -0.165]), add(H, [0.14, 0.155, 0.14]), () => m);
      for (const s of [1, -1]) { const P = [[0.087, 0.03, 0.03], [0.079, -0.03, 0.022], [0.062, -0.08, 0.03], [0.0, -0.121, 0.066]].map(([x, y, z]) => add(H, [x * s, y, z])); strap(g.use(webbing([0.1, 0.09, 0.055])), P, P.map((p) => [p[0], p[1] < H[1] - 0.09 ? -0.1 : 0, 0.03]), 0.017, 0.003); }
      belt(g.use(webbing([0.07, 0.065, 0.04])), out, H[1] + 0.062, 0, 6.2832, 0.024, 0.002, 0.0035, 40);
    });
    g.part('scarf', LOD(3000, 320, 60), () => neck(2, -0.205, -0.165));
  }
}

// ---------------------------------------------------------------- Weapons: barrel along +Z, origin at the pistol grip
const GUN = { c: [0.05, 0.047, 0.043, 0.1], rough: 0.48, metal: 0.55 }, POLY = { c: [0.15, 0.12, 0.075, 0.5], rough: 0.8, metal: 0 };
function rifle() {
  const g = new Geo(), sc = new Geo(), z = (o, fn) => o.at(0, 0, 0, 0, -Math.PI / 2, 0, fn); // lathe axis X -> +Z
  z(g, () => g.at(0, 0.075, 0, 0, 0, 0, () => {
    g.use({ ...GUN, rough: 0.42 }).lathe([[0.2, 0.021], [0.26, 0.0205], [0.34, 0.0165], [0.86, 0.0125]], 26, { mod: (x, a, r) => (x > 0.3 && x < 0.8 && Math.cos(a * 6) > 0.35 ? r * 0.86 : r) });
    g.use(GUN).lathe([[0.86, 0.0125], [0.862, 0.021], [0.9, 0.022], [0.902, 0.013], [0.91, 0.013], [0.912, 0.022], [0.93, 0.022], [0.932, 0.013], [0.94, 0.013], [0.942, 0.022], [0.96, 0.022], [0.962, 0.013], [0.97, 0.013], [0.972, 0.022], [0.985, 0.0215], [0.985, 0.006], [0.95, 0.005]], 22, { wear: 0.7 });
  }));
  g.use(GUN).at(0, 0.076, 0.09, 0, 0, 0, () => g.box(0.042, 0.046, 0.26, 0.008));
  const plain = g.count; g.use({ c: [0.02, 0.019, 0.018, 1], rough: 0.8, metal: 0 }).at(0, 0.108, 0.13, 0, 0, 0, () => { g.box(0.022, 0.012, 0.36, 0.002); for (let i = 0; i < 28; i++) g.at(0, 0.008, -0.17 + i * 0.0125, 0, 0, 0, () => g.box(0.021, 0.005, 0.006, 0.001)); });
  const railEnd = g.count;
  g.use(POLY).at(0, 0.034, 0.12, 0, 0, 0, () => g.box(0.05, 0.05, 0.3, 0.012)); // chassis
  g.panel({ shape: sd.sub(sd.box(0.43, 0.055, 0.17, 0.036, 0.012), ...[0.31, 0.37, 0.43, 0.49, 0.55].map((c) => sd.box(c, 0.055, 0.021, 0.012, 0.01))), bounds: [0.25, 0.01, 0.61, 0.1], step: 0.007, thick: 0.05, bevel: 0.002, map: (a, b) => [0.025, b, a] , flip: true });
  g.use(MAT.dark).at(0, -0.048, -0.012, 0.32, 0, 0, () => { g.box(0.034, 0.11, 0.046, 0.013); }); // grip
  g.use(GUN).tube([[0, 0.008, 0.075], [0, -0.022, 0.07], [0, -0.03, 0.045], [0, -0.022, 0.018], [0, 0.006, 0.012]], 0.0035, 6).tube([[0, 0.008, 0.048], [0, -0.012, 0.05], [0, -0.02, 0.042]], 0.003, 6);
  g.at(0, -0.03, 0.135, -0.08, 0, 0, () => g.box(0.028, 0.11, 0.075, 0.005)); // magazine
  g.use(GUN).tube([[-0.02, 0.078, -0.015], [-0.045, 0.066, -0.02], [-0.068, 0.048, -0.022]], 0.0045, 8).at(-0.075, 0.042, -0.022, 0, 0, 0, () => g.lathe([[-0.014, 0], [-0.012, 0.008], [0, 0.0115], [0.012, 0.008], [0.014, 0]], 14));
  // Skeleton stock with cheek riser and recoil pad
  g.use(POLY).panel({ shape: sd.sub(sd.poly([[-0.05, 0.062], [-0.3, 0.07], [-0.3, -0.065], [-0.27, -0.065], [-0.17, 0.0], [-0.05, 0.022]]), sd.poly([[-0.15, 0.035], [-0.26, 0.04], [-0.26, -0.025], [-0.17, 0.02]])), bounds: [-0.32, -0.08, -0.03, 0.08], step: 0.008, thick: 0.036, bevel: 0.003, map: (a, b) => [0.018, b, a], flip: true });
  g.use(MAT.dark).at(0, 0.083, -0.17, 0, 0, 0, () => g.box(0.04, 0.026, 0.15, 0.011)).at(0, 0.0, -0.312, 0, 0, 0, () => g.box(0.04, 0.142, 0.026, 0.01));
  // Bipod
  for (const s of [1, -1]) { g.use(GUN).tube([[0.012 * s, 0.018, 0.56], [0.055 * s, -0.08, 0.585], [0.095 * s, -0.17, 0.6]], 0.0075, 9); g.use(MAT.rubber).at(0.096 * s, -0.174, 0.6, 0, 0, 0, () => g.box(0.024, 0.014, 0.034, 0.006)); }
  g.use(GUN).at(0, 0.016, 0.56, 0, 0, 0, () => g.box(0.036, 0.022, 0.05, 0.005));
  // Burlap wraps break up the outline
  for (const [c, w] of [[0.34, 0.05], [0.68, 0.075], [0.8, 0.05]]) z(g, () => g.at(0, 0.075, 0, 0, 0, 0, () => g.use(cloth([0.19, 0.155, 0.09], 0.4)).lathe([[c - w, 0.0], [c - w, 0.024], [c, 0.028], [c + w, 0.024], [c + w, 0.0]], 18, { mod: (x, a, r) => r * (1 + 0.09 * Math.sin(a * 5 + x * 60)) })));
  bakeAO(g, { rays: 36, dist: 0.12 });
  // The rail is too fine for bare edges and gathered dust, which would read as white teeth.
  for (let i = plain; i < railEnd; i++) { g.M[i * 4 + 2] = Math.max(0.85, g.M[i * 4 + 2]); g.M[i * 4 + 3] = 0; }

  // Scope: optical axis 0.155 above the grip; eyepiece at z = -0.075. Hero detail, the camera flies into it.
  const T = { c: [0.022, 0.021, 0.02, 0.06], rough: 0.5, metal: 0.35 }, RING = { ...T, rough: 0.35 };
  const kn = (n, dp, a0, a1) => (x, a, r) => (x > a0 && x < a1 ? r - dp * (0.5 + 0.5 * Math.cos(a * n)) ** 4 : r);
  sc.at(0, 0.155, 0, 0, 0, 0, () => z(sc, () => {
    sc.use(T).lathe([[-0.07, 0.0165], [-0.074, 0.0175], [-0.075, 0.0195], [-0.073, 0.0215], [-0.066, 0.0222], [-0.03, 0.0222], [-0.026, 0.0212], [-0.024, 0.0212]], 96);
    sc.use(RING).lathe([[-0.024, 0.0222], [-0.0235, 0.0232], [-0.004, 0.0232], [-0.0035, 0.0222]], 144, { mod: kn(44, 0.0011, -0.0232, -0.0045), wear: 0.2 });
    sc.use(T).lathe([[-0.0035, 0.0206], [0.008, 0.0195], [0.018, 0.0172], [0.022, 0.0172]], 80);
    sc.use(RING).lathe([[0.022, 0.0188], [0.0225, 0.0198], [0.041, 0.0198], [0.0415, 0.0186]], 144, { mod: kn(52, 0.0012, 0.023, 0.0405) });
    sc.at(0.0315, 0.022, 0, 0, 0, 0, () => sc.box(0.008, 0.009, 0.005, 0.0015));
    sc.use(T).lathe([[0.0415, 0.0172], [0.23, 0.0172], [0.25, 0.0185], [0.285, 0.0285], [0.355, 0.0285], [0.356, 0.0272], [0.43, 0.0272], [0.432, 0.0258], [0.43, 0.0245], [0.36, 0.0245]], 80);
    sc.use(MAT.dark).lathe([[-0.07, 0.0165], [-0.05, 0.0158], [-0.02, 0.0155]], 64); // inner bell
  }));
  const turret = (rx, rz, h, r) => sc.at(0, 0.155, 0.125, rx, 0, rz, () => sc.at(0, 0, 0, 0, 0, Math.PI / 2, () => {
    sc.use(T).lathe([[0.012, r * 1.12], [0.0215, r * 1.12], [0.022, r * 0.9], [0.0235, r * 0.9]], 48);
    sc.use(RING).lathe([[0.0235, r], [0.0245, r * 1.03], [0.0235 + h * 0.62, r * 1.03], [0.0235 + h * 0.64, r * 0.93], [0.0235 + h, r * 0.93], [0.0245 + h, r * 0.85], [0.0245 + h, 0]], 120, { mod: kn(36, 0.0012, 0.0255, 0.0235 + h * 0.6) });
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832; sc.use({ c: [0.6, 0.58, 0.52, 0], rough: 0.6, metal: 0 }).at(0.0235 + h * 0.82, Math.cos(a) * r * 0.932, Math.sin(a) * r * 0.932, a, 0, 0, () => sc.box(i % 4 ? 0.003 : 0.0055, 0.0004, 0.0006, 0.0001)); }
  }));
  turret(0, 0, 0.021, 0.0155); turret(0, -Math.PI / 2, 0.017, 0.0145); turret(0, Math.PI / 2, 0.012, 0.0145);
  sc.use(T).at(0, 0.155, 0.125, 0, 0, 0, () => sc.box(0.036, 0.036, 0.05, 0.007));
  for (const q of [0.062, 0.2]) { sc.use(GUN).at(0, 0.155, q, 0, -Math.PI / 2, 0, () => sc.lathe([[-0.011, 0.0172], [-0.011, 0.0225], [0.011, 0.0225], [0.011, 0.0172]], 56, { wear: 0.4 })); sc.at(0, 0.126, q, 0, 0, 0, () => sc.box(0.03, 0.03, 0.021, 0.003)); for (const s of [1, -1]) for (const e of [-0.006, 0.006]) sc.use(MAT.steel).at(0.0235 * s, 0.158, q + e, 0, 0, 0, () => sc.box(0.006, 0.012, 0.005, 0.001)); }
  bakeAO(sc, { rays: 36, dist: 0.05, eps: 0.0008 });
  // Glass elements carry their own material
  const gl = new Geo().use(MAT.dark); for (const [c, r, s] of [[-0.0665, 0.0168, -1], [0.362, 0.0246, 1]]) gl.at(0, 0.155, c, 0, -Math.PI / 2, 0, () => gl.lathe(s > 0 ? [[0, r], [0.0015, r * 0.7], [0.002, 0]] : [[-0.002, 0], [-0.0015, r * 0.7], [0, r]], 40));
  return { g, sc, gl };
}
function ak() {
  const g = new Geo(), wood = { c: [0.2, 0.09, 0.04, 0.3], rough: 0.6, metal: 0 };
  g.use(GUN).at(0, 0.05, 0.08, 0, 0, 0, () => g.box(0.036, 0.055, 0.27, 0.007)); g.at(0, 0.082, 0.07, 0, 0, 0, () => g.box(0.03, 0.018, 0.2, 0.008));
  g.at(0, 0, 0, 0, -Math.PI / 2, 0, () => g.at(0, 0.058, 0, 0, 0, 0, () => { g.lathe([[0.2, 0.0095], [0.6, 0.0085], [0.605, 0.012], [0.64, 0.012], [0.642, 0.004]], 12); g.at(0, 0.026, 0, 0, 0, 0, () => g.lathe([[0.2, 0.01], [0.44, 0.009], [0.45, 0.002]], 10)); }));
  g.use(wood).at(0, 0.055, 0.3, 0, 0, 0, () => g.box(0.042, 0.05, 0.16, 0.014)); g.at(0, 0.0, -0.2, -0.13, 0, 0, () => g.box(0.034, 0.095, 0.27, 0.014)); g.at(0, -0.045, -0.02, 0.35, 0, 0, () => g.box(0.03, 0.1, 0.04, 0.012));
  g.use(GUN).tube([[0, 0.02, 0.13], [0, -0.05, 0.145], [0, -0.115, 0.18], [0, -0.165, 0.228]], 0.021, 8); g.at(0, 0.1, 0.57, 0, 0, 0, () => g.box(0.006, 0.045, 0.012, 0.002)); g.at(0, 0.095, 0.19, 0, 0, 0, () => g.box(0.012, 0.014, 0.03, 0.002));
  return bakeAO(g, { rays: 28, dist: 0.12 });
}

// ---------------------------------------------------------------- What the four special men carry
/** Binoculars: eyepieces toward -Z, origin between the barrels. */
function glasses() {
  const g = new Geo(), body = { c: [0.03, 0.032, 0.028, 0.2], rough: 0.7, metal: 0 };
  for (const s of [1, -1]) g.at(0.036 * s, 0, 0, 0, 0, 0, () => {
    g.at(0, 0, 0, 0, -Math.PI / 2, 0, () => { g.use(body).lathe([[-0.07, 0.006], [-0.072, 0.0175], [-0.05, 0.019], [-0.045, 0.0165], [-0.02, 0.018], [0.0, 0.025], [0.05, 0.027], [0.084, 0.029], [0.09, 0.029], [0.09, 0.025], [0.08, 0.024]], 26); g.use({ c: [0.05, 0.02, 0.05, 0], rough: 0.08, metal: 0.9 }).lathe([[0.079, 0.0245], [0.081, 0.015], [0.0815, 0]], 20); });
  });
  g.use(body).at(0, 0.004, 0.012, 0, 0, 0, () => g.box(0.05, 0.02, 0.05, 0.006)); g.at(0, 0.01, 0.0, 0, -Math.PI / 2, 0, () => g.lathe([[-0.03, 0], [-0.03, 0.009], [0.03, 0.009], [0.03, 0]], 16));
  g.use(webbing([0.09, 0.08, 0.05])).tube([[0.06, -0.004, -0.02], [0.1, -0.09, -0.06], [0.05, -0.17, -0.09], [-0.05, -0.17, -0.09], [-0.1, -0.09, -0.06], [-0.06, -0.004, -0.02]], 0.004, 5);
  return bakeAO(g, { rays: 24, dist: 0.08 });
}
/** Pistol: barrel along +Z, origin at the grip. */
function pistol() {
  const g = new Geo();
  g.use(GUN).at(0, 0.052, 0.062, 0, 0, 0, () => g.box(0.027, 0.032, 0.2, 0.005)); g.at(0, 0.03, 0.058, 0, 0, 0, () => g.box(0.024, 0.016, 0.17, 0.004)); g.at(0, 0.071, 0.152, 0, 0, 0, () => g.box(0.004, 0.007, 0.008, 0.001)); g.at(0, 0.071, -0.03, 0, 0, 0, () => g.box(0.016, 0.007, 0.007, 0.001));
  g.at(0, 0, 0, 0, -Math.PI / 2, 0, () => g.at(0, 0.052, 0, 0, 0, 0, () => g.lathe([[0.16, 0.0085], [0.168, 0.0085], [0.168, 0.004]], 14)));
  for (let i = 0; i < 6; i++) g.at(0, 0.054, -0.026 + i * 0.0065, 0, 0, 0, () => g.box(0.0282, 0.022, 0.002, 0.0004));
  g.use(MAT.dark).at(0, -0.018, -0.012, 0.24, 0, 0, () => g.box(0.029, 0.1, 0.046, 0.009)); g.use(GUN).tube([[0, 0.022, 0.082], [0, -0.004, 0.08], [0, -0.012, 0.055], [0, -0.004, 0.024]], 0.0032, 6); g.tube([[0, 0.022, 0.046], [0, 0.006, 0.05]], 0.003, 5);
  return bakeAO(g, { rays: 24, dist: 0.08 });
}
const HIDE = { ...MAT.leather, c: [0.2, 0.085, 0.035, 0.15], rough: 0.62 };
/** Canvas bag on the left hip and, on its own, the strap across the chest. Both in the space of the standing figure. */
function satchel() {
  const bag = new Geo(), belt = new Geo();
  bag.at(0.2, 0.86, 0.13, 0, -0.85, 0.04, () => { bag.use(HIDE).box(0.09, 0.25, 0.32, 0.026); bag.at(0.046, 0.045, 0, 0, 0, 0, () => bag.box(0.014, 0.17, 0.335, 0.006)); bag.at(0, 0.128, 0, 0, 0, 0, () => bag.box(0.1, 0.014, 0.335, 0.006)); for (const z of [-0.09, 0.09]) { bag.use(webbing([0.12, 0.075, 0.035])).at(0.055, 0.0, z, 0, 0, 0, () => bag.box(0.006, 0.16, 0.026, 0.002)); bag.use(MAT.steel).at(0.06, -0.03, z, 0, 0, 0, () => bag.box(0.004, 0.022, 0.03, 0.002)); } });
  for (const s of [1, -1]) strap(belt.use(HIDE), (s > 0 ? [[0.17, 0.97, 0.19], [0.13, 1.08, 0.215], [0.08, 1.17, 0.222], [0.02, 1.27, 0.212], [-0.04, 1.36, 0.19], [-0.09, 1.44, 0.15], [-0.125, 1.5, 0.07], [-0.13, 1.525, 0.0]] : [[0.21, 0.98, 0.05], [0.2, 1.05, -0.1], [0.12, 1.16, -0.18], [0.03, 1.29, -0.2], [-0.06, 1.42, -0.17], [-0.12, 1.5, -0.08], [-0.13, 1.525, 0.0]]), (s > 0 ? [[0.3, 0, 1], [0.2, 0, 1], [0.1, 0, 1], [0, 0.15, 1], [0, 0.3, 1], [-0.1, 0.6, 1], [-0.1, 1, 0.5], [-0.1, 1, 0]] : [[1, 0, 0], [0.8, 0, -1], [0.2, 0, -1], [0, 0.1, -1], [0, 0.4, -1], [-0.1, 1, -0.6], [-0.1, 1, 0]]), 0.046, 0.006);
  return { bag: bakeAO(bag, { rays: 24, dist: 0.12 }), belt: bakeAO(belt, { rays: 16, dist: 0.05 }) };
}
/** The ledger, lying open. */
function book() {
  const g = new Geo(), page = { c: [0.72, 0.66, 0.5, 0.6], rough: 0.9, metal: 0 };
  for (const s of [1, -1]) g.at(0.075 * s, 0.012, 0, 0, 0, 0.12 * s, () => { g.use({ c: [0.16, 0.03, 0.02, 0.6], rough: 0.7, metal: 0 }).at(0, -0.004, 0, 0, 0, 0, () => g.box(0.158, 0.006, 0.23, 0.002)); g.use(page).at(-0.003 * s, 0.006, 0, 0, 0, 0, () => g.box(0.144, 0.016, 0.214, 0.005)); g.use({ c: [0.1, 0.09, 0.08, 0.5], rough: 0.9, metal: 0 }); for (let i = 0; i < 9; i++) g.at(-0.004 * s, 0.0142, -0.08 + i * 0.02, 0, 0, 0, () => g.box(0.11, 0.0006, 0.004, 0.0002)); });
  return bakeAO(g, { rays: 16, dist: 0.05 });
}
/** Field radio with its aerial. Stands on its underside, front toward -Z, where the man who works it stands. */
function radio() {
  const g = new Geo(), box = { c: [0.13, 0.15, 0.08, 1], rough: 0.65, metal: 0.4 }, knob = { c: [0.03, 0.03, 0.028, 0.3], rough: 0.5, metal: 0.2 };
  g.use(box).at(0, 0.15, 0, 0, 0, 0, () => g.box(0.46, 0.3, 0.26, 0.014)); for (const x of [-0.24, 0.24]) g.use(knob).tube([[x, 0.12, -0.06], [x * 1.12, 0.15, -0.05], [x * 1.12, 0.15, 0.05], [x, 0.12, 0.06]], 0.007, 6);
  g.use({ c: [0.06, 0.065, 0.045, 0.6], rough: 0.6, metal: 0.3 }).at(0, 0.15, -0.131, 0, 0, 0, () => g.box(0.42, 0.26, 0.008, 0.003));
  for (const [x, y, r] of [[-0.15, 0.22, 0.026], [-0.06, 0.22, 0.02], [0.02, 0.22, 0.02], [-0.15, 0.1, 0.02], [-0.07, 0.1, 0.02]]) g.use(knob).at(x, y, -0.135, 0, Math.PI / 2, 0, () => g.lathe([[0, 0], [0, r], [0.022, r * 0.86], [0.022, 0]], 18));
  g.use({ c: [0.6, 0.45, 0.16, 0], rough: 0.3, metal: 0 }).at(0.13, 0.215, -0.136, 0, 0, 0, () => g.box(0.11, 0.05, 0.004, 0.002)); g.use(MAT.dark).at(0.13, 0.09, -0.137, 0, 0, 0, () => { for (let i = 0; i < 6; i++) g.at(0, -0.035 + i * 0.014, 0, 0, 0, 0, () => g.box(0.11, 0.006, 0.006, 0.001)); });
  g.use(MAT.steel).tube([[0.18, 0.3, 0.07], [0.185, 0.8, 0.075], [0.2, 1.5, 0.09]], 0.0045, 6); g.use(knob).at(0.18, 0.31, 0.07, 0, 0, Math.PI / 2, () => g.lathe([[-0.015, 0], [-0.015, 0.016], [0.03, 0.01], [0.03, 0]], 12));
  return bakeAO(g, { rays: 28, dist: 0.15 });
}

const JOBS = ['wren', 'weapons', ...Object.keys(FIGHTERS), ...Object.keys(HOSTAGES)];
if (isMainThread) {
  const only = process.argv[2];
  await Promise.all(JOBS.filter((j) => !only || j === only).map((job) => new Promise((ok, bad) => new Worker(new URL(import.meta.url), { workerData: job }).on('error', bad).on('exit', (c) => (c ? bad(new Error(`${job} failed`)) : ok())))));
} else {
  const { writeModel } = await import('./lib/write.mjs');
  if (workerData === 'wren') { const { body, strips } = wren(); await writeModel(`${OUT}wren.glb`, [{ name: 'body', geo: body, lods: [1] }, { name: 'strips', geo: strips }]); }
  else if (workerData === 'weapons') { const { g, sc, gl } = rifle(); await writeModel(`${OUT}weapons.glb`, [{ name: 'rifle', geo: g, lods: [Infinity, 1100] }, { name: 'scope', geo: sc, lods: [Infinity, 420] }, { name: 'lens', geo: gl }, { name: 'ak', geo: ak(), lods: [Infinity, 500] }, { name: 'glasses', geo: glasses() }, { name: 'pistol', geo: pistol() }, { name: 'bag', geo: satchel().bag }, { name: 'belt', geo: satchel().belt }, { name: 'book', geo: book() }, { name: 'radio', geo: radio() }]); }
  else if (workerData in HOSTAGES) await writeModel(`${OUT}${workerData}.glb`, [{ name: 'body', geo: hostage(workerData), lods: [1, 1, 1] }]);
  else await writeModel(`${OUT}fighter_${workerData}.glb`, [{ name: 'body', geo: fighter(workerData), lods: [1, 1, 1] }]);
}
