// Bakes the five convoy pickups. Local frame: +X forward, +Y up, ground at y = 0.
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { Geo, MAT, sd, curve, sstep, lerp, clamp, noise3, bakeAO, Vector3 } from './lib/geo.mjs';

const OUT = new URL('../public/assets/models/', import.meta.url).pathname;
const FX = 1.45, X = (d) => FX - d; // d = distance behind the front axle, as measured from the reference
const WB = 2.95, WR = 0.375;

export const TRUCKS = {
  // Colours are linear albedo: [fender/hood, front door, cab/rear door, bed]
  hauler: { crew: false, round: false, paint: [[0.16, 0.15, 0.09], [0.17, 0.155, 0.09], [0.15, 0.14, 0.085], [0.14, 0.13, 0.08]], cargo: 'canopy' },
  gunner: { crew: false, round: false, paint: [[0.17, 0.05, 0.035], [0.34, 0.41, 0.31], [0.075, 0.105, 0.065], [0.06, 0.1, 0.055]], cargo: 'gun' },
  relic: { crew: false, round: true, paint: [[0.62, 0.57, 0.48], [0.62, 0.57, 0.48], [0.6, 0.55, 0.46], [0.5, 0.46, 0.38]], cargo: 'bales' },
  courier: { crew: true, round: false, paint: [[0.13, 0.2, 0.27], [0.33, 0.3, 0.2], [0.14, 0.215, 0.29], [0.25, 0.11, 0.075]], cargo: 'rack' },
  scout: { crew: true, round: false, paint: [[0.42, 0.17, 0.045], [0.43, 0.175, 0.045], [0.42, 0.165, 0.045], [0.41, 0.165, 0.045]], cargo: 'drums' },
};

function build(id) {
  const T = TRUCKS[id], { round } = T, [cHood, cDoor, cCab, cBed] = T.paint;
  const cabEnd = T.crew ? 2.5 : 1.98, bed0 = cabEnd + 0.05, bed1 = 4.12;
  const beltY = 1.07, roofY = round ? 1.7 : 1.69, sill = 0.42;
  const under = { ...MAT.steel, c: [0.09, 0.07, 0.055, 0.25], rough: 0.85, metal: 0.2 };
  const P = (c) => MAT.paint(c, 0.52);

  // Body side cross-section, nose taper, wheel flares and swage line
  const section = curve([[0.38, 0.8], [0.55, 0.845], [0.84, 0.865], [1.04, 0.845], [1.12, 0.815], [1.7, 0.665]]);
  const sideZ = (d, y) => {
    let z = section(y);
    z -= d < -0.15 ? 0.13 * ((-0.15 - d) / 0.7) ** 2 : 0;
    z -= d > 3.6 ? 0.02 * ((d - 3.6) / 0.5) ** 2 : 0;
    for (const w of [0, WB]) { const r = Math.hypot(d - w, y - 0.43); z += (round ? 0.055 : 0.028) * sstep(0.64, 0.49, r) * (y > 0.3 ? 1 : 0); }
    z += 0.007 * sstep(0.03, 0, Math.abs(y - 0.93));
    if (round && d < 0.7) z += 0.05 * sstep(0.7, 0.1, d) * Math.sin(clamp((y - 0.45) / 0.62) * Math.PI);
    return z;
  };
  const side = (d, y) => [X(d), y, sideZ(d, y)];
  const arch = (w, r = 0.475) => sd.union(sd.circle(w, 0.43, r), sd.box(w, 0.1, r, 0.33));
  const g = new Geo(), glass = new Geo(), door = new Geo();
  const clip = (f) => f;

  g.mirrorZ(() => {
    // Front fender
    const top = curve([[-0.86, round ? 0.9 : 1.0], [-0.72, round ? 1.0 : 1.035], [0, 1.045], [0.62, 1.06]]);
    const nose = round ? [[-0.8, 0.56], [-0.88, 0.75], [-0.85, 0.9]] : [[-0.82, 0.56], [-0.85, 0.8], [-0.84, 1.0]];
    g.use(P(cHood)).panel({ shape: sd.round(sd.sub(sd.poly([...nose, ...[-0.7, -0.4, 0, 0.3, 0.6].map((d) => [d, top(d)]), [0.6, sill], [0.4, sill]]), arch(0)), -0.004), bounds: [-0.95, 0.3, 0.65, 1.12], map: side, flip: true, step: 0.028, dent: 0.005, inner: MAT.dark });
    // Cab side behind the doors, pillars included
    const gA = 0.006;
    if (T.crew) {
      const win = sd.box(1.98, 1.36, 0.31, 0.215, 0.05);
      g.use(P(cCab)).panel({ shape: sd.round(sd.sub(sd.poly([[1.585, sill], [1.585, 1.62], [2.36, 1.62], [2.4, 1.3], [2.4, 0.9], [2.33, sill]]), win, sd.circle(WB, 0.43, 0.5)), -gA), bounds: [1.55, 0.36, 2.45, 1.68], map: side, flip: true, step: 0.026, dent: 0.004, inner: MAT.trim });
      g.panel({ shape: sd.round(sd.poly([[2.405, 0.6], [2.405, 1.66], [cabEnd - 0.03, 1.66], [cabEnd, 1.1], [cabEnd, 0.6]]), -0.003), bounds: [2.36, 0.4, 2.56, 1.72], map: side, flip: true, step: 0.026, inner: MAT.trim });
      g.use(MAT.trim).at(X(2.24), 0.96, sideZ(2.24, 0.96) + 0.012, 0, 0, 0, () => g.box(0.12, 0.028, 0.02));
      glass.use(MAT.dark).panel({ shape: sd.box(1.98, 1.36, 0.32, 0.225, 0.05), bounds: [1.6, 1.1, 2.36, 1.62], map: (d, y) => { const p = side(d, y); p[2] -= 0.018; return p; }, step: 0.09, solid: false, bevel: 0 });
    } else {
      g.use(P(cCab)).panel({ shape: sd.round(sd.poly([[1.585, sill], [1.585, 1.66], [cabEnd - 0.05, 1.66], [cabEnd, 1.1], [cabEnd, sill]]), -gA), bounds: [1.54, 0.36, 2.04, 1.72], map: side, flip: true, step: 0.026, dent: 0.005, inner: MAT.trim });
    }
    // Rocker, A-pillar foot, door jamb
    g.use(P(cCab)).at(X((0.6 + cabEnd) / 2), sill - 0.03, 0.785, 0, 0, 0, () => g.box(cabEnd - 0.62, 0.075, 0.075, 0.015));
    g.use({ ...P(cCab), c: [...cCab.map((v) => v * 0.8), 1] }).at(X(1.555), 1.02, 0.74, 0, 0, 0, () => g.box(0.06, 1.2, 0.07, 0.01));
    g.tube([[X(0.6), 1.05, 0.8], [X(0.74), 1.24, 0.775], [X(1.0), 1.6, 0.69], [X(1.09), 1.655, 0.67]], 0.032, 8, { wear: 0.5 });
    if (!T.crew) g.use(MAT.rubber).tube([[X(1.6), 1.69, 0.68], [X(1.9), 1.68, 0.68]], 0.008, 5);
    // Drip rail
    g.use(P(cCab)).tube([[X(1.05), 1.665, 0.685], [X(cabEnd - 0.05), 1.672, 0.685]], 0.014, 6, { wear: 0.8 });
    // Bed side with rolled top rail
    const bedShape = sd.round(sd.sub(sd.poly([[bed0, 0.5], [bed0, 1.06], [bed1, 1.06], [bed1, 0.5]]), arch(WB)), -0.004);
    g.use(P(cBed)).panel({ shape: bedShape, bounds: [bed0 - 0.03, 0.4, bed1 + 0.03, 1.1], map: side, flip: true, step: 0.028, dent: 0.008, inner: P(cBed.map((v) => v * 0.8)) });
    g.tube([[X(bed0), 1.065, 0.815], [X(bed1), 1.065, 0.8]], 0.022, 8, { wear: 0.9 });
    // Lamps
    g.use(MAT.chrome);
    if (round) {
      g.at(X(-0.84), 0.83, 0.6, 0, 0, 0, () => g.lathe([[-0.06, 0.1], [0.02, 0.105], [0.035, 0.095], [0.03, 0.082]], 24, { wear: 0.4 }).use({ c: [0.75, 0.73, 0.66, 0], rough: 0.12, metal: 0 }).lathe([[0.03, 0.082], [0.05, 0.05], [0.055, 0.0]], 24));
    } else {
      g.at(X(-0.845), 0.87, 0.57, 0, 0, 0, () => g.box(0.05, 0.17, 0.2, 0.012).at(0.02, 0, 0, 0, 0, 0, () => g.use({ c: [0.7, 0.68, 0.62, 0], rough: 0.12, metal: 0 }).box(0.03, 0.14, 0.165, 0.012)));
      g.use({ c: [0.75, 0.2, 0.02, 0], rough: 0.25, metal: 0 }).at(X(-0.79), 0.87, 0.735, 0, -0.5, 0, () => g.box(0.08, 0.14, 0.05, 0.012));
    }
    g.use({ c: [0.35, 0.015, 0.01, 0], rough: 0.3, metal: 0 }).at(X(bed1 + 0.005), 0.84, 0.75, 0, 0, 0, () => g.box(0.035, 0.24, 0.09, 0.01));
    // Mirror
    g.use(MAT.trim).tube([[X(0.66), 1.08, 0.83], [X(0.6), 1.14, 0.93]], 0.009, 6).at(X(0.6), 1.2, 0.95, 0, 0.25, 0, () => g.box(0.05, 0.19, 0.14, 0.02));
    // Wheel wells
    for (const w of [0, WB]) g.use(MAT.dark).sheet(14, 3, (u, v) => { const a = lerp(-0.25, Math.PI + 0.25, u); return [X(w) + Math.cos(a) * 0.5, 0.43 + Math.sin(a) * 0.5, lerp(0.42, 0.8, v)]; });
    // Chassis
    g.use(under).at(X(1.6), 0.45, 0.42, 0, 0, 0, () => g.box(4.7, 0.12, 0.07, 0.01));
    g.tube([[X(WB - 0.62), 0.47, 0.5], [X(WB - 0.2), 0.36, 0.5], [X(WB + 0.2), 0.36, 0.5], [X(WB + 0.65), 0.48, 0.5]], 0.025, 6);
    g.at(X(WB), 0.36, 0.5, 0, 0, 0, () => g.box(0.12, 0.16, 0.08));
    // Mud flap
    g.use(MAT.rubber).at(X(WB + 0.53), 0.42, 0.68, 0, 0, 0.05, () => g.box(0.012, 0.3, 0.24, 0.004));
  });

  // Hood and cowl
  const hoodY = round
    ? (d, z) => lerp(0.93, 1.13, sstep(-0.9, 0.1, d)) + 0.055 * Math.cos(clamp(Math.abs(z) / 0.62) * Math.PI / 2) - 0.12 * sstep(-0.68, -0.92, d)
    : (d, z) => lerp(1.045, 1.13, sstep(-0.85, 0.62, d)) + 0.022 * (1 - (z / 0.75) ** 2) - 0.045 * sstep(-0.7, -0.87, d) + 0.012 * sstep(0.3, 0.26, Math.abs(z)) ;
  const hw = (d) => (round ? lerp(0.5, 0.68, sstep(-0.9, 0.3, d)) : sideZ(d, 1.03) - 0.035);
  g.use(P(cHood)).panel({ shape: sd.round(sd.box(-0.13, 0, 0.735, 1, 0.03), -0.004), bounds: [-0.88, -1.0001, 0.62, 1.0001], step: 0.045, map: (d, t) => [X(d), hoodY(d, t * hw(d)), -t * hw(d)], dent: 0.005, inner: MAT.dark, flip: true });
  g.panel({ shape: sd.box(0, 0, 1, 1), bounds: [-1, -1, 1, 1], step: 0.12, map: (a, t) => { const d = 0.68 + a * 0.07; return [X(d), lerp(1.125, 1.1, (a + 1) / 2) + 0.02 * (1 - t * t), -t * 0.8]; }, inner: MAT.dark, flip: true });
  if (round) g.mirrorZ(() => g.panel({ shape: sd.box(0, 0, 1, 1), bounds: [-1, -1, 1, 1], step: 0.1, map: (a, t) => { const d = lerp(-0.86, 0.6, (a + 1) / 2), q = (t + 1) / 2; return [X(d), lerp(hoodY(d, hw(d)) - 0.02, 1.02 + 0.02 * a - 0.1 * sstep(-0.65, -0.88, d), q) + 0.04 * Math.sin(q * Math.PI), lerp(hw(d) - 0.01, sideZ(d, 1.0) - 0.01, q)]; }, flip: true, inner: MAT.dark }));

  // Grille and fascia
  g.use(P(cHood));
  const slots = round ? [0.68, 0.74, 0.8, 0.86].map((y) => sd.box(0, y, 0.36, 0.017, 0.015)) : [0.79, 0.835, 0.88, 0.925].map((y) => sd.box(0, y, 0.4, 0.013, 0.01));
  g.panel({ shape: sd.sub(sd.box(0, 0.78, round ? 0.5 : 0.72, 0.21, 0.03), ...slots), bounds: [-0.76, 0.55, 0.76, 1.02], step: 0.02, map: (z, y) => [X(-0.845) - 0.04 * (z / 0.72) ** 2, y, -z], inner: MAT.dark });
  g.use(MAT.dark).at(X(-0.7), 0.78, 0, 0, 0, 0, () => g.box(0.02, 0.4, 1.3));
  // Bumpers
  g.use(round ? MAT.chrome : MAT.steel);
  if (round) { g.sheet(24, 6, (u, v) => { const z = lerp(-0.86, 0.86, u); return [X(-0.98) - 0.1 * (z / 0.86) ** 4 + 0.03 * Math.sin(v * Math.PI), lerp(0.5, 0.64, v), -z]; }); g.mirrorZ(() => g.at(X(-1.0), 0.59, 0.42, 0, 0, 0, () => g.box(0.05, 0.24, 0.05, 0.02))); }
  else { g.at(X(-0.96), 0.6, 0, 0, 0, 0, () => g.box(0.12, 0.17, 1.66, 0.02)); g.mirrorZ(() => g.at(X(-0.86), 0.6, 0.8, 0, 0.35, 0, () => g.box(0.24, 0.16, 0.05, 0.015))); }
  g.use(MAT.steel).at(X(bed1 + 0.1), 0.56, 0, 0, 0, 0, () => g.box(0.12, 0.14, 1.5, 0.02));

  // Roof
  const dome = round ? 0.085 : 0.045, roofW = (d) => 0.685 - 0.015 * sstep(1.3, 1.0, d);
  g.use(P(cCab)).panel({
    shape: sd.box(0, 0, 1, 1, 0.12), bounds: [-1.0001, -1.0001, 1.0001, 1.0001], step: 0.075, dent: 0.006, inner: MAT.trim, flip: true,
    map: (a, t) => { const d = lerp(1.03, cabEnd - 0.015, (a + 1) / 2), e = 1 - Math.max(Math.abs(t) ** 5, Math.abs(a) ** 9); return [X(d), roofY - 0.035 + dome * Math.sqrt(Math.max(e, 0)) + 0.012 * (1 - t * t), -t * roofW(d)]; },
  });
  // Windscreen frame and rear cab wall
  const ws = (z, v) => { const y = lerp(1.1, 1.665, v), hz = lerp(0.79, 0.665, v); return [X(lerp(0.66, 1.06, v)) + 0.05 * (1 - z * z), y, -z * hz]; };
  g.panel({ shape: sd.sub(sd.box(0, 0.5, 1, 0.5), sd.box(0, 0.5, 0.92, 0.43, 0.08)), bounds: [-1.0001, 0, 1.0001, 1], step: 0.04, map: ws, inner: MAT.trim });
  glass.use(MAT.dark).panel({ shape: sd.box(0, 0.5, 0.93, 0.44, 0.08), bounds: [-0.95, 0.05, 0.95, 0.95], step: 0.1, map: (z, v) => { const p = ws(z, v); p[0] -= 0.012; return p; }, solid: false, bevel: 0 });
  g.panel({ shape: sd.sub(sd.poly([[-0.82, 0.5], [-0.82, 1.08], [-0.665, 1.66], [0.665, 1.66], [0.82, 1.08], [0.82, 0.5]]), sd.box(0, 1.38, 0.5, 0.15, 0.05)), bounds: [-0.84, 0.48, 0.84, 1.7], step: 0.05, map: (z, y) => [X(cabEnd - 0.04 * sstep(1.1, 1.7, y)), y, z], inner: MAT.trim });
  glass.panel({ shape: sd.box(0, 1.38, 0.51, 0.16, 0.05), bounds: [-0.52, 1.2, 0.52, 1.56], step: 0.12, map: (z, y) => [X(cabEnd - 0.03), y, z], solid: false, bevel: 0 });

  // Interior
  g.use(MAT.trim).at(X((0.6 + cabEnd) / 2), 0.47, 0, 0, 0, 0, () => g.box(cabEnd - 0.62, 0.04, 1.5));
  g.at(X(0.62), 0.78, 0, 0, 0, 0, () => g.box(0.03, 0.6, 1.5));
  g.at(X(0.82), 1.0, 0, 0, 0, -0.15, () => g.box(0.3, 0.2, 1.46, 0.04));
  g.use(MAT.dark).at(X(1.02), 1.08, 0.36, 0, 0, 0.95, () => { g.tube(Array.from({ length: 21 }, (_, i) => [0, Math.cos((i / 20) * 6.2832) * 0.19, Math.sin((i / 20) * 6.2832) * 0.19]), 0.013, 6, { cap: false }); g.box(0.02, 0.05, 0.36); });
  g.use(MAT.steel).tube([[X(0.85), 0.95, 0.36], [X(1.02), 1.08, 0.36]], 0.018, 6);
  const seat = (d, z, w) => { g.use(MAT.leather).at(X(d), 0.68, z, 0, 0, 0.06, () => g.box(0.5, 0.16, w, 0.05)); g.at(X(d + 0.27), 0.98, z, 0, 0, 0.2, () => g.box(0.13, 0.56, w, 0.05)); };
  if (T.crew) { seat(1.25, 0.37, 0.5); seat(1.25, -0.37, 0.5); seat(2.05, 0, 1.25); } else seat(1.45, 0, 1.3);
  g.use(MAT.canvas).at(X(1.6), 1.16, 0.62, 0, 0, 0, () => g.sheet(10, 14, (u, v) => [0.05 * Math.sin(u * 9) * (0.3 + v) - 0.05 + u * 0.12, -v * 0.62, 0.03 * Math.cos(u * 14 + v * 3)]));

  // Bed
  g.use(P(cBed.map((v) => v * 0.75))).at(X((bed0 + bed1) / 2), 0.62, 0, 0, 0, 0, () => g.box(bed1 - bed0, 0.03, 1.56));
  for (let z = -0.7; z <= 0.7; z += 0.14) g.at(X((bed0 + bed1) / 2), 0.642, z, 0, 0, 0, () => g.box(bed1 - bed0 - 0.02, 0.014, 0.05, 0.005));
  g.at(X(bed0 + 0.02), 0.84, 0, 0, 0, 0, () => g.box(0.03, 0.46, 1.6));
  g.use(P(cBed)).panel({ shape: sd.round(sd.box(0, 0.8, 0.78, 0.255, 0.02), -0.003), bounds: [-0.8, 0.52, 0.8, 1.08], step: 0.05, map: (z, y) => [X(bed1 + 0.005) - 0.008 * sstep(0.1, 0, Math.abs(y - 0.8)), y, z], dent: 0.009 });
  g.mirrorZ(() => g.use(P(cBed)).at(X(WB), 0.76, 0.62, 0, 0, 0, () => g.box(0.95, 0.28, 0.33, 0.06)));

  // Underbody
  g.use(under);
  g.tube([[X(0), 0.37, -0.7], [X(0), 0.37, 0.7]], 0.045, 8).tube([[X(WB), 0.37, -0.7], [X(WB), 0.37, 0.7]], 0.05, 8);
  g.at(X(WB), 0.37, 0.08, 0, 0, 0, () => g.box(0.3, 0.24, 0.26, 0.09));
  g.at(X(0.1), 0.6, 0, 0, 0, 0, () => g.box(0.75, 0.4, 0.55, 0.06));
  g.tube([[X(0.5), 0.5, 0], [X(WB - 0.15), 0.4, 0.04]], 0.04, 8);
  g.tube([[X(0.6), 0.36, -0.3], [X(2.3), 0.36, -0.34], [X(2.7), 0.52, -0.5], [X(3.4), 0.5, -0.55], [X(4.3), 0.42, -0.62]], 0.028, 8);
  g.at(X(1.95), 0.36, -0.34, 0, 0, 0, () => g.lathe([[-0.3, 0.02], [-0.28, 0.085], [0.28, 0.085], [0.3, 0.02]], 14));
  g.at(X(2.3), 0.44, 0.46, 0, 0, 0, () => g.box(0.75, 0.2, 0.32, 0.05));

  cargo(g, T.cargo, { bed0, bed1, X, roofY, cabEnd, cBed });

  // Door: modelled in place, exported around its hinge so it can swing.
  const hinge = [X(0.615), 0, 0.82];
  const dshape = sd.round(sd.sub(sd.poly([[0.615, sill], [0.615, 1.06], [0.665, 1.12], [1.045, 1.635], [1.55, 1.635], [1.55, sill]]), sd.poly([[0.8, 1.13], [1.085, 1.565], [1.495, 1.565], [1.495, 1.13]])), -0.005);
  door.use(P(cDoor)).panel({ shape: dshape, bounds: [0.58, 0.38, 1.58, 1.68], map: side, flip: true, step: 0.024, dent: 0.006, thick: 0.03, inner: MAT.leather });
  door.use(MAT.chrome).at(X(1.44), 0.965, sideZ(1.44, 0.965) + 0.016, 0, 0, 0, () => door.box(0.13, 0.026, 0.02, 0.006));
  door.use(MAT.trim).at(X(1.08), 0.8, 0.76, 0, 0, 0, () => door.box(0.6, 0.06, 0.05, 0.015));
  bakeAO(door, { rays: 36, dist: 0.9, ground: 0, extra: [g] });
  bakeAO(g, { rays: 44, dist: 1.1, ground: 0 });
  const recentre = (o) => { for (let i = 0; i < o.P.length; i += 3) { o.P[i] -= hinge[0]; o.P[i + 2] -= hinge[2]; } return o; };
  void clip;
  return { g, glass, door: recentre(door), hinge };
}

function cargo(g, kind, { bed0, bed1, X, roofY, cabEnd, cBed }) {
  const mid = (bed0 + bed1) / 2, rust = { c: [0.17, 0.07, 0.035, 0.6], rough: 0.8, metal: 0.3 };
  const rail = (pts, r = 0.018) => g.tube(pts, r, 7, { wear: 0.6 });
  const drum = (d, z, c, h = 0.86) => g.use({ c: [...c, 0.8], rough: 0.6, metal: 0.2 }).at(X(d), 0.655, z, 0, 0, Math.PI / 2, () => g.lathe([[0, 0.02], [0, 0.27], [0.012, 0.288], [0.03, 0.28], [h * 0.32, 0.28], [h * 0.335, 0.292], [h * 0.35, 0.28], [h * 0.65, 0.28], [h * 0.665, 0.292], [h * 0.68, 0.28], [h - 0.03, 0.28], [h - 0.012, 0.29], [h, 0.283], [h - 0.012, 0.265], [h - 0.02, 0.0]], 28, { wear: 0.5 }));
  const crate = (d, y, z, w, h, dp, ry = 0) => g.use(MAT.wood).at(X(d), y + h / 2, z, 0, ry, 0, () => { g.box(w, h, dp, 0.008); for (const s of [1, -1]) for (const q of [-0.36, 0.36]) g.at(q * w, 0, s * (dp / 2 + 0.008), 0, 0, 0, () => g.box(0.06, h, 0.018, 0.004)); });
  const coil = (x, y, z, r, axis = 0) => { for (let k = 0; k < 4; k++) g.use(MAT.rope).at(x, y, z + k * 0.012 * (axis ? 1 : 1), 0, 0, 0, () => g.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * 6.2832 + k; return [Math.cos(a) * (r + 0.012 * Math.sin(a * 3 + k)), Math.sin(a) * (r * 1.12 + 0.01 * k), 0.006 * Math.sin(a * 5)]; }), 0.011, 6, { cap: false })); };
  const cloth = (d0, d1, yTop, drop, z, m, seed) => g.use(m).sheet(26, 14, (u, v) => { const w = Math.sin(u * 17 + seed) * 0.5 + Math.sin(u * 31 + seed * 2) * 0.3; return [X(lerp(d0, d1, u)) + 0.02 * w * v, yTop - drop * v * (1 + 0.12 * Math.sin(u * 7 + seed)) + 0.02 * (1 - sstep(0, 0.12, v)), z + 0.03 * sstep(0, 0.15, v) + 0.022 * w * (0.25 + v)]; });
  const sacks = (d, y, z, s = 1, m = MAT.canvas) => g.use(m).at(X(d), y, z, 0, 0, 0, () => g.sheet(20, 12, (u, v) => { const a = u * 6.2832, b = (v - 0.5) * Math.PI, q = 1 + 0.06 * noise3(u * 9, v * 9, d * 5 + z); return [Math.cos(b) * Math.cos(a) * 0.3 * s * q, (Math.sin(b) * 0.5 + 0.5) * 0.24 * s * q, Math.cos(b) * Math.sin(a) * 0.2 * s * q]; }, false));
  const jerry = (d, y, z, c = [0.1, 0.13, 0.07]) => g.use({ c: [...c, 0.7], rough: 0.6, metal: 0.1 }).at(X(d), y + 0.24, z, 0, 0, 0, () => { g.box(0.17, 0.44, 0.34, 0.03); g.at(0, 0.24, 0, 0, 0, 0, () => g.box(0.04, 0.05, 0.2, 0.015)); });
  const missileCase = (d, y, z) => g.use({ c: [0.13, 0.15, 0.085, 0.5], rough: 0.7, metal: 0 }).at(X(d), y, z, 0, 0, 0, () => { g.lathe([[-0.95, 0.02], [-0.95, 0.13], [-0.88, 0.14], [-0.86, 0.12], [0.86, 0.12], [0.88, 0.14], [0.95, 0.13], [0.95, 0.02]], 20, { wear: 0.4 }); for (const q of [-0.5, 0.5]) g.use(MAT.steel).at(q, 0, 0, 0, 0, 0, () => g.lathe([[-0.02, 0.12], [-0.02, 0.128], [0.02, 0.128], [0.02, 0.12]], 20)); });

  if (kind === 'canopy') {
    // Patched canvas over hoops, sagging between them
    const h = (u, a) => 0.02 * Math.abs(Math.sin(u * Math.PI * 3)) + 0.012 * noise3(u * 14, a * 9, 3);
    g.use(MAT.canvas).sheet(48, 34, (u, v) => { const a = lerp(-0.12, Math.PI + 0.12, v), s = 1 - h(u, v), c = Math.cos(a), q = Math.sin(a); return [X(lerp(bed0 + 0.06, bed1 - 0.02, u)), 1.0 + Math.sign(q) * Math.abs(q) ** 0.62 * 0.78 * s, Math.sign(c) * Math.abs(c) ** 0.55 * 0.8 * s]; });
    for (const z of [-0.45, 0, 0.45]) missileCase(mid, 0.8, z);
    g.mirrorZ(() => g.use(MAT.rope).tube(Array.from({ length: 26 }, (_, i) => [X(lerp(bed0 + 0.1, bed1 - 0.1, i / 25)), 1.02 + (i % 2) * 0.09, 0.84]), 0.007, 5));
    for (const d of [bed0 + 0.1, mid, bed1 - 0.1]) g.use(MAT.steel).tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI, c = Math.cos(a), q = Math.sin(a); return [X(d), 1.0 + q ** 0.62 * 0.755, Math.sign(c) * Math.abs(c) ** 0.55 * 0.775]; }), 0.014, 6);
  } else if (kind === 'gun') {
    spare(g, X(-0.35), 1.15, 0.1); // spare tyre lying on the hood
    coil(X(2.38), 0.88, 0.885, 0.17);
    cloth(3.3, 3.95, 1.09, 0.33, 0.845, { c: [0.07, 0.15, 0.27, 0], rough: 0.95, metal: 0 }, 2);
    g.use({ c: [0.22, 0.05, 0.03, 0.8], rough: 0.65, metal: 0.2 }).tube([[X(2.72), 0.64, 0], [X(2.72), 1.52, 0]], 0.05, 14);
    g.use(MAT.steel).at(X(2.72), 0.66, 0, 0, 0, 0, () => g.box(0.4, 0.03, 0.4)); 
    sacks(3.7, 0.65, -0.4); sacks(3.75, 0.65, 0.35); crate(3.2, 0.65, -0.45, 0.5, 0.25, 0.32); crate(3.25, 0.65, 0.48, 0.42, 0.22, 0.3, 0.2);
  } else if (kind === 'bales') {
    // Tall tarp bundle lashed at the tail, as in the reference
    g.use(MAT.canvas).at(X(3.62), 0.65, 0, 0, 0, 0, () => g.sheet(44, 26, (u, v) => { const a = u * 6.2832, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.75, top = v > 0.86 ? 1 - ((v - 0.86) / 0.14) ** 2 : 1, w = 1 - 0.05 * Math.abs(Math.sin(u * 25)) * (1 - v) - 0.03 * noise3(u * 12, v * 9, 1); return [Math.cos(a) * 0.36 * sq * w * top, Math.min(v / 0.86, 1) * 0.95, Math.sin(a) * 0.68 * sq * w * top]; }, false));
    g.use(MAT.canvas); for (const z of [-0.22, 0.22]) g.at(X(3.62), 1.7, z, 0, Math.PI / 2, 0, () => g.lathe([[-0.42, 0.02], [-0.42, 0.1], [-0.2, 0.115], [0.2, 0.115], [0.42, 0.1], [0.42, 0.02]], 16));
    g.use(MAT.rope); for (const y of [0.95, 1.3]) g.tube(Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * 6.2832, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.75; return [X(3.62) + Math.cos(a) * 0.365 * sq, y + 0.01 * Math.sin(a * 6), Math.sin(a) * 0.69 * sq]; }), 0.01, 5, { cap: false });
    cloth(2.9, 3.6, 1.12, 0.42, 0.84, MAT.canvas, 5); sacks(2.4, 0.65, 0.35, 1.2); sacks(2.45, 0.65, -0.35, 1.15); sacks(2.42, 0.88, 0.02, 1.1); missileCase(2.7, 0.8, 0);
  } else if (kind === 'rack') {
    g.use(rust);
    g.mirrorZ(() => { rail([[X(bed0 + 0.05), 1.05, 0.74], [X(bed0 + 0.05), 1.66, 0.74], [X(bed1 - 0.08), 1.64, 0.74], [X(bed1 - 0.08), 1.05, 0.74]]); rail([[X(mid), 1.05, 0.74], [X(mid), 1.65, 0.74]]); });
    for (const d of [bed0 + 0.05, mid, bed1 - 0.08]) rail([[X(d), 1.655, -0.74], [X(d), 1.655, 0.74]]);
    g.use(MAT.canvas).sheet(26, 26, (u, v) => { const a = lerp(0, 1, v); return [X(lerp(mid - 0.05, bed1 - 0.05, u)), a < 0.5 ? 1.68 - 0.02 * Math.sin(u * 9) : 1.68 - (a - 0.5) * 0.75 * (1 + 0.15 * Math.sin(u * 8)), a < 0.5 ? lerp(-0.7, 0.76, a * 2) : 0.77 + 0.03 * Math.sin(u * 19)]; });
    coil(X(bed0 + 0.02), 1.68, 0.76, 0.12); jerry(2.85, 0.65, 0.55, [0.08, 0.13, 0.22]); jerry(3.05, 0.65, 0.55); crate(3.6, 0.65, 0.3, 0.7, 0.35, 0.5); missileCase(3.25, 0.8, -0.3); missileCase(3.25, 1.06, -0.35); sacks(3.1, 1.0, 0.45, 0.8);
  } else if (kind === 'drums') {
    // Roof rack with jerrycan, bedroll and spotlights
    g.use(rust); const y0 = roofY + 0.07, a0 = 1.02, a1 = cabEnd - 0.02;
    for (const y of [y0, y0 + 0.13]) rail([[X(a0), y, -0.66], [X(a0), y, 0.66], [X(a1), y, 0.66], [X(a1), y, -0.66], [X(a0), y, -0.66]], 0.013);
    for (let i = 0; i <= 5; i++) { const d = lerp(a0, a1, i / 5); rail([[X(d), y0, -0.66], [X(d), y0, 0.66]], 0.009); g.mirrorZ(() => rail([[X(d), y0 - 0.06, 0.66], [X(d), y0 + 0.13, 0.66]], 0.009)); }
    jerry(1.2, y0, 0.4); g.use(MAT.dark); for (const z of [-0.35, 0, 0.35]) g.at(X(0.98), y0 + 0.12, z, 0, 0, 0, () => g.lathe([[-0.06, 0.02], [-0.04, 0.07], [0.03, 0.082], [0.03, 0.07], [0.0, 0.0]], 16));
    g.use({ c: [0.2, 0.22, 0.23, 0], rough: 0.95, metal: 0 }).sheet(34, 18, (u, v) => { const a = v * 6.2832, r = 0.17 * (1 - 0.1 * Math.abs(Math.sin(u * 14))) * Math.sqrt(Math.max(1 - (2 * u - 1) ** 12, 0)); return [X(lerp(1.4, 2.42, u)), y0 + 0.16 + Math.sin(a) * r, 0.25 + Math.cos(a) * r * 1.7]; }, false);
    g.use(MAT.rope); for (let i = 0; i < 6; i++) { const d = 1.5 + i * 0.165; g.tube(Array.from({ length: 14 }, (_, k) => { const a = lerp(-0.4, Math.PI + 0.4, k / 13); return [X(d) + 0.03 * Math.sin(k), y0 + 0.15 + Math.sin(a) * 0.175, 0.25 + Math.cos(a) * 0.31]; }), 0.008, 5); }
    g.use(rust); g.mirrorZ(() => { rail([[X(bed0 + 0.05), 1.05, 0.76], [X(bed0 + 0.05), 1.5, 0.76], [X(bed1 - 0.1), 1.42, 0.76], [X(bed1 - 0.1), 1.05, 0.76]]); rail([[X(bed0 + 0.05), 1.24, 0.76], [X(bed1 - 0.1), 1.22, 0.76]], 0.013); rail([[X(3.3), 1.05, 0.76], [X(3.3), 1.45, 0.76]], 0.014); });
    rail([[X(bed0 + 0.05), 1.5, -0.76], [X(bed0 + 0.05), 1.5, 0.76]]);
    drum(3.72, 0.38, [0.24, 0.075, 0.03]); drum(3.72, -0.3, [0.2, 0.07, 0.035]); sacks(2.9, 0.65, 0.3, 1.15); missileCase(3.0, 0.8, -0.4);
    g.use({ c: [0.4, 0.4, 0.37, 0.3], rough: 0.45, metal: 0.7 }).at(X(3.95), 1.02, 0.86, 0, 0, Math.PI / 2, () => g.lathe([[0, 0], [0, 0.1], [0.24, 0.135], [0.24, 0.128], [0.02, 0.09]], 18, { wear: 0.4 }));
  }
  void cBed;
}

const tread = (x, a, r) => {
  if (r < WR * 0.93) return r;
  const row = Math.round((x + 0.12) / 0.045), k = Math.sin(a * 34 + (row % 2) * Math.PI) > -0.35 ? 1 : 0;
  return Math.abs(x) < 0.115 ? r - (k ? 0 : 0.013) : r - (Math.sin(a * 34) > 0 ? 0 : 0.01);
};
function tyre(g) {
  g.use(MAT.rubber).lathe([[-0.075, 0.205], [-0.105, 0.225], [-0.122, 0.27], [-0.12, 0.315], [-0.112, 0.352], [-0.094, WR - 0.004], [-0.05, WR], [-0.046, WR - 0.014], [-0.036, WR - 0.014], [-0.032, WR], [0.032, WR], [0.036, WR - 0.014], [0.046, WR - 0.014], [0.05, WR], [0.094, WR - 0.004], [0.112, 0.352], [0.12, 0.315], [0.122, 0.27], [0.105, 0.225], [0.075, 0.205]], 136, { mod: tread, smooth: 0.2, wear: 0 });
}
function spare(g, x, y, z) { g.at(x, y + 0.11, z, 0.02, 0, Math.PI / 2 + 0.03, () => { tyre(g); g.use(MAT.steel).lathe([[-0.02, 0.0], [-0.02, 0.21], [0.02, 0.21], [0.02, 0]], 24); }); }

function wheel(hub) {
  // Axle along local X; outer face at +X.
  const g = new Geo(); tyre(g);
  g.use(hub ? { c: [0.3, 0.26, 0.22, 0.8], rough: 0.6, metal: 0.2 } : { c: [0.12, 0.09, 0.07, 0.5], rough: 0.7, metal: 0.4 });
  g.lathe([[-0.08, 0.2], [-0.085, 0.213], [-0.075, 0.215], [-0.05, 0.19], [0.05, 0.19], [0.075, 0.215], [0.088, 0.213], [0.08, 0.2], [0.05, 0.178], [-0.05, 0.178], [-0.08, 0.2]], 40, { wear: 0.5 });
  const holes = Array.from({ length: hub ? 8 : 12 }, (_, i) => { const a = (i / (hub ? 8 : 12)) * 6.2832; return sd.circle(Math.cos(a) * 0.14, Math.sin(a) * 0.14, hub ? 0.022 : 0.017); });
  g.panel({ shape: sd.sub(sd.circle(0, 0, 0.182), ...holes), bounds: [-0.19, -0.19, 0.19, 0.19], step: 0.011, map: (a, b) => { const r = Math.hypot(a, b); return [0.035 + 0.03 * sstep(0.18, 0.13, r) - 0.03 * sstep(0.1, 0.07, r), b, -a]; }, thick: 0.008, bevel: 0.002, inner: MAT.dark });
  if (hub) g.use(MAT.chrome).at(0.035, 0, 0, 0, 0, 0, () => g.lathe([[0, 0.1], [0.02, 0.098], [0.045, 0.07], [0.056, 0.035], [0.058, 0]], 28));
  else { g.use(MAT.steel).at(0.03, 0, 0, 0, 0, 0, () => g.lathe([[0, 0.05], [0.05, 0.045], [0.06, 0.035], [0.062, 0]], 20, { wear: 0.6 })); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; g.at(0.035, Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0, 0, 0, () => g.lathe([[0, 0.012], [0.022, 0.012], [0.022, 0]], 6)); } }
  g.use(MAT.steel).lathe([[-0.09, 0], [-0.09, 0.15], [-0.03, 0.15], [-0.03, 0]], 24);
  return bakeAO(g, { rays: 32, dist: 0.25 });
}

function gunMount() {
  // Pivot at the top of the pedestal; barrel along +X.
  const g = new Geo(), st = { c: [0.06, 0.055, 0.05, 0.12], rough: 0.5, metal: 0.7 };
  g.use(st).box(0.62, 0.13, 0.11, 0.015).at(0.2, 0.07, 0, 0, 0, 0, () => g.box(0.24, 0.03, 0.09));
  g.lathe([[0.3, 0.045], [0.52, 0.045], [0.53, 0.032], [0.75, 0.032], [0.76, 0.022], [1.36, 0.02], [1.37, 0.033], [1.5, 0.036], [1.5, 0.012], [1.4, 0.01]], 18, { wear: 0.4 });
  for (let i = 0; i < 7; i++) g.at(0.54 + i * 0.03, 0, 0, 0, 0, 0, () => g.lathe([[0, 0.032], [0, 0.039], [0.012, 0.039], [0.012, 0.032]], 14));
  g.at(-0.34, 0.0, 0, 0, 0, 0, () => { g.box(0.05, 0.1, 0.08); g.mirrorZ(() => g.tube([[0, 0.0, 0.03], [-0.1, 0.02, 0.09], [-0.12, -0.12, 0.09]], 0.013, 7)); });
  g.use({ c: [0.09, 0.11, 0.055, 0.6], rough: 0.65, metal: 0.1 }).at(0.02, -0.06, 0.19, 0, 0, 0, () => g.box(0.3, 0.2, 0.15, 0.012));
  const plate = { c: [0.16, 0.12, 0.09, 0.9], rough: 0.7, metal: 0.3 };
  g.mirrorZ(() => g.use(plate).panel({ shape: sd.poly([[0.07, -0.26], [0.07, 0.3], [0.13, 0.34], [0.38, 0.34], [0.46, 0.24], [0.46, -0.16], [0.38, -0.26]]), bounds: [0.05, -0.28, 0.48, 0.36], step: 0.03, thick: 0.014, bevel: 0.004, map: (z, y) => [0.36 - z * 0.25 - y * 0.08, y + 0.06, z], flip: true }));
  g.use(st).tube([[0, -0.16, 0], [0, -0.03, 0]], 0.045, 12); g.mirrorZ(() => g.at(0, -0.03, 0.075, 0, 0, 0, () => g.box(0.12, 0.13, 0.015)));
  g.tube([[0.1, 0.06, -0.1], [0.36, 0.05, -0.25]], 0.012, 6);
  return bakeAO(g, { rays: 32, dist: 0.5 });
}

function launcher() {
  // Rail launcher set up beside the road in the final act.
  const g = new Geo(), ol = { c: [0.12, 0.14, 0.075, 0.6], rough: 0.7, metal: 0.1 };
  g.at(0, 0.95, 0, 0, 0, 0.42, () => {
    g.mirrorZ(() => g.use(MAT.steel).at(0, -0.17, 0.13, 0, 0, 0, () => g.box(2.6, 0.06, 0.05)));
    g.use(ol).lathe([[-1.35, 0.02], [-1.35, 0.1], [-1.25, 0.13], [0.9, 0.13], [1.2, 0.115], [1.5, 0.06], [1.62, 0.0]], 28, { wear: 0.4 });
    for (let i = 0; i < 4; i++) g.at(-1.12, 0, 0, (i / 4) * 6.2832 + 0.785, 0, 0, () => g.at(0, 0.22, 0, 0, 0, 0, () => g.box(0.32, 0.22, 0.012, 0.004)));
    g.use({ c: [0.45, 0.08, 0.03, 0.4], rough: 0.6, metal: 0 }).lathe([[0.86, 0.131], [0.94, 0.129]], 28);
  });
  g.use(MAT.steel).tube([[0.45, 0.98, 0], [0.95, 0, 0.6]], 0.03, 8).tube([[0.45, 0.98, 0], [0.95, 0, -0.6]], 0.03, 8).tube([[-0.3, 0.7, 0], [-0.8, 0, 0]], 0.035, 8);
  g.use(MAT.wood).at(-0.5, 0.18, 0.75, 0, 0.3, 0, () => g.box(0.7, 0.35, 0.45)); g.use(ol).at(-0.5, 0.42, 0.75, 0, 0.3, 0, () => g.box(0.34, 0.14, 0.26));
  return bakeAO(g, { rays: 36, dist: 0.8, ground: 0 });
}

if (isMainThread) {
  const only = process.argv[2];
  const jobs = [...Object.keys(TRUCKS), 'parts'].filter((j) => !only || j === only);
  await Promise.all(jobs.map((job) => new Promise((ok, bad) => new Worker(new URL(import.meta.url), { workerData: job }).on('exit', (c) => (c ? bad(new Error(`${job} failed`)) : ok())).on('error', bad))));
} else {
  const { writeModel } = await import('./lib/write.mjs');
  if (workerData === 'parts') {
    await writeModel(`${OUT}truck_parts.glb`, [
      { name: 'wheel', geo: wheel(false), lods: [9000, 1800, 300] }, { name: 'wheel_hub', geo: wheel(true), lods: [9000, 1800, 300] },
      { name: 'gun', geo: gunMount(), lods: [Infinity, 1200] }, { name: 'launcher', geo: launcher(), lods: [Infinity, 1200] },
    ]);
  } else {
    const { g, glass, door, hinge } = build(workerData);
    await writeModel(`${OUT}truck_${workerData}.glb`, [
      { name: 'body', geo: g, lods: [60000, 14000, 2600] }, { name: 'glass', geo: glass }, { name: 'door', geo: door, lods: [7000, 1500, 300], extras: { hinge } },
    ]);
  }
}
void Vector3;
