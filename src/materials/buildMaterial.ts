// Surfaces for the maps that people built: painted steel, corrugated sheet, concrete, wood, cartons, sacking, facades, ground and sea.
import { DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector4, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import { atmos, skylight, staticVelocity } from '../lighting/atmosphere.ts';
import { skyLight } from '../lighting/panorama.ts';
import { along, around, bend, ground, leant, luma, type Scans } from './scans.ts';

const { attribute, texture, uv, vec2, vec3, vec4, float, abs, normalWorldGeometry, positionWorld, cameraPosition, cameraViewMatrix, normalize, smoothstep, mix, mrt, Fn, property, min, max, fwidth, pow, dot, length, floor, fract, exp, uniform, sqrt, mat2 } = tsl;

/** Every piece carries: colour; uv in metres on its own face; and the size of that face in metres. */
const tone = (): N => attribute('color', 'vec3'), size = (): N => attribute('dim', 'vec2');
/** Distance in metres to the nearest edge of the face. */
const edge = (): N => { const p = uv(), d = size(); return min(min(p.x, d.x.sub(p.x)), min(p.y, d.y.sub(p.y))); };
/** Noise laid on from three sides, in world space; `sy` stretches it upright, for streaks that run down. */
const tri = (t: Texture, s: number, sy = s, off = 0): N => {
  const w = abs(normalWorldGeometry), k = w.x.add(w.y).add(w.z), p = positionWorld.add(off);
  return texture(t, p.zy.mul(vec2(s, sy))).mul(w.x).add(texture(t, p.xz.mul(s)).mul(w.y)).add(texture(t, p.xy.mul(vec2(s, sy))).mul(w.z)).div(k);
};
/** Splits a pair for functions that take two numbers. */
const both = (v: N): [N, N] => [v.x, v.y];
const still = (m: any) => { m.mrtNode = mrt({ velocity: staticVelocity }); return m; };
const make = (o: any = {}) => still(new MeshStandardNodeMaterial(o)) as MeshStandardNodeMaterial;

export interface Surfaces { paint: MeshStandardNodeMaterial; sheet: MeshStandardNodeMaterial; concrete: MeshStandardNodeMaterial; wood: MeshStandardNodeMaterial; carton: MeshStandardNodeMaterial; sack: MeshStandardNodeMaterial; glass: MeshStandardNodeMaterial; dark: MeshStandardNodeMaterial; facade: MeshStandardNodeMaterial; lamp: MeshBasicNodeMaterial }

export function surfaces(noise: Texture, scans: Scans): Surfaces {
  /** A map loads only the scans it needs; a surface it never shows falls back to paint. */
  const scan = (n: keyof Scans) => scans[n] ?? scans.paint, slopeOf = (h: N): N => vec2(tsl.dFdx(h), tsl.dFdy(h));
  /** Paint that chips at the edges and lets rust run down from there. `ribs` adds a profile in metres. */
  const steel = (ribbed: boolean, rusty: number) => {
    const m = make(), pR = property('float', 'steelR'), pA = property('float', 'steelA'), pN = property('vec3', 'steelN'), pS = property('vec2', 'steelS');
    m.colorNode = Fn(() => {
      // Corrugated sheet runs along the face; flat paint is laid on from three sides.
      const flat = ribbed ? null : around(scans.paint, 1.7), rib = ribbed ? along(scan('iron'), 4.2, uv()) : null, scanned = (flat ?? rib)!, shade = luma(scanned.ratio).toVar();
      if (flat) pN.assign(flat.lean.mul(0.8)); if (rib) pS.assign(rib.slope.mul(1.25)); pA.assign(scanned.ao);
      const chip = flat ? smoothstep(1.35, 2.3, flat.ratio.x.div(max(flat.ratio.y, 0.05))).toVar() : float(0);
      const big = tri(noise, 0.11, 0.09).toVar(), mid = tri(noise, 0.8, 0.8, 3.1).toVar(), small = tri(noise, 4.3, 4.3, 1.7).toVar(), run = tri(noise, 1.9, 0.13, 7.3).toVar(), e = edge().toVar();
      const wear = smoothstep(0.09, 0.0, e.add(small.x.sub(0.5).mul(0.16))), n = big.x.mul(0.45).add(mid.x.mul(0.4)).add(small.y.mul(0.22)).add(wear.mul(0.16)).add(tri(noise, 0.031, 0.043, 11.3).y.sub(0.5).mul(0.42)).add(rusty - 0.1).toVar(); // the widest noise keeps rust from repeating along a wall
      const rust = max(smoothstep(0.66, 0.74, n), chip.mul(0.75)).toVar(), stain = smoothstep(0.52, 0.8, n.mul(0.62).add(run.x.mul(0.42))).toVar();
      const col = tone().mul(run.y.mul(0.32).add(0.82)).mul(big.y.mul(0.3).add(0.84)).mul(mix(float(1), shade, 0.8)).toVar();
      col.assign(mix(col, vec3(dot(col, vec3(0.33))).mul(1.15).add(0.015), big.z.mul(0.38)));
      col.assign(mix(col, col.mul(vec3(0.62, 0.36, 0.22)).add(vec3(0.02, 0.008, 0.003)), stain.mul(0.6)));
      col.assign(mix(col, mix(vec3(0.075, 0.032, 0.018), vec3(0.17, 0.062, 0.024), small.z).mul(mid.z.mul(0.5).add(0.72)).mul(shade.mul(0.5).add(0.5)), rust));
      // Dirt gathers near the foot of every upright part.
      col.mulAssign(mix(float(0.72), float(1), smoothstep(0, 0.35, uv().y.add(mid.w.mul(0.2)))));
      pR.assign(mix(scanned.rough.mul(0.7).add(0.1).add(big.y.mul(0.16)), float(0.9), max(rust, stain.mul(0.5))));
      return col;
    })();
    m.roughnessNode = pR; m.metalnessNode = float(0); m.aoNode = pA.mul(skylight);
    m.normalNode = ribbed ? bend(...both(pS.add(slopeOf(tri(noise, 1.3).x.mul(0.004))))) : leant(pN);
    return m;
  };
  const paint = steel(false, 0.02), sheet = steel(true, 0.05);

  /** Scanned concrete with form lines, washed down by rain. */
  const concrete = make(), cN = property('vec3', 'concN'), cR = property('float', 'concR'), cA = property('float', 'concA');
  concrete.colorNode = Fn(() => {
    const c = around(scan('concrete'), 2.3), big = tri(noise, 0.09).toVar(), run = tri(noise, 0.9, 0.08, 2.2), small = tri(noise, 2.7);
    const upright = smoothstep(0.6, 0.3, abs(normalWorldGeometry.y)), stain = smoothstep(0.42, 0.78, run.x.mul(0.6).add(big.y.mul(0.5))).mul(upright);
    cN.assign(c.lean); cR.assign(c.rough.mul(0.5).add(0.48)); cA.assign(c.ao);
    return tone().mul(mix(vec3(luma(c.ratio)), c.ratio, 0.6)).mul(big.x.mul(0.6).add(0.68)).mul(small.y.mul(0.16).add(0.92)).mul(stain.mul(0.5).oneMinus());
  })();
  concrete.normalNode = leant(cN); concrete.roughnessNode = cR; concrete.aoNode = cA.mul(skylight);

  /** Scanned boards along the length of the face, nailed to a frame round its edge. */
  const wood = make(), wS = property('vec2', 'woodS'), wR = property('float', 'woodR'), wA = property('float', 'woodA');
  wood.colorNode = Fn(() => {
    // Each size of crate starts at another place in the scan, so that no two kinds look alike.
    const at = uv().add(floor(size().mul(7.3)).mul(vec2(0.37, 0.31))).toVar(), b = along(scan('planks'), 1.5, at), rim = smoothstep(0.105, 0.095, edge()).toVar(), big = tri(noise, 0.5).toVar();
    wS.assign(b.slope); wR.assign(b.rough.mul(0.6).add(0.34)); wA.assign(b.ao);
    const col = tone().mul(mix(vec3(luma(b.ratio)), b.ratio, 0.7)).mul(mix(float(1), float(1.14), rim)).toVar(); col.assign(mix(col, vec3(dot(col, vec3(0.33))).mul(0.8), big.x.mul(0.55)));
    return col.mul(smoothstep(0.13, 0.1, edge()).sub(smoothstep(0.1, 0.085, edge())).mul(0.5).oneMinus());
  })();
  wood.normalNode = bend(...both(wS.add(slopeOf(smoothstep(0.106, 0.098, edge()).mul(0.012))))); wood.roughnessNode = wR; wood.aoNode = wA.mul(skylight);

  /** Stacked boxes: brown board with tape, a label here and there. */
  const carton = make();
  carton.colorNode = Fn(() => {
    const c = uv().div(vec2(0.62, 0.4)).toVar(), id = floor(c).toVar(), f = fract(c).toVar(), r = texture(noise, id.mul(vec2(0.137, 0.271)).add(positionWorld.x.floor().mul(0.03))).toVar(), big = tri(noise, 1.1);
    const seam = max(smoothstep(0.025, 0.008, min(f.x, f.x.oneMinus())), smoothstep(0.035, 0.012, min(f.y, f.y.oneMinus()))), tape = smoothstep(0.06, 0.05, abs(f.y.sub(0.5))).mul(0.4), label = smoothstep(0.02, 0, abs(f.x.sub(0.72)).sub(0.13)).mul(smoothstep(0.02, 0, abs(f.y.sub(0.3)).sub(0.12))).mul(r.z.greaterThan(0.5).select(1, 0));
    const col = tone().mul(r.x.mul(0.55).add(0.68)).mul(big.x.mul(0.35).add(0.8)).toVar(); col.assign(mix(col, col.mul(vec3(1.35, 1.2, 0.95)), tape)); col.assign(mix(col, vec3(0.62, 0.61, 0.57), label));
    return col.mul(seam.mul(0.72).oneMinus());
  })();
  carton.roughnessNode = float(0.8); carton.aoNode = skylight;

  const sack = make(), sN = property('vec3', 'sackN'), sR = property('float', 'sackR'), sA = property('float', 'sackA');
  sack.colorNode = Fn(() => { const b = around(scan('burlap'), 0.42), lump = tri(noise, 2.2); sN.assign(b.lean.add(vec3(lump.x.sub(0.5), 0, lump.z.sub(0.5)).mul(0.5))); sR.assign(b.rough.mul(0.3).add(0.68)); sA.assign(b.ao); return tone().mul(tri(noise, 1.7).x.mul(0.5).add(0.68)).mul(b.ratio.mul(0.8).add(0.2)); })();
  sack.normalNode = leant(sN); sack.roughnessNode = sR; sack.aoNode = sA.mul(skylight);

  const glass = make({ side: DoubleSide }); glass.colorNode = tone().mul(tri(noise, 0.7).x.mul(0.6).add(0.5)); glass.roughnessNode = tri(noise, 1.1).y.mul(0.3).add(0.05); glass.metalnessNode = float(0); glass.aoNode = skylight;
  /** Rubber, tar and roofing felt. */
  const dark = make(), dN = property('vec3', 'darkN'), dR = property('float', 'darkR');
  dark.colorNode = Fn(() => { const f = around(scan('felt'), 11); dN.assign(f.lean); dR.assign(f.rough.mul(0.6).add(0.3)); return tone().mul(tri(noise, 0.17).x.mul(0.7).add(0.65)).mul(tri(noise, 1.3, 1.3, 5.7).y.mul(0.35).add(0.82)).mul(luma(f.ratio).mul(0.55).add(0.45)); })();
  dark.normalNode = leant(dN); dark.roughnessNode = dR; dark.aoNode = skylight;

  /** Buildings in the distance: rows of windows, floor lines and stains. */
  const facade = make(), glassy = property('float', 'facadeGlass'), fS = property('vec2', 'facadeS'), fR = property('float', 'facadeR');
  facade.colorNode = Fn(() => {
    const p = uv().toVar(), d = size(), up = smoothstep(0.7, 0.9, normalWorldGeometry.y).toVar(), cell = p.div(vec2(3.1, 3.4)).toVar(), id = floor(cell).toVar(), f = fract(cell).toVar();
    const inFace = smoothstep(0.8, 1.2, p.y).mul(p.y.lessThan(d.y.sub(0.9)).select(1, 0)), pane = smoothstep(0.02, 0, abs(f.x.sub(0.5)).sub(0.33)).mul(smoothstep(0.02, 0, abs(f.y.sub(0.52)).sub(0.24))).mul(inFace).mul(up.oneMinus()).toVar();
    const bars = max(smoothstep(0.02, 0.008, abs(fract(f.x.mul(4)).sub(0.5))), smoothstep(0.03, 0.01, abs(f.y.sub(0.55)))), r = texture(noise, id.mul(vec2(0.173, 0.311)).add(positionWorld.y.mul(0))).toVar(), big = tri(noise, 0.05), run = tri(noise, 0.5, 0.05, 4);
    const brick = along(scan('brick'), 1.5, p); fS.assign(brick.slope.mul(up.oneMinus()).mul(pane.oneMinus())); fR.assign(brick.rough.mul(0.4).add(0.55));
    const wall = tone().mul(big.x.mul(0.6).add(0.68)).mul(run.x.mul(0.4).add(0.76)).mul(mix(luma(brick.ratio), float(1), up)).toVar(); wall.mulAssign(smoothstep(0.012, 0.03, f.y).mul(0.2).add(0.8)); wall.assign(mix(wall, vec3(0.17, 0.165, 0.16).mul(big.y.mul(0.7).add(0.6)), up));
    glassy.assign(pane.mul(bars.oneMinus())); return mix(wall, mix(vec3(0.02, 0.026, 0.032), vec3(0.1, 0.1, 0.095), r.x.mul(r.y)), glassy);
  })();
  facade.roughnessNode = mix(fR, float(0.14), glassy); facade.normalNode = bend(...both(fS));

  const lamp = still(new MeshBasicNodeMaterial()) as MeshBasicNodeMaterial; lamp.colorNode = tone(); (lamp as any).toneMapped = false;
  return { paint, sheet, concrete, wood, carton, sack, glass, dark, facade, lamp };
}

/** The floor of the hall, the yard in front of it and the town around. `contact` holds the shade under things, over the area in `span` (x, z, width, depth). */
export function yardMaterial(noise: Texture, scans: Scans, contact: Texture, span: [number, number, number, number], hall: { x0: number; x1: number; front: number; back: number }) {
  const m = make(), pR = property('float', 'yardR'), pA = property('float', 'yardA'), pN = property('vec3', 'yardN'), box = uniform(new Vector4(...span));
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), far = length(positionWorld.sub(cameraPosition)).toVar(), detail = smoothstep(2600, 500, far);
    const a = texture(noise, p.div(83)).toVar(), b = texture(noise, p.div(19).add(a.xy.mul(0.3))).toVar(), c = texture(noise, p.div(3.7)).toVar(), g = texture(noise, p.mul(1.9)).toVar();
    // Each scan is read twice, at sizes that never line up, so that its repeat does not show from the roof.
    const read = (t: Scans['paint'], m: number) => { const one = ground(t, m, p), two = ground(t, m * 2.7, p.yx); return { ...one, ratio: mix(luma(one.ratio), luma(two.ratio), b.z.mul(0.6).add(0.1)).toVar() }; };
    const tarred = read(scans.asphalt ?? scans.paint, 3), slabbed = read(scans.floor ?? scans.paint, 2.4);
    const inHall = smoothstep(hall.x0 - 0.1, hall.x0 + 0.1, p.x).mul(smoothstep(hall.x1 + 0.1, hall.x1 - 0.1, p.x)).mul(smoothstep(hall.back - 0.1, hall.back + 0.1, p.y)).mul(smoothstep(hall.front + 0.5, hall.front + 0.3, p.y)).toVar();
    const yard = smoothstep(62, 58, abs(p.x)).mul(smoothstep(-644, -640, p.y)).mul(smoothstep(-556, -560, p.y)).toVar();
    // Cast slabs, five metres square, with tar in the joints.
    const s = abs(fract(p.div(5).add(c.xy.mul(0.004))).sub(0.5)).mul(5), joint = smoothstep(2.455, 2.485, max(s.x, s.y)).mul(max(yard, inHall)), slab = texture(noise, floor(p.div(5)).mul(vec2(0.171, 0.293))).x;
    const tar = vec3(0.075, 0.076, 0.08).mul(b.y.mul(0.5).add(0.75)).mul(g.x.mul(0.5).add(0.75)), cast = vec3(0.3, 0.29, 0.27).mul(slab.mul(0.5).add(0.72)).mul(b.x.mul(0.45).add(0.75)), floorC = vec3(0.27, 0.262, 0.25).mul(slab.mul(0.3).add(0.82)).mul(b.y.mul(0.5).add(0.7));
    const field = mix(vec3(0.115, 0.125, 0.055), vec3(0.2, 0.165, 0.09), a.x).mul(c.x.mul(0.5).add(0.72)), out = smoothstep(260, 620, length(p.sub(vec2(0, -430)))).toVar();
    const paved = max(yard, inHall).toVar(), col = mix(mix(tar, cast, yard), floorC, inHall).mul(mix(tarred.ratio, slabbed.ratio.mul(0.8).add(0.2), paved)).toVar(); col.assign(mix(col, field, out)); col.mulAssign(joint.mul(0.68).oneMinus());
    // Oil, tyre dust and rust that has washed out of things that stood here
    col.assign(mix(col, col.mul(vec3(0.42, 0.38, 0.34)), smoothstep(0.56, 0.86, b.z.mul(0.7).add(c.z.mul(0.35))).mul(out.oneMinus()).mul(0.6)));
    // Yellow lines on the floor and white ones in the yard, worn through
    const worn = smoothstep(0.36, 0.5, g.y.mul(0.5).add(c.x.mul(0.5))), band = (v: N, at: number, w: number) => smoothstep(w, w - 0.03, abs(v.sub(at)));
    const lines = max(max(band(p.y, -607.7, 0.07), band(p.y, -623, 0.06)), max(band(p.x, -22, 0.06), band(p.x, 22, 0.06))).mul(inHall), bays = band(fract(p.x.div(4.2)).mul(4.2), 2.1, 0.07).mul(smoothstep(-586.5, -586.6, p.y)).mul(smoothstep(-592.1, -592, p.y)).mul(yard).mul(smoothstep(30, 29.9, abs(p.x)));
    col.assign(mix(col, vec3(0.5, 0.35, 0.05), lines.mul(worn).mul(0.75))); col.assign(mix(col, vec3(0.5, 0.5, 0.48), bays.mul(worn).mul(0.6)));
    // Puddles in the low parts outside
    const pool = a.z.mul(0.35).add(b.w.mul(0.5)).add(b.x.mul(0.3)).toVar(), wet = smoothstep(0.73, 0.77, pool).mul(inHall.oneMinus()).mul(out.oneMinus()).toVar(), damp = smoothstep(0.52, 0.74, pool).mul(inHall.oneMinus());
    col.mulAssign(damp.mul(0.26).oneMinus()); col.assign(mix(col, col.mul(0.5), wet)); pR.assign(mix(mix(mix(tarred.rough, slabbed.rough, paved).mul(0.5).add(0.45), float(0.55), damp.mul(0.6)), float(0.1), wet)); pR.assign(mix(pR, slabbed.rough.mul(0.5).add(0.22).add(c.y.mul(0.25)), inHall));
    pN.assign(normalize(vec3(0, 1, 0).add(mix(tarred.lean, slabbed.lean, paved).mul(detail).mul(wet.oneMinus()))));
    const q = p.sub(box.xy).div(box.zw), on = smoothstep(0, 0.01, min(min(q.x, q.x.oneMinus()), min(q.y, q.y.oneMinus()))); pA.assign(mix(float(1), texture(contact, q).x, on));
    return col.mul(pA.mul(0.45).add(0.55));
  })();
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(pN, 0)).xyz); m.roughnessNode = pR; m.aoNode = pA.mul(skylight); return m;
}

/** Plate deck: scanned tread plate, welds every few metres, worn paint and rust. */
export function deckMaterial(noise: Texture, scans: Scans, base: [number, number, number], contact: Texture | null, span: [number, number, number, number] = [0, 0, 1, 1]) {
  const m = make(), pR = property('float', 'deckR'), pA = property('float', 'deckA'), pN = property('vec3', 'deckN'), box = uniform(new Vector4(...span)), p = positionWorld.xz;
  m.colorNode = Fn(() => {
    const a = texture(noise, p.div(23)).toVar(), b = texture(noise, p.div(4.1).add(a.xy.mul(0.2))).toVar(), c = texture(noise, p.mul(1.7)).toVar(), s = abs(fract(p.div(vec2(6, 2.4))).sub(0.5)).mul(vec2(6, 2.4)), weld = max(smoothstep(2.96, 2.985, s.x), smoothstep(1.17, 1.19, s.y));
    const tread = ground(scans.plate ?? scans.paint, 0.8, p), shade = luma(tread.ratio).mul(0.62).add(0.38).toVar(); pN.assign(tread.lean);
    const n = a.x.mul(0.42).add(b.x.mul(0.42)).add(c.x.mul(0.22)).add(weld.mul(0.08)), rust = smoothstep(0.6, 0.72, n).toVar(), col = vec3(...base).mul(b.y.mul(0.45).add(0.76)).mul(a.y.mul(0.35).add(0.82)).toVar();
    col.assign(mix(col, mix(vec3(0.06, 0.028, 0.016), vec3(0.15, 0.058, 0.024), c.y), rust.mul(0.85))); col.mulAssign(shade); col.mulAssign(weld.mul(0.4).oneMinus()); pR.assign(mix(tread.rough.mul(0.5).add(0.25), float(0.88), rust));
    if (contact) { const q = p.sub(box.xy).div(box.zw); pA.assign(texture(contact, q).x); } else pA.assign(1);
    return col.mul(pA.mul(0.45).add(0.55));
  })();
  m.normalNode = leant(pN); m.roughnessNode = pR; m.aoNode = pA; return m;
}

/** Open water: trains of waves with sharp crests, the photographed sky in the surface, light through the crests, and foam. `foam` gives the distance to the nearest hull in metres. */
export function seaMaterial(noise: Texture, foam: (p: N) => N) {
  const m = still(new MeshBasicNodeMaterial()) as MeshBasicNodeMaterial, t = atmos.uTime, WIND = 1.15;
  // Wave length in metres, turn away from the wind, steepness. Longer waves travel faster, as they do on deep water.
  const TRAINS = [[74, 0.1, 0.05], [47, -0.42, 0.06], [31, 0.55, 0.07], [19, -0.15, 0.085], [12.5, 0.8, 0.085], [8.1, -0.75, 0.09], [5.3, 0.3, 0.095], [3.4, -1.1, 0.09], [2.2, 0.95, 0.08], [1.45, -0.35, 0.07]];
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), view = positionWorld.sub(cameraPosition).toVar(), far = length(view).toVar(), v = view.div(far).toVar();
    // Slow noise bends the crests and makes some patches rougher than others, so that no pattern repeats.
    const bend = texture(noise, p.div(310).add(t.mul(0.0007))).toVar(), patch = texture(noise, p.div(71).add(bend.xy.mul(0.3)).add(vec2(t.mul(0.004), t.mul(0.003)))).toVar(), gust = patch.z.mul(0.7).add(bend.z.mul(0.6)).add(0.35).toVar();
    const slope = vec2(0, 0).toVar(), height = float(0).toVar(), lost = float(0).toVar();
    TRAINS.forEach(([long, turn, steep], i) => {
      const k = (2 * Math.PI) / long, dir = vec2(Math.cos(WIND + turn), Math.sin(WIND + turn)), phase = dot(p, dir).mul(k).add(t.mul(Math.sqrt(9.81 * k))).add((i % 2 ? patch.x : bend.y).mul(i % 2 ? 9 : 14)).add((i % 3 ? bend.x : patch.y).mul(6)).toVar();
      // A wave too small to be drawn from here only makes the surface rougher.
      const seen = smoothstep(2.6, 0.7, fwidth(phase)).toVar(), crest = exp(phase.sin().sub(1).mul(1.3)).toVar();
      slope.addAssign(dir.mul(crest.mul(phase.cos()).mul(steep * 1.9).mul(seen).mul(gust))); height.addAssign(crest.sub(0.42).mul(seen).mul(steep * 6)); lost.addAssign(seen.oneMinus().mul(steep * steep));
    });
    const q = p.mul(mat2(0.8, 0.6, -0.6, 0.8)), small = texture(noise, q.div(5.7).add(vec2(t.mul(0.03), t.mul(0.041)))).toVar(), tiny = texture(noise, p.div(1.9).add(vec2(t.mul(-0.05), t.mul(0.07)))).toVar(), near = smoothstep(500, 40, far);
    slope.addAssign(small.xy.sub(0.5).mul(0.16).add(tiny.yx.sub(0.5).mul(0.14)).mul(near));
    // Seen almost edge-on, only the sides of the waves that face the viewer show. Both limits are soft, so that they leave no edges.
    const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), g = dot(n, v.negate()).toVar(), graze = g.add(sqrt(g.mul(g).add(lost.mul(0.5)).add(0.012))).mul(0.5).min(1).toVar(), fres = float(0.02).add(float(0.98).mul(pow(graze.oneMinus(), 5))).mul(0.78).toVar();
    const r = v.sub(n.mul(g.negate().mul(2))).toVar(); r.y.assign(sqrt(r.y.mul(r.y).add(lost.mul(0.6)).add(0.0025))); const sky = min(skyLight(normalize(r), float(3).add(smoothstep(0, 0.03, lost).mul(2))), vec3(4)).toVar();
    const lift = smoothstep(-0.5, 1.5, height).toVar(), deep = mix(vec3(0.007, 0.034, 0.056), vec3(0.016, 0.092, 0.108), lift).mul(1.3).toVar();
    const col = mix(deep, sky, fres).toVar();
    // Sun glitter
    const h = normalize(atmos.uSunDir.sub(v)), spec = pow(max(dot(n, h), 0), mix(float(180), float(900), near)); col.addAssign(atmos.uSunColor.mul(spec.mul(9)));
    // Foam: a broken collar at the hull, and whitecaps where crests meet
    const d = foam(p).toVar(), lace = small.x.mul(0.6).add(tiny.z.mul(0.5)).toVar(), collar = smoothstep(2.6, 0, d.add(patch.x.sub(0.5).mul(3)).add(lace.mul(1.6))), caps = smoothstep(1.15, 2.1, height.mul(gust).add(lace.mul(1.1))).mul(smoothstep(0.38, 0.75, lace));
    col.assign(mix(col, vec3(0.72, 0.78, 0.8), max(collar.mul(0.75), caps.mul(0.7)).mul(smoothstep(3000, 700, far))));
    // The hull keeps the sky off the water beside it.
    return col.mul(smoothstep(-1, 9, d).mul(0.45).add(0.55));
  })();
  return m;
}
