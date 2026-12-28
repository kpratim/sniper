// The howler monkeys as drawn: a few shapes, placed by joints that follow `Monkey`.
import { BufferAttribute, CapsuleGeometry, Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Texture } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../core/math.ts';
import { tsl } from '../core/tsl.ts';
import { type Monkey, type Troop } from '../game/monkeys.ts';
import { atmos, staticVelocity } from '../lighting/atmosphere.ts';

type V3 = [number, number, number];
const FUR: V3 = [0.115, 0.05, 0.026], DARK: V3 = [0.045, 0.026, 0.018], SKIN: V3 = [0.03, 0.024, 0.022], V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
/** A ball stretched to `r` at `p`, in one colour. */
function lump(p: V3, r: V3, c: V3, turn = 0, seg = 14) {
  const g = new SphereGeometry(1, seg, Math.round(seg * 0.7)); g.scale(...r); if (turn) g.rotateX(turn); g.translate(...p); const n = g.getAttribute('position').count; g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).map((_, i) => c[i % 3]), 3)); return g;
}
const join = (...g: BufferGeometry[]) => mergeGeometries(g)!;
/** Hips at 0, neck at 0.4 up. */
const trunk = () => join(lump([0, 0.03, -0.01], [0.115, 0.13, 0.115], FUR), lump([0, 0.17, 0.015], [0.125, 0.19, 0.12], FUR, 0.1), lump([0, 0.31, 0.035], [0.15, 0.125, 0.12], FUR, 0.25), lump([0, 0.4, 0.05], [0.09, 0.09, 0.085], FUR));
/** Middle of the skull at 0, face toward +z. Howlers have a heavy beard over a swollen throat. */
const head = () => join(lump([0, 0.015, -0.01], [0.098, 0.105, 0.1], FUR), lump([0, 0.01, 0.062], [0.07, 0.072, 0.05], SKIN), lump([0, -0.028, 0.092], [0.044, 0.036, 0.048], SKIN), lump([0, -0.085, 0.035], [0.082, 0.075, 0.07], DARK, 0.3), ...[-1, 1].flatMap((s) => [lump([s * 0.095, 0.02, -0.005], [0.018, 0.03, 0.024], SKIN, 0, 8), lump([s * 0.029, 0.03, 0.106], [0.0115, 0.0115, 0.008], [1.4, 1.05, 0.5], 0, 8), lump([s * 0.03, 0.05, 0.095], [0.026, 0.01, 0.014], SKIN, 0, 8)]));
/** One metre along +y, tapered. */
function bone(r0: number, r1: number, c: V3) { const g = new CapsuleGeometry(1, 1, 4, 9), p = g.getAttribute('position') as BufferAttribute, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = Math.min(1, Math.max(0, y + 0.5)), r = lerp(r0, r1, k); p.setXYZ(i, p.getX(i) * r, k + (y > 0.5 ? y - 0.5 : y < -0.5 ? y + 0.5 : 0) * r, p.getZ(i) * r); col.set(c, i * 3); } g.setAttribute('color', new BufferAttribute(col, 3)); g.computeVertexNormals(); return g; }
const hand = () => lump([0, 0, 0], [0.026, 0.042, 0.03], SKIN, 0, 9);

/** Joints of one limb: root, bend, tip. Two bones of `a` and `b` metres, bending toward `way`. */
function reachTo(root: Vector3, tip: Vector3, a: number, b: number, way: Vector3): Vector3 {
  const d = tip.clone().sub(root), L = Math.min(d.length(), (a + b) * 0.995); d.normalize(); tip.copy(root).addScaledVector(d, L); const x = (a * a - b * b + L * L) / (2 * L || 1), h = Math.sqrt(Math.max(0, a * a - x * x)), w = way.clone().addScaledVector(d, -way.dot(d)).normalize(); return root.clone().addScaledVector(d, x).addScaledVector(w, h);
}

const TAIL = 7, _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(), UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1);
export class MonkeyView {
  readonly root = new Group();
  private parts: Record<'trunk' | 'head' | 'upper' | 'lower' | 'hand' | 'tail', InstancedMesh>;
  constructor(private troop: Troop, noise: Texture) {
    const { texture, attribute, positionGeometry, vec3, smoothstep, float, max, mrt } = tsl, m = new MeshStandardNodeMaterial(), c = attribute('color', 'vec3'), g = texture(noise, positionGeometry.xy.mul(2.6).add(positionGeometry.z.mul(1.7))), eye = smoothstep(0.9, 1, max(c.x, c.y));
    m.colorNode = c.mul(g.x.mul(0.9).add(0.6)); m.roughnessNode = float(0.88); m.emissiveNode = vec3(0.5, 0.34, 0.1).mul(eye).mul(0.22).add(c.mul(g.x.add(0.5)).add(0.004).mul(atmos.uWarm).mul(0.75)); (m as any).mrtNode = mrt({ velocity: staticVelocity });
    const n = troop.all.length, make = (geo: BufferGeometry, k: number) => { const o = new InstancedMesh(geo, m, n * k); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.root.add(o); return o; };
    this.parts = { trunk: make(trunk(), 1), head: make(head(), 1), upper: make(bone(0.052, 0.034, FUR), 4), lower: make(bone(0.035, 0.023, FUR), 4), hand: make(hand(), 4), tail: make(bone(0.026, 0.021, FUR), TAIL) }; this.update(0);
  }

  private place(part: InstancedMesh, i: number, base: Matrix4, from: Vector3, to: Vector3) { const d = to.clone().sub(from), L = d.length() || 1e-4; part.setMatrixAt(i, _m.compose(from, _q.setFromUnitVectors(UP, d.divideScalar(L)), _s.set(1, L, 1)).premultiply(base)); }
  private pose(m: Monkey, t: number) {
    const base = new Matrix4().makeRotationY(m.yaw).setPosition(m.p.x, m.p.y, m.p.z); base.multiply(_m.makeRotationX(m.turn)).scale(_s.setScalar(m.size)); const i = m.id, P = this.parts, sway = Math.sin(t * 1.1 + i * 2.1), limp = m.mood === 'fall' || m.mood === 'dead', leap = m.mood === 'leap' ? Math.sin(Math.PI * Math.min(1, m.t / m.span)) : 0, h = m.hang * (1 - leap);
    const howl = Math.max(0, Math.sin(t * 0.7 + i * 1.7)) ** 3 * (limp ? 0 : 1), look = limp ? 0.5 : Math.sin(t * 0.43 + i * 3.3) * 0.7;
    P.trunk.setMatrixAt(i, _m.copy(base)); P.head.setMatrixAt(i, _m.compose(V(0, 0.58, 0.12), _q.setFromAxisAngle(UP, look), ONE).multiply(new Matrix4().makeRotationX(limp ? 0.6 : 0.1 - howl * 0.65)).premultiply(base));
    // Where hands and feet want to be, sitting, hanging, in the air, or limp.
    for (const [k, s] of [-1, 1].entries()) {
      const grip = m.hang > 0.5 ? V(0.03, 1.02 / m.size, 0) : V(s * 0.14, -0.21, 0.24), sit = V(s * 0.13, -0.2 + 0.015 * sway, 0.22), up = s > 0 ? grip : V(-0.2, -0.02 + 0.05 * sway, 0.1), fly = V(s * 0.17, 0.62, 0.5), loose = V(s * (0.36 + 0.08 * Math.sin(t * 7 + s)), 0.42 + 0.1 * Math.sin(t * 6 + i), 0.16);
      const arm = V(s * 0.135, 0.32, 0.04), tip = limp ? loose : sit.lerp(up, h).lerp(fly, leap), el = reachTo(arm, tip, 0.33, 0.35, V(s * 0.7, -0.3, -0.7)); this.place(P.upper, i * 4 + k, base, arm, el); this.place(P.lower, i * 4 + k, base, el, tip); P.hand.setMatrixAt(i * 4 + k, _m.makeTranslation(tip.x, tip.y, tip.z).premultiply(base));
      const hip = V(s * 0.085, 0, 0), foot = limp ? V(s * 0.2, -0.4 + 0.06 * Math.sin(t * 8 + s), 0.1) : V(s * 0.12, -0.21, 0.13).lerp(V(s * 0.12, -0.4 - 0.05 * sway * s, 0.16), h).lerp(V(s * 0.12, -0.3, -0.42), leap), knee = reachTo(hip, foot, 0.25, 0.26, V(s * 0.45, 0.4, 1)); this.place(P.upper, i * 4 + 2 + k, base, hip, knee); this.place(P.lower, i * 4 + 2 + k, base, knee, foot); P.hand.setMatrixAt(i * 4 + 2 + k, _m.makeTranslation(foot.x, foot.y, foot.z + 0.02).premultiply(base));
    }
    let a = V(0, 0, -0.09), ang = lerp(-1.9, -2.5, h) - leap * 0.6 + (limp ? 0.4 : 0); for (let k = 0; k < TAIL; k++) { const b = a.clone().add(V(Math.sin(t * 0.8 + k * 0.5 + i) * 0.02, Math.sin(ang) * 0.115, Math.cos(ang) * 0.115)); this.place(P.tail, i * TAIL + k, base, a, b); a = b; ang += lerp(0.34, 0.5, h) * (limp ? 0.2 : 1) + 0.04 * sway; }
  }
  update(t: number) { for (const m of this.troop.all) this.pose(m, t); for (const p of Object.values(this.parts)) p.instanceMatrix.needsUpdate = true; }
}

