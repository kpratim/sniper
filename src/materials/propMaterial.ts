import { MeshStandardNodeMaterial, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import type { PackedTex } from '../core/assets.ts';
import { staticVelocity } from '../lighting/atmosphere.ts';
import { around, leant } from './scans.ts';

const { attribute, texture, vec3, vec4, float, abs, normalWorldGeometry, positionWorld, normalize, cameraViewMatrix, smoothstep, mix, mrt, Fn, property, positionGeometry, normalGeometry, modelViewMatrix, cameraProjectionMatrix, screenSize } = tsl;

/** Sun-dried mud: plaster scan projected from three sides, tinted by the baked vertex colours. */
export function mudMaterial(t: PackedTex, noise: Texture) {
  const m = new MeshStandardNodeMaterial();
  const cEnc = attribute('color', 'vec4'), misc = attribute('_misc', 'vec4');
  const pN = property('vec3', 'mudN'), pR = property('float', 'mudR');
  m.colorNode = Fn(() => {
    const base = cEnc.rgb.mul(cEnc.rgb), p = positionWorld, n = normalWorldGeometry;
    const w = abs(n).pow(vec3(4)).toVar(); w.divAssign(w.x.add(w.y).add(w.z));
    const s = 1 / 1.9;
    const smp = (tex: Texture): N => texture(tex, p.zy.mul(s)).mul(w.x).add(texture(tex, p.xz.mul(s)).mul(w.y)).add(texture(tex, p.xy.mul(s)).mul(w.z));
    const c = smp(t.c).toVar(), nn = smp(t.n).toVar();
    const macro = texture(noise, p.xy.add(p.zz).div(6.1)).toVar();
    const damp = smoothstep(0.7, 0, p.y.sub(macro.y.mul(0.9)));
    const col = c.rgb.div(vec3(...t.mean)).mul(base).mul(macro.x.mul(0.45).add(0.74)).toVar();
    col.assign(mix(col, col.mul(vec3(0.78, 0.7, 0.64)), damp.mul(0.5)));
    // Mud-brick courses showing through where the plaster has worn away
    const row = p.y.mul(7.2), u = p.x.add(p.z).mul(2.7).add(row.floor().mod(2).mul(0.5));
    const joint = smoothstep(0.09, 0.02, row.fract().sub(0.5).abs().oneMinus().sub(0.5)).max(smoothstep(0.06, 0.015, u.fract().sub(0.5).abs().oneMinus().sub(0.5)));
    const bare = smoothstep(0.5, 0.62, macro.z.mul(0.7).add(misc.w.mul(0.35)));
    col.mulAssign(joint.mul(bare).mul(0.42).oneMinus());
    const xy = nn.xy.mul(2).sub(1);
    pN.assign(normalize(n.add(vec3(xy.x, xy.y, xy.x).mul(vec3(1).sub(w)).mul(0.3))));
    pR.assign(float(0.95));
    return col.mul(misc.z.mul(0.5).add(0.5));
  })();
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(pN, 0)).xyz);
  m.roughnessNode = pR;
  m.aoNode = misc.z;
  (m as any).mrtNode = mrt({ velocity: staticVelocity });
  return m;
}

/** Poles and small static props, with the grain of scanned boards where given. */
export function woodMaterial(noise: Texture, color: [number, number, number], planks?: PackedTex) {
  const m = new MeshStandardNodeMaterial();
  const g = texture(noise, positionWorld.xy.mul(tsl.vec2(2.4, 0.35)));
  if (planks) {
    // The scan's boards lie flat, so it is turned to run up the pole.
    const pN = property('vec3', 'poleN'), pR = property('float', 'poleR');
    m.colorNode = Fn(() => { const b = around(planks, 1.1, positionWorld.yxz, normalWorldGeometry.yxz); pN.assign(b.lean.yxz); pR.assign(b.rough.mul(0.5).add(0.45)); return vec3(...color).mul(b.ratio).mul(g.x.mul(0.9).add(0.5)); })();
    m.normalNode = leant(pN); m.roughnessNode = pR;
  } else { m.colorNode = vec3(...color).mul(g.x.mul(0.9).add(0.5)); m.roughnessNode = float(0.92); }
  (m as any).mrtNode = mrt({ velocity: staticVelocity });
  return m;
}

/** Thin round wire. Far away it keeps the width of one drawn pixel and turns see-through instead, or it would break into dashes. */
export function wireMaterial(color: [number, number, number], radius: number) {
  const m = new MeshStandardNodeMaterial({ transparent: true, roughness: 0.92 });
  const depth = modelViewMatrix.mul(vec4(positionGeometry, 1)).z.abs(), half = depth.div(cameraProjectionMatrix.element(1).y).div(screenSize.y);
  const wide = tsl.max(float(radius), half.mul(1.1)).toVarying();
  m.positionNode = positionGeometry.add(normalGeometry.mul(tsl.max(float(radius), half.mul(1.1)).sub(radius)));
  m.colorNode = vec3(...color);
  m.opacityNode = float(radius).div(wide);
  (m as any).mrtNode = mrt({ velocity: staticVelocity });
  return m;
}
