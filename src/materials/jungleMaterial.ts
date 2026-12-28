// Ground and river of the jungle.
import { MeshStandardNodeMaterial, Vector4, type Texture } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import { atmos, staticVelocity } from '../lighting/atmosphere.ts';
import { ground, leant, luma, type Scans } from './scans.ts';

const { texture, vec2, vec3, float, smoothstep, mix, mrt, Fn, property, positionWorld, normalWorldGeometry, cameraPosition, cameraViewMatrix, normalize, length, min, max, uniform, vec4 } = tsl;

/** Trodden earth in the camp, leaf litter and moss under the trees, wet mud at the water, bare rock where it is steep. */
export function forestFloor(noise: Texture, scans: Scans, contact: Texture, span: [number, number, number, number]) {
  const m = new MeshStandardNodeMaterial(), pR = property('float', 'soilR'), pA = property('float', 'soilA'), pN = property('vec3', 'soilN'), box = uniform(new Vector4(...span)), P = positionWorld;
  m.colorNode = Fn(() => {
    const p = P.xz.toVar(), a = texture(noise, p.div(61)).toVar(), b = texture(noise, p.div(13).add(a.xy.mul(0.3))).toVar(), c = texture(noise, p.div(2.3)).toVar(), d = texture(noise, p.mul(2.1)).toVar(), detail = smoothstep(1400, 300, length(P.sub(cameraPosition)));
    const mud = ground(scans.soil ?? scans.paint, 2.6, p), grit = ground(scans.gravel ?? scans.paint, 2.1, p.yx), steep = smoothstep(0.86, 0.6, normalWorldGeometry.y.add(b.x.sub(0.5).mul(0.25))).toVar();
    const camp = smoothstep(56, 44, p.x.abs().add(b.x.mul(9))).mul(smoothstep(-641, -632, p.y.sub(b.y.mul(5)))).mul(smoothstep(-577, -586, p.y)).toVar(), trodden = camp.mul(smoothstep(0.3, 0.62, b.z.mul(0.55).add(a.x.mul(0.6)))).toVar();
    const earth = vec3(0.115, 0.083, 0.052).mul(luma(mud.ratio)).mul(b.y.mul(0.6).add(0.62)), litter = mix(vec3(0.07, 0.052, 0.026), vec3(0.036, 0.052, 0.018), smoothstep(0.35, 0.65, b.x)).mul(c.x.mul(1.1).add(0.35)).mul(d.y.mul(0.8).add(0.55)).mul(luma(grit.ratio).mul(0.5).add(0.5));
    const moss = vec3(0.034, 0.058, 0.016).mul(d.x.mul(0.9).add(0.5)), stone = vec3(0.115, 0.115, 0.105).mul(luma(grit.ratio)).mul(b.w.mul(0.7).add(0.55));
    const col = mix(mix(litter, moss, smoothstep(0.5, 0.7, a.y.mul(0.5).add(c.z.mul(0.5)))), earth, trodden).toVar(); col.assign(mix(col, mix(stone, moss, smoothstep(0.55, 0.75, c.y.mul(0.6).add(b.z.mul(0.4)))), steep));
    // The perch: a slab of rock with moss in its hollows.
    const perch = smoothstep(-13, -8, p.y).mul(smoothstep(39.2, 39.9, P.y)); col.assign(mix(col, mix(stone.mul(d.x.mul(0.7).add(0.7)).mul(smoothstep(0.47, 0.53, c.z.sub(0.5).abs().add(0.47)).mul(0.6).add(0.4)), mix(litter.mul(1.5), moss.mul(1.4), smoothstep(0.35, 0.6, b.x)), smoothstep(0.4, 0.58, c.x.mul(0.45).add(b.y.mul(0.55)))), perch));
    const wet = smoothstep(0.95, 0.15, P.y).mul(smoothstep(-535, -560, p.y)).toVar(), pool = smoothstep(0.71, 0.79, b.z.mul(0.55).add(a.x.mul(0.5))).mul(camp).toVar(); col.mulAssign(max(wet, pool).mul(0.55).oneMinus());
    pN.assign(mix(mud.lean, grit.lean, trodden.oneMinus()).mul(detail).mul(pool.oneMinus())); pR.assign(mix(mix(float(0.94), float(0.42), wet), float(0.08), pool));
    const q = p.sub(box.xy).div(box.zw), on = smoothstep(0, 0.01, min(min(q.x, q.x.oneMinus()), min(q.y, q.y.oneMinus()))); pA.assign(mix(float(1), texture(contact, q).x, on)); return col.mul(pA.mul(0.45).add(0.55));
  })();
  m.normalNode = leant(pN); m.roughnessNode = pR; m.aoNode = pA; (m as any).mrtNode = mrt({ velocity: staticVelocity }); return m;
}

/** Slow dark water. The forest behind it keeps most of the sky out of the reflection. */
export function riverMaterial(noise: Texture) {
  const m = new MeshStandardNodeMaterial(), p = positionWorld.xz, t = atmos.uTime, slope = property('vec3', 'riverN');
  m.colorNode = Fn(() => {
    const a = texture(noise, p.div(vec2(37, 9)).add(vec2(t.mul(0.021), t.mul(0.002)))).toVar(), b = texture(noise, p.div(vec2(11, 3.1)).add(vec2(t.mul(0.05), a.x.mul(0.2)))).toVar(), c = texture(noise, p.div(vec2(2.6, 1.3)).sub(vec2(t.mul(-0.12), t.mul(0.03)))).toVar();
    slope.assign(vec3(a.x.sub(0.5).mul(0.05).add(b.x.sub(0.5).mul(0.075)).add(c.x.sub(0.5).mul(0.05)), 0, a.y.sub(0.5).mul(0.08).add(b.y.sub(0.5).mul(0.13)).add(c.y.sub(0.5).mul(0.08))));
    const foam = smoothstep(0.72, 0.86, b.z.mul(0.6).add(c.y.mul(0.45))).mul(0.12); return mix(vec3(0.007, 0.014, 0.011), vec3(0.16, 0.18, 0.16), foam);
  })();
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(vec3(0, 1, 0).add(slope)), 0)).xyz); m.roughnessNode = float(0.16); m.aoNode = float(0.45); (m as any).mrtNode = mrt({ velocity: staticVelocity }); return m;
}
