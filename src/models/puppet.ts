// A sculpted animal on its bones. Spine, neck and tail are turned joint by joint; legs reach for a point on the ground.
import { Bone, BufferAttribute, BufferGeometry, Group, InstancedBufferGeometry, Matrix4, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3, type Material } from 'three/webgpu';
import { LAYERS, makeHair, makeHide } from '../materials/furMaterial.ts';
import type { Kind } from './beasts.ts';
import type { Packed, PackedModel } from './beastWorker.ts';

const X = new Vector3(1, 0, 0), _a = new Vector3(), _b = new Vector3(), _q = new Quaternion(), _m = new Matrix4(), _n = new Matrix4();
/** Turn that points y along `u` and z toward `side`. */
function aim(u: Vector3, side: Vector3, out: Quaternion) { const z = _a.copy(side).addScaledVector(u, -side.dot(u)).normalize(), x = _b.crossVectors(u, z); return out.setFromRotationMatrix(_m.makeBasis(x, u, z)); }

function geometry(p: Packed, hair = false): BufferGeometry {
  const g = hair ? new InstancedBufferGeometry() : new BufferGeometry(); if (hair) (g as InstancedBufferGeometry).instanceCount = LAYERS;
  for (const [n, a, w] of [['position', p.pos, 3], ['normal', p.nor, 3], ['color', p.col, 3], ['pelt', p.pelt, 4], ['tangent', p.flow, 4], ['skinWeight', p.weight, 4]] as const) g.setAttribute(n, new BufferAttribute(a, w)); g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(p.joint), 4)); g.setIndex(new BufferAttribute(hair ? p.hairy : p.idx, 1)); return g;
}
/** Everything the animals of one kind share. */
export class Breed {
  readonly id = new Map<string, number>(); readonly tiers: BufferGeometry[]; readonly hair: BufferGeometry | null; readonly fold: BufferGeometry | null; readonly spread: BufferGeometry | null;
  constructor(readonly model: PackedModel, readonly hide: Material, readonly fur: Material) { model.joints.forEach((j, i) => this.id.set(j.name, i)); this.tiers = model.tiers.map((t) => geometry(t)); this.hair = model.tiers[0].hairy.length ? geometry(model.tiers[0], true) : null; this.fold = model.fold ? geometry(model.fold) : null; this.spread = model.spread ? geometry(model.spread) : null; }
}
export type Zoo = Record<Kind, Breed>;
const KINDS: Kind[] = ['caiman', 'jaguar', 'tapir', 'howler', 'capybara', 'heron'];
/** Sculpts all kinds, on a few threads at once. */
export async function loadZoo(kinds: Kind[] = KINDS): Promise<Zoo> {
  const todo = [...kinds], hide = makeHide(), fur = makeHair(), zoo = {} as Zoo;
  await Promise.all(Array.from({ length: Math.min(3, kinds.length) }, () => new Promise<void>((done, fail) => { const w = new Worker(new URL('./beastWorker.ts', import.meta.url), { type: 'module' }), next = () => { const k = todo.shift(); if (k) w.postMessage(k); else { w.terminate(); done(); } }; w.onmessage = (e: MessageEvent<PackedModel>) => { zoo[e.data.kind] = new Breed(e.data, hide, fur); next(); }; w.onerror = (e) => { w.terminate(); fail(new Error(`animals: ${e.message}`)); }; next(); })));
  return zoo;
}

/** Joints of a leg from the top down, and which bone carries it. */
export type Leg = { ids: [number, number, number, number]; base: number; rest: Vector3 };
export class Puppet {
  readonly root = new Group(); readonly P: Vector3[]; readonly Q: Quaternion[]; readonly J: Vector3[];
  private local: Quaternion[]; private up: number[]; private bones: Bone[]; private body: SkinnedMesh[]; private hair: SkinnedMesh | null; private fold: SkinnedMesh | null; private spread: SkinnedMesh | null; private flying = false; private tier = 2;
  constructor(readonly breed: Breed, reach = 1.7) {
    const { joints } = breed.model; this.J = joints.map((j) => new Vector3(...j.at)); this.up = joints.map((j) => j.up); this.P = this.J.map((j) => j.clone()); this.Q = joints.map(() => new Quaternion()); this.local = joints.map(() => new Quaternion()); this.bones = joints.map(() => { const b = new Bone(); b.matrixAutoUpdate = false; return b; });
    const skeleton = new Skeleton(this.bones, joints.map(() => new Matrix4())), one = new Matrix4(), skin = (g: BufferGeometry | null, m: Material, shade = true) => { if (!g) return null; const s = new SkinnedMesh(g, m); s.bindMode = 'detached'; s.bind(skeleton, one); s.boundingSphere = new Sphere(new Vector3(0, 0.4, 0), reach); s.castShadow = shade; s.receiveShadow = true; this.root.add(s); return s; };
    this.body = breed.tiers.map((g) => skin(g, breed.hide)!); this.hair = skin(breed.hair, breed.fur, false); this.fold = skin(breed.fold, breed.hide); this.spread = skin(breed.spread, breed.hide); this.show(2);
  }
  id(n: string) { const i = this.breed.id.get(n); if (i === undefined) throw new Error(`no bone ${n}`); return i; }
  /** 0 with hair, 2 for far away; -1 shows everything, to prepare the graphics card. */
  show(tier: number) { this.tier = tier; for (const m of [...this.body, this.hair, this.fold, this.spread]) if (m) m.frustumCulled = tier >= 0; this.body.forEach((b, i) => (b.visible = tier < 0 || i === tier)); if (this.hair) this.hair.visible = tier <= 0; this.wings(this.flying); }
  wings(open: boolean) { this.flying = open; if (this.fold) this.fold.visible = this.tier < 0 || !open; if (this.spread) this.spread.visible = this.tier < 0 || open; }

  /** Turns one joint, in radians about x (nose down), y and z. */
  turn(n: string, x: number, y = 0, z = 0) { this.local[this.id(n)].set(Math.sin(x / 2), 0, 0, Math.cos(x / 2)).premultiply(_q.set(0, Math.sin(y / 2), 0, Math.cos(y / 2))).premultiply(_q.set(0, 0, Math.sin(z / 2), Math.cos(z / 2))); }
  /** Places every bone from its parent, starting with the first one moved by `at`. */
  spine(at: Vector3) { const { P, Q, J, up, local } = this; for (let i = 0; i < P.length; i++) { const u = up[i]; if (u < 0) { P[i].copy(J[i]).add(at); Q[i].copy(local[i]); continue; } P[i].copy(J[i]).sub(J[u]).applyQuaternion(Q[u]).add(P[u]); Q[i].copy(Q[u]).multiply(local[i]); } }
  leg(names: [string, string, string, string]): Leg { const ids = names.map((n) => this.id(n)) as Leg['ids']; return { ids, base: this.up[ids[0]], rest: this.J[ids[3]] }; }
  /** Puts a foot at `to`. `fold`: how far the lowest bone leans forward. `toe`: turn of the foot. */
  reach(l: Leg, to: Vector3, fold = 0, toe = 0, side?: Vector3) {
    const { P, Q, J } = this, [a, b, c, d] = l.ids, low = J[c].clone().sub(J[d]), ankle = low.clone().applyAxisAngle(X, fold).add(to), l1 = J[a].distanceTo(J[b]), l2 = J[b].distanceTo(J[c]), way = ankle.clone().sub(P[a]), D = Math.max(Math.abs(l1 - l2) * 1.05, Math.min(way.length(), (l1 + l2) * 0.997)); way.normalize();
    const u0 = J[c].clone().sub(J[a]).normalize(), pole0 = J[b].clone().sub(J[a]); pole0.addScaledVector(u0, -pole0.dot(u0)).normalize(); const pole = side ? side.clone() : pole0.clone().applyQuaternion(Q[l.base]); pole.addScaledVector(way, -pole.dot(way)).normalize();
    const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); P[b].copy(P[a]).addScaledVector(way, x).addScaledVector(pole, h); P[c].copy(P[a]).addScaledVector(way, D);
    const bend = (i: number, from: Vector3, to2: Vector3, r0: Vector3, r1: Vector3) => { const u = to2.clone().sub(from).normalize(), v = r1.clone().sub(r0).normalize(); aim(u, pole, Q[i]); Q[i].multiply(aim(v, pole0, _q).invert()); };
    bend(a, P[a], P[b], J[a], J[b]); bend(b, P[b], P[c], J[b], J[c]); Q[c].setFromAxisAngle(X, fold); P[d].copy(P[c]).sub(low.applyAxisAngle(X, fold)); Q[d].setFromAxisAngle(X, toe);
  }
  /** Hands the pose to the graphics card. */
  write() { for (let i = 0; i < this.bones.length; i++) this.bones[i].matrixWorld.compose(this.P[i], this.Q[i], ONE).multiply(_n.makeTranslation(-this.J[i].x, -this.J[i].y, -this.J[i].z)); }
}
const ONE = new Vector3(1, 1, 1);
