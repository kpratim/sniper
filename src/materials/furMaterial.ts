// Skin, hide and hair of the animals. Hair is drawn as thin layers over the skin: each layer keeps only the dots where a hair passes through it.
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import { atmos, staticVelocity } from '../lighting/atmosphere.ts';

export const LAYERS = 14;
const { attribute, positionGeometry, positionLocal, normalLocal, tangentLocal, vec3, float, mix, smoothstep, clamp, instanceIndex, varying, mrt, Fn, floor, fract, sin, dot, normalView } = tsl;

const hash: N = Fn(([p]: N[]) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453)));
/** Soft random dots, one for each hair. */
const dots: N = Fn(([p]: N[]) => { const i = floor(p).toVar(), f = fract(p).toVar(), u = f.mul(f).mul(f.mul(-2).add(3)).toVar(), h = (x: number, y: number, z: number) => hash(i.add(vec3(x, y, z))); return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u.x), mix(h(0, 1, 0), h(1, 1, 0), u.x), u.y), mix(mix(h(0, 0, 1), h(1, 0, 1), u.x), mix(h(0, 1, 1), h(1, 1, 1), u.x), u.y), u.z); });

/** `layer`: 0 on the skin to 1 at the tips, or nothing for bodies seen from further away. */
function build(layered: boolean) {
  const m = new MeshStandardNodeMaterial(), col = attribute('color', 'vec3'), pelt = attribute('pelt', 'vec4'), q = positionGeometry, layer = layered ? varying(float(instanceIndex).add(1).div(LAYERS)) : float(0);
  // Combed: long and thin along the way the hair lies, which is back on the body and down on the legs.
  const thick = mix(float(560), float(360), smoothstep(0.006, 0.03, pelt.x)), back = dots(q.mul(vec3(1, 1, 0.1)).mul(thick)), down = dots(q.mul(vec3(1, 0.1, 1)).mul(thick)), hair = mix(back, down, smoothstep(0.35, 0.65, pelt.z)), lock = mix(dots(q.mul(vec3(95, 95, 20))), dots(q.mul(vec3(95, 20, 95))), smoothstep(0.35, 0.65, pelt.z)), furry = smoothstep(0.0008, 0.003, pelt.x), eye = smoothstep(0.9, 0.95, pelt.y);
  const root = mix(float(1), layered ? layer.mul(0.75).add(0.42) : hair.mul(0.5).add(0.68), furry), strand = mix(float(1), hair.mul(0.5).add(0.72).mul(lock.mul(0.5).add(0.75)), furry), tone = col.mul(root).mul(strand);
  m.colorNode = tone.mul(pelt.w.mul(0.75).add(0.25)); m.roughnessNode = clamp(float(1).sub(pelt.y.mul(0.95)).add(hair.sub(0.5).mul(0.25).mul(eye.oneMinus())), 0.05, 1); m.metalnessNode = float(0);
  if (layered) {
    const lift = pelt.x.mul(float(instanceIndex).add(1).div(LAYERS)), k = float(instanceIndex).add(1).div(LAYERS); m.positionNode = positionLocal.add(normalLocal.mul(lift).mul(k.mul(-0.55).add(0.95)).add(tangentLocal.mul(lift).mul(k.mul(1.05)))); m.opacityNode = smoothstep(layer.mul(0.74).add(0.1), layer.mul(0.74).add(0.2), hair.mul(0.82).add(lock.mul(0.18))); m.alphaTest = 0.45;
  }
  // Eyes throw light back at night; in night vision whatever is warm glows, and wet cold hide shows a little.
  // The glow is strongest where the body faces the goggles and weak in folds and along the edge, so muscles and markings stay readable.
  const facing = clamp(normalView.z, 0, 1), form = facing.mul(facing).mul(0.8).add(0.12).mul(pelt.w.mul(0.8).add(0.2)), wet = smoothstep(0.65, 0.75, pelt.y).mul(eye.oneMinus());
  m.emissiveNode = col.mul(eye).mul(0.05).add(tone.mul(0.9).add(0.004).mul(form).mul(mix(float(0.75), float(1.9), wet)).mul(atmos.uWarm)).add(eye.mul(atmos.uWarm).mul(0.45));
  (m as any).mrtNode = mrt({ velocity: staticVelocity }); return m;
}
export const makeHide = () => build(false);
export const makeHair = () => build(true);
