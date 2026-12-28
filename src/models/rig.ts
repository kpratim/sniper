import { Bone, Group, Quaternion, Skeleton, SkinnedMesh, Vector3, type BufferGeometry, type Material } from 'three/webgpu';
import { BONE, BONES } from './skeleton.ts';
import { BIND_D, Pose, basisQuat, handQuat } from './pose.ts';

const v = () => new Vector3();
const bindAt = BONES.map((b) => new Vector3(...(b.at as unknown as [number, number, number])));
const len = (a: string, b: string) => bindAt[(BONE as any)[a]].distanceTo(bindAt[(BONE as any)[b]]);
const dir = (a: string, b: string) => bindAt[(BONE as any)[b]].clone().sub(bindAt[(BONE as any)[a]]).normalize();
const LIMBS = [['L', 0], ['R', 1]].map(([L]) => ({
  arm: { ids: [`upperArm${L}`, `foreArm${L}`, `hand${L}`].map((n) => (BONE as any)[n]), l1: len(`upperArm${L}`, `foreArm${L}`), l2: len(`foreArm${L}`, `hand${L}`), d1: dir(`upperArm${L}`, `foreArm${L}`), d2: dir(`foreArm${L}`, `hand${L}`), hint: new Vector3(0, 0, -1) },
  leg: { ids: [`thigh${L}`, `shin${L}`, `foot${L}`].map((n) => (BONE as any)[n]), l1: len(`thigh${L}`, `shin${L}`), l2: len(`shin${L}`, `foot${L}`), d1: dir(`thigh${L}`, `shin${L}`), d2: dir(`shin${L}`, `foot${L}`), hint: new Vector3(0, 0, 1) },
}));

/** Each bone that carries flesh and where it ends. */
const SPANS: [number, number][] = [[BONE.hips, BONE.spine], [BONE.spine, BONE.chest], [BONE.chest, BONE.neck], [BONE.head, BONE.head], ...(['L', 'R'] as const).flatMap((s): [number, number][] => [[BONE[`upperArm${s}`], BONE[`foreArm${s}`]], [BONE[`foreArm${s}`], BONE[`hand${s}`]], [BONE[`thigh${s}`], BONE[`shin${s}`]], [BONE[`shin${s}`], BONE[`foot${s}`]]])];

export interface GripSpec { right: Vector3; left: Vector3 }
const _t = v(), _d = v(), _p = v(), _j = v(), _q = new Quaternion(), _inv = new Quaternion();

/** Skinned figure driven by whole-body poses; joints between hips, hands and feet are solved analytically. */
export class Rig extends Group {
  readonly bones: Bone[];
  readonly skeleton: Skeleton;
  readonly lods: SkinnedMesh[] = [];
  readonly extra: SkinnedMesh[] = [];
  readonly pose = new Pose();
  /** Model-space rotation and position of every bone, as last solved. */
  readonly W = BONES.map(() => new Quaternion());
  readonly P = BONES.map(() => v());

  /** With two materials, the first is for the nearest model only. */
  constructor(lods: BufferGeometry[], material: Material | [Material, Material], readonly grip: GripSpec) {
    super();
    this.bones = BONES.map((b) => { const o = new Bone(); o.name = b.name; return o; });
    BONES.forEach((b, i) => {
      const o = this.bones[i];
      if (b.parent < 0) o.position.copy(bindAt[i]); else { o.position.copy(bindAt[i]).sub(bindAt[b.parent]); this.bones[b.parent].add(o); }
    });
    this.add(this.bones[0]);
    this.bones[0].updateMatrixWorld(true);
    this.skeleton = new Skeleton(this.bones);
    lods.forEach((g, i) => this.lods.push(this.skin(g, Array.isArray(material) ? material[Math.min(i, 1)] : material)));
    this.setLod(0);
  }

  skin(g: BufferGeometry, m: Material): SkinnedMesh {
    const s = new SkinnedMesh(g, m);
    s.bindMode = 'attached';
    s.bind(this.skeleton, s.matrixWorld.identity());
    s.castShadow = s.receiveShadow = true;
    s.frustumCulled = false;
    this.add(s);
    return s;
  }
  setLod(l: number) { this.lods.forEach((m, i) => (m.visible = i === Math.min(l, this.lods.length - 1))); for (const e of this.extra) e.visible = l === 0; }

  /** Model-space transform of a bone after solve(). */
  bonePos(i: number, out: Vector3) { return out.copy(this.P[i]); }
  boneQuat(i: number) { return this.W[i]; }
  /** Nearest bone to a model-space point. */
  boneAt(p: Vector3): number { let best = 0, d = Infinity; for (const [i, j] of SPANS) { _d.copy(this.P[j]); if (j === i) _d.add(_t.set(0, 0.16, 0).applyQuaternion(this.W[i])); _d.sub(this.P[i]); const t = Math.min(1, Math.max(0, _t.copy(p).sub(this.P[i]).dot(_d) / _d.lengthSq())), e = _t.addScaledVector(_d, -t).length(); if (e < d) { d = e; best = i; } } return best; }
  /** A model-space point on a posed bone, moved to where it is on the standing figure, and back. */
  toBind(i: number, p: Vector3, out: Vector3) { return out.copy(p).sub(this.P[i]).applyQuaternion(_inv.copy(this.W[i]).invert()).add(bindAt[i]); }
  fromBind(i: number, p: Vector3, out: Vector3) { return out.copy(p).sub(bindAt[i]).applyQuaternion(this.W[i]).add(this.P[i]); }

  private limb(l: (typeof LIMBS)[0]['arm'], root: Vector3, target: Vector3, pole: Vector3) {
    _d.copy(target).sub(root);
    const max = (l.l1 + l.l2) * 0.998, D = Math.min(Math.max(_d.length(), 0.08), max);
    _d.normalize();
    const a = (l.l1 * l.l1 - l.l2 * l.l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(l.l1 * l.l1 - a * a, 0));
    _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
    _j.copy(root).addScaledVector(_d, a).addScaledVector(_p, h);
    const end = _t.copy(root).addScaledVector(_d, D), [i1, i2, i3] = l.ids;
    const u = _j.clone().sub(root).normalize(), w = end.clone().sub(_j).normalize();
    this.P[i1].copy(root); this.P[i2].copy(_j); this.P[i3].copy(end);
    basisQuat(u, _p, this.W[i1]).multiply(basisQuat(l.d1, l.hint, _q).invert());
    basisQuat(w, _p, this.W[i2]).multiply(basisQuat(l.d2, l.hint, _q).invert());
  }

  solve() {
    const p = this.pose, W = this.W, P = this.P;
    P[0].copy(p.hips); W[0].copy(p.hipsQ);
    W[1].copy(p.hipsQ).slerp(p.chestQ, 0.5); W[2].copy(p.chestQ); W[4].copy(p.headQ); W[3].copy(p.chestQ).slerp(p.headQ, 0.5);
    this.placeSpine(1, 4);
    for (const s of [0, 1]) {
      const { arm, leg } = LIMBS[s];
      const root = v().copy(bindAt[leg.ids[0]]).sub(bindAt[0]).applyQuaternion(W[0]).add(P[0]);
      this.limb(leg, root, p.ankle[s], p.knee[s]); W[leg.ids[2]].copy(p.footQ[s]);
      // Hand target: on the weapon, or at the pose's free position
      const g = s ? this.grip.right : this.grip.left;
      const q = s ? handQuat(1, _t.set(0.18, 0.12, 1), _d.set(0, 1, -0.3)) : handQuat(0, _t.set(-0.85, 0.35, 0.25), _d.set(0.25, 0, 1));
      const hq = new Quaternion().copy(p.gunQ).multiply(q);
      const wrist = v().copy(BIND_D[s]).multiplyScalar(0.092).add(_d.set(s ? 0.0305 : -0.0305, -0.024, 0)).applyQuaternion(hq).negate().add(_t.copy(g).applyQuaternion(p.gunQ)).add(p.gun);
      const h = p.hold[s];
      if (h < 1) { wrist.lerp(p.free[s], 1 - h); hq.slerp(p.freeQ[s], 1 - h); }
      const sh = v().copy(bindAt[arm.ids[0]]).sub(bindAt[2]).applyQuaternion(W[2]).add(P[2]);
      // The collar follows the reach a little so raised arms do not tear away from the body.
      _t.copy(wrist).sub(sh); const over = _t.length() - 0.5; if (over > 0) sh.addScaledVector(_t.normalize(), Math.min(over, 0.05));
      this.limb(arm, sh, wrist, p.elbow[s]); W[arm.ids[2]].copy(hq);
    }
    this.writeBones();
  }
  /** Positions of spine bones a to b, from the rotations below them. */
  placeSpine(a: number, b: number) { for (let i = a; i <= b; i++) this.P[i].copy(this.bones[i].position).applyQuaternion(this.W[BONES[i].parent]).add(this.P[BONES[i].parent]); }
  /** Hands W and P to the skeleton. */
  writeBones() {
    const { W, P } = this;
    for (let i = 0; i < BONES.length; i++) {
      const b = this.bones[i], par = BONES[i].parent;
      if (par < 0) { b.position.copy(P[0]); b.quaternion.copy(W[0]); continue; }
      _inv.copy(W[par]).invert();
      b.quaternion.copy(_inv).multiply(W[i]);
      if (i >= 5) b.position.copy(P[i]).sub(P[par]).applyQuaternion(_inv);
    }
  }
}
