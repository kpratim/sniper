import { Color, DoubleSide, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, Vector3, Vector4, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import { atmos, skylight } from '../lighting/atmosphere.ts';
import { bend, slopeOn } from './scans.ts';
import type { PackedTex } from '../core/assets.ts';

const { attribute, texture, vec2, vec3, float, mix, smoothstep, positionGeometry, normalGeometry, positionLocal, positionWorld, cameraPosition, abs, uniform, sin, normalize, max, dot, pow, clamp, normalView } = tsl;

/** Triplanar lookup in the bind pose, so patterns stay fixed to the cloth. */
const tri = (noise: Texture, s: number, stretch: N = vec2(1, 1), off = 0, slant = 0) => {
  const w = abs(normalGeometry), k = w.x.add(w.y).add(w.z).add(0.001), at = positionGeometry, p = (slant ? at.add(vec3(0, at.x.mul(slant).add(at.z.mul(slant * 0.7)), 0)) : at).add(off).mul(s);
  return texture(noise, p.zy.mul(stretch)).mul(w.x).add(texture(noise, p.xz.mul(stretch)).mul(w.y)).add(texture(noise, p.xy.mul(stretch)).mul(w.z)).div(k);
};

/** Desert multicam: soft tan-to-olive ground with brown patches, dark twigs and pale flecks. `round`: 0 stretches the patches sideways, 1 leaves them round. */
function multicam(noise: Texture, round = 0): N {
  const k = 1 + round * 0.25, w = (x: number, y: number) => vec2(x + (1 - x) * round * 0.6, y + (1 - y) * round * 0.6), big = tri(noise, 1.35 * k, vec2(1, 1), 0, round * 0.35), mid = tri(noise, 2.7 * k, w(0.7, 1.5), 0.37, round * 0.35), fine = tri(noise, 5.2 * k, w(0.6, 1.9), 0.71, round * -0.3);
  let c: N = mix(vec3(0.31, 0.25, 0.155), vec3(0.17, 0.165, 0.09), smoothstep(0.4, 0.62, big.x));
  c = mix(c, vec3(0.235, 0.17, 0.1), smoothstep(0.53, 0.57, mid.x));
  c = mix(c, vec3(0.105, 0.115, 0.058), smoothstep(0.575, 0.6, mid.z).mul(0.85));
  c = mix(c, vec3(0.068, 0.046, 0.03), smoothstep(0.605, 0.625, fine.y));
  return mix(c, vec3(0.44, 0.37, 0.255), smoothstep(0.63, 0.65, fine.z).mul(0.85));
}

/** Wounds a figure can carry. Each is two vectors in `userData.wounds`: place on the standing figure and size, then the bullet's direction and a seed. */
export const WOUNDS = 3;
const NONE = new Vector4();
const perFigure = (i: number): N => uniform(new Vector4()).onObjectUpdate(({ object }: any) => object?.userData.wounds?.[i] ?? NONE);
/** Blood soaking through cloth, wider where the bullet came out, with runs below it. Returns x: how soaked, y: how thick, z: the hole. */
const soaked = (blot: N, fine: N): N => {
  let out: N = vec3(0);
  for (let i = 0; i < WOUNDS; i++) {
    const a = perFigure(i * 2), b = perFigure(i * 2 + 1), rel = positionGeometry.sub(a.xyz), along = dot(rel, b.xyz), off = rel.sub(b.xyz.mul(along)).toVar(), low = max(off.y.negate(), 0);
    const near = smoothstep(-0.17, -0.12, along).mul(smoothstep(0.36, 0.3, along)).mul(smoothstep(0.0, 0.004, a.w)), size = a.w.mul(smoothstep(0.02, 0.16, along).mul(0.45).add(1)).add(0.001);
    const d = tsl.length(vec3(off.x, off.y.mul(off.y.lessThan(0).select(0.6, 1.15)), off.z)), r = d.div(size).mul(blot.x.sub(0.5).mul(1.3).add(fine.x.sub(0.5).mul(0.7)).add(1));
    const side = tsl.length(vec2(off.x, off.z)).add(blot.y.sub(0.5).mul(0.035)), run = smoothstep(0.013, 0.005, abs(side.sub(b.w.mul(0.02)))).mul(smoothstep(size.mul(3.4), size.mul(1.2), low)).mul(smoothstep(0, 0.02, low));
    const wet = max(smoothstep(1.02, 0.72, r), run.mul(0.85)).mul(near), hole = smoothstep(0.0085, 0.005, tsl.length(off)).mul(near);
    out = max(out, vec3(wet, smoothstep(0.85, 0.2, r).mul(near), hole));
  }
  return out;
};

export interface ClothOptions { hero?: boolean; /** Real weave, ripstop threads and stitched webbing instead of coarse bumps: for Wren, who fills the screen. */ close?: boolean; tint?: Vector3; wounds?: boolean; /** Normal map of scanned twill. */ twill?: Texture }
/**
 * Everything on a person. Vertex channels: base rgb + camouflage mask; roughness, metal, occlusion, surface kind.
 * Kinds: 0 woven cloth, .25 webbing, .5 leather and rubber, .75 skin and hair, 1 eye. `hero` adds weave, pores and creases for close views.
 */
export function clothMaterial(noise: Texture, o: ClothOptions = {}) {
  const m = new MeshStandardNodeMaterial();
  const cEnc = attribute('color', 'vec4'), misc = attribute('_misc', 'vec4'), kind = misc.w, ao = misc.z.mul(0.7).add(0.3); // creases baked standing up must not read as holes once the body bends
  const base = cEnc.rgb.mul(cEnc.rgb), mask = cEnc.a.mul(cEnc.a);
  const flesh = smoothstep(0.62, 0.7, kind), cloth = smoothstep(0.42, 0.3, kind), eye = smoothstep(0.9, 0.97, kind);
  const wear = tri(noise, 2.1, vec2(1, 1), 0.2).toVar(), fine = tri(noise, 11, vec2(1, 1), 0.4).toVar();
  let col: N = mix(o.tint ? base.mul(uniform(o.tint)) : base, base, flesh);
  col = mix(col, multicam(noise, o.close ? 1 : 0).mul(base.x.div(0.21)), smoothstep(0.5, 0.95, mask));
  if (o.close) {
    // Checked desert scarf, where the pattern mask is near .3
    const c = positionGeometry, bent = fine.xy.sub(0.5).mul(1.6), a = c.x.add(c.z.mul(0.35)).mul(610).add(bent.x), b = c.y.add(c.x.mul(0.12)).mul(610).add(bent.y), far = max(tsl.fwidth(a), tsl.fwidth(b)), check = smoothstep(0.15, 0.55, sin(a).mul(sin(b)).add(sin(a.mul(2).add(b.mul(2))).mul(0.25))), scarf = smoothstep(0.16, 0.24, mask).mul(smoothstep(0.42, 0.36, mask));
    col = mix(col, col.mul(vec3(0.3, 0.27, 0.24)), mix(float(0.3), check, smoothstep(2.4, 0.9, far)).mul(scarf).mul(0.55));
  }
  // Cloth: uneven dye, sun-bleached where it faces up, sweat and grime down in the folds
  const up = max(normalGeometry.y, 0), dyed = col.mul(wear.x.mul(0.34).add(fine.y.mul(0.22)).add(0.72));
  const aged = mix(dyed.mul(mix(vec3(0.62, 0.56, 0.5), vec3(1, 1, 1), smoothstep(0.25, 0.8, ao))), dyed.mul(1.16).add(vec3(0.014, 0.011, 0.007)), up.mul(0.6));
  // Sweat darkens the back, chest and armpits; months of wear leave greasy patches.
  const hy = positionGeometry.y, sweat = smoothstep(0.98, 1.2, hy).mul(smoothstep(1.5, 1.34, hy)).mul(smoothstep(0.44, 0.62, wear.z.mul(0.65).add(fine.x.mul(0.35)))).mul(cloth);
  const worn = aged.mul(sweat.mul(0.36).oneMinus()).mul(smoothstep(0.5, 0.72, wear.w).mul(0.2).oneMinus());
  // Skin: weathered and dull rather than orange, with blotches, dirt in the creases and a flush where blood runs near.
  const tone = dot(col, vec3(0.3, 0.59, 0.11)), lived = mix(vec3(tone), col, 0.74).mul(vec3(0.94, 0.95, 1)), grime = smoothstep(0.46, 0.7, wear.y.mul(0.6).add(fine.z.mul(0.4)));
  const skin = lived.mul(fine.x.mul(0.36).add(wear.z.mul(0.24)).add(0.68)).mul(mix(vec3(1), vec3(0.7, 0.62, 0.54), grime.mul(0.55))).mul(mix(vec3(0.72, 0.6, 0.54), vec3(1), smoothstep(0.3, 0.8, ao)));
  col = mix(worn, skin, flesh);
  // Dust climbs from the boots and gathers at the knees
  const h = positionGeometry.y, dust = smoothstep(0.62, 0.02, h).mul(0.62).add(smoothstep(0.09, 0.0, abs(h.sub(0.5))).mul(0.2)).add(0.05).mul(smoothstep(0.22, 0.72, wear.y.mul(0.6).add(fine.z.mul(0.5)))).mul(flesh.oneMinus());
  col = mix(col, vec3(0.4, 0.29, 0.185), clamp(dust, 0, 0.6));
  let finish: N = col.mul(mix(ao.mul(0.55).add(0.45), float(1), eye)), rough: N = clamp(misc.x.add(fine.w.sub(0.5).mul(0.24).mul(eye.oneMinus())).add(cloth.mul(0.08)).add(flesh.sub(eye).mul(wear.x.sub(0.5).mul(0.3).add(0.05))).sub(sweat.mul(0.16)), 0.05, 1);
  if (o.wounds) {
    const w = soaked(wear, fine).toVar();
    finish = mix(finish, mix(finish.mul(vec3(0.3, 0.022, 0.018)).add(vec3(0.022, 0.0009, 0.0006)), vec3(0.024, 0.0011, 0.0009), w.y), w.x.mul(0.95)).mul(w.z.mul(0.9).oneMinus());
    rough = mix(rough, mix(float(0.55), float(0.22), w.y), w.x);
  }
  m.colorNode = finish;
  m.roughnessNode = rough; m.metalnessNode = misc.y; m.aoNode = ao.mul(skylight);
  // Light that enters skin comes back out redder and softens the shaded side.
  const sun = dot(normalView, tsl.cameraViewMatrix.mul(tsl.vec4(atmos.uSunDir, 0)).xyz);
  m.emissiveNode = base.mul(vec3(0.42, 0.12, 0.055)).mul(smoothstep(-0.55, 0.15, sun).mul(smoothstep(0.75, 0.05, sun))).mul(flesh.sub(eye)).mul(ao).mul(0.32);
  if (o.hero) {
    const weave = tri(noise, 19), crease = tri(noise, 3.6, vec2(0.45, 1.7), 0.13), rumple = tri(noise, 1.7, vec2(0.6, 1.5), 0.47), pore = tri(noise, 34, vec2(1, 1), 0.6);
    // Wrinkles are sharp ridges between soft hollows, so the noise is folded about its middle.
    const ridge = (n: N) => abs(n.sub(0.5)).mul(3.2).min(1).oneMinus().pow(2);
    // Twill: fine diagonal ribs, dropped before they shimmer.
    const p = positionGeometry, rib = p.x.add(p.z).mul(1500).add(p.y.mul(1900)), twill = sin(rib).mul(smoothstep(2.2, 0.8, tsl.fwidth(rib)));
    // One grid thread in every six millimetres, as in ripstop uniforms, and ribs across webbing.
    const thread = (v: N) => { const u = v.mul(165), f = abs(tsl.fract(u).sub(0.5)); return smoothstep(0.1, 0.02, f).mul(smoothstep(0.5, 0.2, tsl.fwidth(u))); }, web = smoothstep(0.1, 0.2, kind).mul(smoothstep(0.42, 0.34, kind)), ribs = p.y.mul(2600), close = !o.close ? null
      : ridge(crease.y).mul(0.0014).add(ridge(rumple.x).mul(0.0042)).add(weave.w.mul(0.0003)).add(twill.mul(0.00009)).add(max(thread(p.x.add(p.z.mul(0.7))), thread(p.y)).mul(0.00016)).mul(cloth.mul(web.oneMinus())).add(sin(ribs).mul(smoothstep(2.2, 0.8, tsl.fwidth(ribs))).mul(0.00016).add(weave.w.mul(0.00035)).add(ridge(rumple.x).mul(0.0012)).mul(web)).add(weave.w.mul(0.00045).add(ridge(crease.y).mul(0.0007)).mul(smoothstep(0.42, 0.48, kind)));
    const woven = close ?? weave.w.mul(0.0014).add(ridge(crease.y).mul(0.0026)).add(ridge(rumple.x).mul(0.0062)).add(twill.mul(0.00011)).mul(cloth).add(weave.w.mul(0.0011).mul(flesh.oneMinus()));
    const height = mix(woven, pore.x.mul(0.0006).add(weave.y.mul(0.0008)), flesh).mul(eye.oneMinus()).mul(misc.y.oneMinus()).toVar(), grain = o.twill ? slopeOn(o.twill, o.close ? 0.2 : 0.27).mul(cloth).mul(0.9) : vec2(0, 0);
    m.normalNode = tsl.Fn(() => { const s = vec2(tsl.dFdx(height), tsl.dFdy(height)).add(grain).toVar(); return bend(s.x, s.y); })();
  }
  return m;
}

/** Ghillie tufts: cards that the shader splits into jute threads, frayed toward the end, swinging with wind and with the wearer's movement. */
export function ghillieMaterial(noise: Texture) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide });
  // Across the card, seed, how loose the threads are, occlusion, and place along the card
  const cEnc = attribute('color', 'vec4'), misc = attribute('_misc', 'vec4'), across = cEnc.a, seed = misc.x, loose = misc.y, along = misc.w, flex = along.mul(along);
  const uSwing = uniform(new Vector3()), base = cEnc.rgb.mul(cEnc.rgb);
  const drift = texture(noise, vec2(seed.mul(7.3).add(across.mul(0.16)), along.mul(0.34).add(seed.mul(3.1)))), row = across.mul(mix(float(5), float(8), loose)).add(drift.x.sub(0.5).mul(along.mul(0.8).add(0.2)).mul(loose.mul(6).add(0.6))).toVar();
  const id = tsl.floor(row), f = abs(tsl.fract(row).sub(0.5)).mul(2).toVar(), own = tsl.fract(sin(id.mul(12.9898).add(seed.mul(78.233))).mul(43758.5453)).toVar(), wide = tsl.fwidth(row).toVar();
  // Every thread ends at its own length and thins toward it. Burlap stays whole until its frayed end.
  const end = mix(float(0.42), float(1), own.sqrt()), left = end.sub(along).toVar(), half = mix(float(1.08), mix(float(0.62), float(0.3), along), max(smoothstep(0.1, 0.45, loose), smoothstep(0.6, 0.8, along))).mul(own.mul(5.7).fract().mul(0.8).add(0.6)).mul(smoothstep(0, 0.22, left).mul(0.75).add(0.25)).toVar();
  const crisp = smoothstep(half.add(wide), half.sub(wide), f), cover = mix(crisp, half.min(1), smoothstep(0.35, 1.1, wide));
  m.opacityNode = cover.mul(smoothstep(-0.02, 0.02, left)); m.alphaHash = true;
  const round = f.mul(f).mul(0.5).oneMinus(), fibre = texture(noise, vec2(own.mul(9.1).add(seed), along.mul(2.6))), tone = own.mul(0.62).add(0.68);
  const lit = base.mul(tone).mul(round).mul(fibre.x.mul(0.6).add(0.72)).mul(mix(vec3(1), vec3(1.16, 1.08, 0.9), along)).mul(misc.z.mul(0.55).add(0.45));
  m.colorNode = lit;
  const view = normalize(cameraPosition.sub(positionWorld)), through = pow(max(dot(view, atmos.uSunDir.negate()), 0), 3).mul(0.22);
  m.emissiveNode = base.mul(vec3(1.1, 0.8, 0.5)).mul(through).mul(misc.z).mul(along);
  m.roughnessNode = float(0.96);
  m.aoNode = misc.z.mul(skylight);
  // Lit by the way the body below faces, not by the card, so a tuft shades as one soft mass from both sides.
  m.normalNode = normalize(tsl.normalViewGeometry);
  const p = positionGeometry, t = atmos.uTime, g = sin(t.mul(2.1).add(p.x.mul(9)).add(p.y.mul(5))).mul(0.6).add(sin(t.mul(5.7).add(p.z.mul(23)).add(p.x.mul(17))).mul(0.4));
  m.positionNode = tsl.Fn(() => {
    const sway = vec3(g.mul(0.02), abs(g).mul(0.006), sin(t.mul(3.3).add(p.x.mul(14))).mul(0.014)).add(uSwing).mul(flex).toVar();
    // The sway is slow, so carrying it into last frame's position too keeps the motion vector to real movement.
    tsl.positionPrevious.addAssign(sway);
    return positionLocal.add(sway);
  })();
  return Object.assign(m, { uSwing });
}

/** Gun metal, polymer and burlap on weapons. */
export function weaponMaterial(noise: Texture, paint: PackedTex) {
  const m = new MeshStandardNodeMaterial();
  const cEnc = attribute('color', 'vec4'), misc = attribute('_misc', 'vec4');
  const base = cEnc.rgb.mul(cEnc.rgb), n = tri(noise, 4.4), f = tri(noise, 26);
  const edge = smoothstep(0.55, 1.05, misc.w.mul(0.8).add(f.x.mul(0.45))).mul(misc.y);
  // Paint mask 1 marks parts too fine to hold dust, such as the scope rail.
  // Scanned paint: small scratches in the finish, laid on in the space of the weapon.
  const w = pow(abs(normalGeometry), vec3(4)), q = positionGeometry.mul(1 / 0.42), worn = texture(paint.c, q.zy).rgb.mul(w.x).add(texture(paint.c, q.xz).rgb.mul(w.y)).add(texture(paint.c, q.xy).rgb.mul(w.z)).div(w.x.add(w.y).add(w.z)), scratch = dot(worn.div(vec3(...paint.mean)), vec3(0.3, 0.59, 0.11)).mul(0.7).add(0.3);
  const dust = smoothstep(0.52, 0.85, n.x.add(misc.z.oneMinus().mul(0.35))).mul(0.4).mul(smoothstep(0.8, 0.95, cEnc.a).oneMinus());
  m.colorNode = mix(mix(base.mul(scratch).mul(f.y.mul(0.35).add(0.82)), vec3(0.36, 0.33, 0.29), edge.mul(0.6)), vec3(0.36, 0.265, 0.17), dust).mul(misc.z.mul(0.5).add(0.5));
  m.roughnessNode = clamp(misc.x.add(f.z.sub(0.5).mul(0.28)).add(dust.mul(0.5)), 0.12, 1);
  m.metalnessNode = misc.y.mul(dust.oneMinus());
  m.aoNode = misc.z.mul(skylight);
  const lean = slopeOn(paint.n, 0.42).mul(0.8); m.normalNode = bend(lean.x, lean.y);
  return m;
}

/** Coated scope glass: near-black with a violet-green sheen. */
export function lensMaterial() {
  const m = new MeshPhysicalNodeMaterial({ color: new Color(0.006, 0.006, 0.01), roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 });
  m.iridescence = 1; m.iridescenceIOR = 1.7; m.iridescenceThicknessRange = [260, 420];
  return m;
}
