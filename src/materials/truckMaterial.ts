import { MeshStandardNodeMaterial, Vector3, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import type { PackedTex } from '../core/assets.ts';
import { around, bend, luma } from './scans.ts';

const { attribute, texture, vec2, vec3, float, mix, smoothstep, positionLocal, normalLocal, uniform, abs, max, clamp, saturate, Fn, property, normalWorldGeometry } = tsl;

export interface PaintUniforms { seed: N; rust: N; dust: N; burnt: N }
export const paintUniforms = (seed: number, rust: number, dust: number): PaintUniforms => ({
  seed: uniform(new Vector3(seed * 3.17, seed * 1.31, seed * 2.23)), rust: uniform(rust), dust: uniform(dust), burnt: uniform(0),
});

/** Layered metal: paint chips to primer, primer to rust; dust gathers low, on top and in seams. */
export function truckMaterial(noise: Texture, u: PaintUniforms, scan: PackedTex, part: 'body' | 'wheel' | 'gun' = 'body') {
  const m = new MeshStandardNodeMaterial();
  const cEnc = attribute('color', 'vec4'), misc = attribute('_misc', 'vec4');
  const pR = property('float', 'paintRough'), pM = property('float', 'paintMetal'), pS = property('vec2', 'paintSlope');

  const tri = (p: N, s: number, sy = s) => {
    const w = abs(normalLocal).toVar();
    const k = w.x.add(w.y).add(w.z);
    return texture(noise, p.zy.mul(vec2(s, sy))).mul(w.x).add(texture(noise, p.xz.mul(vec2(s, s))).mul(w.y)).add(texture(noise, p.xy.mul(vec2(s, sy))).mul(w.z)).div(k);
  };

  m.colorNode = Fn(() => {
    const base = cEnc.rgb.mul(cEnc.rgb).toVar(), mask = cEnc.a.mul(cEnc.a).toVar();
    const ao = misc.z, wear = misc.w;
    const p = positionLocal.add(u.seed).toVar();
    const big = tri(p, 0.42).toVar(), mid = tri(p, 1.7).toVar(), fine = tri(p, 7.5).toVar(), streak = tri(p, 3.6, 0.38).toVar();

    // Sun-faded paint with stains running down
    const fade = smoothstep(0.25, 0.8, big.y).mul(0.5);
    const paint = mix(base, base.mul(0.55).add(vec3(0.2, 0.185, 0.16)), fade.mul(mask).mul(0.75)).toVar();
    paint.mulAssign(streak.x.mul(0.5).add(0.72));
    paint.mulAssign(fine.y.mul(0.24).add(0.88));
    // Scanned paint: scratches, chips and an uneven gloss
    const skin = around(scan, part === 'gun' ? 0.6 : 1.5, positionLocal, normalLocal), chip = smoothstep(1.35, 2.3, skin.ratio.x.div(tsl.max(skin.ratio.y, 0.05))).mul(mask);
    paint.mulAssign(luma(skin.ratio).mul(0.8).add(0.2)); pS.assign(vec2(tsl.dot(skin.lean, tsl.dFdx(positionLocal)), tsl.dot(skin.lean, tsl.dFdy(positionLocal))).negate());

    const low = part === 'body' ? smoothstep(0.95, 0.35, positionLocal.y) : float(part === 'wheel' ? 0.42 : 0.05);
    const n = big.x.mul(0.55).add(mid.x.mul(0.33)).add(fine.x.mul(0.2)).toVar();
    const drive = n.add(wear.mul(0.2)).add(ao.oneMinus().mul(0.16)).add(low.mul(0.1)).add(u.rust.sub(0.5)).toVar();
    const rust = max(smoothstep(0.715, 0.76, drive).mul(mask), chip.mul(0.7)).toVar();
    const primer = smoothstep(0.675, 0.695, drive).mul(mask).mul(rust.oneMinus());
    const scuff = smoothstep(0.62, 0.95, wear.mul(0.75).add(fine.z.mul(0.5))).mul(mask).mul(rust.oneMinus());
    const rustCol = mix(vec3(0.065, 0.027, 0.015), vec3(0.2, 0.074, 0.03), smoothstep(0.25, 0.8, fine.x.mul(0.6).add(mid.y.mul(0.5)))).mul(mid.z.mul(0.5).add(0.72));
    const col = mix(paint, vec3(0.24, 0.13, 0.085), primer.mul(0.7)).toVar();
    col.assign(mix(col, vec3(0.27, 0.23, 0.19), scuff.mul(0.55)));
    // Rust bleeding below the patches
    col.assign(mix(col, col.mul(vec3(0.72, 0.4, 0.24)), smoothstep(0.56, 0.73, drive).mul(streak.y).mul(0.75).mul(mask)));
    col.assign(mix(col, rustCol, rust));

    const up = part === 'wheel' ? float(0.1) : saturate(normalWorldGeometry.y);
    const dust = saturate(low.mul(0.72).add(up.mul(0.62)).add(ao.oneMinus().mul(0.42)).add(big.z.mul(0.5)).sub(0.55).add(mid.w.sub(0.5).mul(0.35))).mul(u.dust).toVar();
    col.assign(mix(col, vec3(0.4, 0.285, 0.175).mul(fine.z.mul(0.3).add(0.82)), clamp(dust, 0, 0.88)));

    // Fire damage: soot, then pale ash and bare scale on the hottest panels
    const ash = smoothstep(0.5, 0.75, mid.x.mul(0.6).add(big.y.mul(0.5)));
    col.assign(mix(col, mix(vec3(0.016, 0.014, 0.013), vec3(0.15, 0.085, 0.055), ash.mul(0.65)), u.burnt));

    pR.assign(mix(mix(mix(misc.x.mul(0.6).add(skin.rough.mul(0.4)), float(0.9), rust), float(0.97), clamp(dust, 0, 1)), float(0.95), u.burnt));
    pM.assign(misc.y.mul(rust.oneMinus()).mul(dust.oneMinus()).mul(u.burnt.oneMinus()));
    return col.mul(ao.mul(0.45).add(0.55));
  })();
  m.roughnessNode = pR;
  m.metalnessNode = pM;
  m.aoNode = misc.z;
  m.normalNode = bend(pS.x, pS.y);
  return m;
}

export function glassMaterial(noise: Texture, u: PaintUniforms) {
  const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: 2 });
  const p = positionLocal.add(u.seed);
  const d = texture(noise, p.zy.mul(0.9)).x.mul(0.6).add(texture(noise, p.xy.mul(2.3)).y.mul(0.5));
  const grime = smoothstep(0.35, 0.95, d);
  m.colorNode = mix(vec3(0.05, 0.06, 0.06), vec3(0.42, 0.32, 0.2), grime);
  m.opacityNode = mix(float(0.24), float(0.62), grime).mul(u.burnt.oneMinus());
  m.roughnessNode = mix(float(0.06), float(0.7), grime);
  m.metalnessNode = float(0);
  return m;
}
