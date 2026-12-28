// Limp bodies: sixteen points (and two for the weapon) joined by fixed lengths and joint limits, stepped with Verlet integration.
// Looks only: nothing in the mission reads a ragdoll, and it draws no random numbers.
import { Quaternion, Vector3 } from 'three/webgpu';
import { basisQuat } from '../models/pose.ts';
import type { Rig } from '../models/rig.ts';
import { BONE as B, BONES } from '../models/skeleton.ts';

/** Point indices. Limb points come in left, right pairs. */
export const J = { waist: 0, hip: 1, sh: 3, head: 5, elbow: 6, wrist: 8, knee: 10, ankle: 12, toe: 14, butt: 16, muzzle: 17 } as const;
const N = 18, BODY = 16;
const RADIUS = [0.12, 0.105, 0.105, 0.085, 0.085, 0.105, 0.05, 0.05, 0.045, 0.045, 0.065, 0.065, 0.06, 0.06, 0.035, 0.035, 0.045, 0.03];
const INV = [0.5, 0.5, 0.5, 0.55, 0.55, 0.9, 1.4, 1.4, 2, 2, 1, 1, 1.6, 1.6, 3, 3, 1, 1];
const STEP = 1 / 90, ITER = 10;
const at = (i: number) => new Vector3(...(BONES[i].at as unknown as [number, number, number]));
/** Points in the bind pose; the shins, feet and head use the same frame as the bones. */
const BIND: Vector3[] = [at(B.spine), at(B.thighL), at(B.thighR), at(B.upperArmL), at(B.upperArmR), new Vector3(0, 1.67, 0.012), at(B.foreArmL), at(B.foreArmR), at(B.handL), at(B.handR), at(B.shinL), at(B.shinR), at(B.footL), at(B.footR), at(B.footL).add(new Vector3(0, -0.045, 0.15)), at(B.footR).add(new Vector3(0, -0.045, 0.15))];
const D = (a: number, b: number) => BIND[a].distanceTo(BIND[b]);

/** Rigid links. */
const LINK: [number, number, number][] = [];
/** Links that may only shorten or lengthen between limits. */
const RANGE: [number, number, number, number][] = [];
const link = (a: number, b: number) => LINK.push([a, b, D(a, b)]);
const range = (a: number, b: number, lo: number, hi: number) => RANGE.push([a, b, D(a, b) * lo, D(a, b) * hi]);
link(J.hip, J.hip + 1); link(J.sh, J.sh + 1);
for (const s of [0, 1]) {
  link(J.waist, J.hip + s); link(J.waist, J.sh + s); link(J.head, J.sh + s);
  link(J.sh + s, J.elbow + s); link(J.elbow + s, J.wrist + s); link(J.hip + s, J.knee + s); link(J.knee + s, J.ankle + s); link(J.ankle + s, J.toe + s);
  range(J.hip + s, J.sh + s, 0.82, 1.03); range(J.hip + s, J.sh + 1 - s, 0.9, 1.02); // bend and twist of the back
  range(J.hip + s, J.ankle + s, 0.34, 0.995); range(J.sh + s, J.wrist + s, 0.3, 0.995); range(J.knee + s, J.toe + s, 0.93, 1.1);
  range(J.knee + s, J.sh + s, 0.38, 1.04);
}
range(J.head, J.waist, 0.9, 1.02); RANGE.push([J.knee, J.knee + 1, 0.15, 0.78]);
/** Parts that must not pass through each other. */
const APART: [number, number, number][] = [[J.knee, J.knee + 1, 0.15], [J.ankle, J.ankle + 1, 0.13], [J.wrist, J.wrist + 1, 0.1]];
for (const s of [0, 1]) for (const q of [J.elbow + s, J.wrist + s]) APART.push([q, J.waist, 0.2], [q, J.head, 0.17], [q, J.hip + s, 0.16], [q, J.hip + 1 - s, 0.16]);

/** A box in the world that bodies lie on or against. `floor` is the height of a hollow inside it, such as a load bed. */
export interface Solid { x: number; y: number; z: number; yaw: number; lo: [number, number, number]; hi: [number, number, number]; floor?: number; /** Speed, worked out from one update to the next. */ vx?: number; vy?: number; vz?: number }
export interface Shove { /** Where it came from or its direction, metres per second. */ v: Vector3; /** Point struck, world space; none for a blast. */ at?: Vector3; /** 0 = muscles hold for a moment, 1 = instantly limp. */ limp?: number }

const _a = new Vector3(), _b = new Vector3(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _q = new Quaternion(), _r = new Quaternion();
const bindQ = (d: Vector3, hint: Vector3) => basisQuat(d.clone().normalize(), hint).invert();
const LIMB = [0, 1].flatMap((s) => [
  { up: J.sh + s, mid: J.elbow + s, end: J.wrist + s, bones: s ? [B.upperArmR, B.foreArmR, B.handR] : [B.upperArmL, B.foreArmL, B.handL], hint: new Vector3(0, 0, -1), side: s, arm: true },
  { up: J.hip + s, mid: J.knee + s, end: J.ankle + s, bones: s ? [B.thighR, B.shinR, B.footR] : [B.thighL, B.shinL, B.footL], hint: new Vector3(0, 0, 1), side: s, arm: false },
]).map((l) => ({ ...l, q1: bindQ(_a.copy(BIND[l.mid]).sub(BIND[l.up]), l.hint), q2: bindQ(_b.copy(BIND[l.end]).sub(BIND[l.mid]), l.hint) }));
const FOOT = bindQ(new Vector3(0, -0.045, 0.15), new Vector3(0, 1, 0));

export class Ragdoll {
  readonly p = Array.from({ length: N }, () => new Vector3());
  private q = Array.from({ length: N }, () => new Vector3());
  private poles = LIMB.map((l) => l.hint.clone());
  private hands = [new Quaternion(), new Quaternion()];
  private inside = new Set<string>();
  private origin = new Vector3(); private time = 0; private left = 0; private still = 0; private tone = 1; private limp = 0; private flung = false;
  private held = [0, 0, 0, 0]; private gunLen = 0.8; private gunUp = new Vector3(0, 1, 0); private headF = new Vector3(0, 0, 1);
  asleep = false;

  private solids: Solid[];
  /** `track` lists the solids as they stand now, always in the same order, so that bodies ride on moving trucks. */
  constructor(private ground: (x: number, z: number) => number, private track: () => Solid[] = () => []) { this.solids = track(); }

  private follow(dt: number) {
    let moving = false; const now = this.track();
    this.solids.forEach((s, i) => { const n = now[i]; s.vx = (n.x - s.x) / dt; s.vy = (n.y - s.y) / dt; s.vz = (n.z - s.z) / dt; s.yaw = n.yaw; if (Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.vz) > 0.05) moving = true; });
    return moving;
  }

  /** Runs the fall ahead with everything around it standing still, then rewinds. Returns the head and hips at each of the given times. */
  foresee(times: number[]): { head: Vector3; hips: Vector3 }[] {
    const p = this.p.map((v) => v.clone()), q = this.q.map((v) => v.clone()), inside = new Set(this.inside), { time, left, still, tone, asleep } = this;
    let t = 0; const out = times.map((until) => { for (; t < until && !this.asleep; t += STEP) this.step(false); return { head: this.p[J.head].clone(), hips: this.p[J.hip].clone().lerp(this.p[J.hip + 1], 0.5) }; });
    this.p.forEach((v, i) => v.copy(p[i])); this.q.forEach((v, i) => v.copy(q[i])); this.inside = inside; Object.assign(this, { time, left, still, tone, asleep });
    return out;
  }
  /** Call when the trucks were moved for show and have been put back: a body riding on one goes back with it. */
  resync() {
    const now = this.track(), k = Number([...this.inside][0]?.split(':')[0] ?? -1), s = this.solids[k];
    if (s) { _a.set(now[k].x - s.x, now[k].y - s.y, now[k].z - s.z); for (const v of [...this.p, ...this.q]) v.add(_a); }
    this.solids.forEach((o, i) => Object.assign(o, { x: now[i].x, y: now[i].y, z: now[i].z, yaw: now[i].yaw, vx: 0, vy: 0, vz: 0 }));
  }

  /** Takes over from the rig's current pose. From here on the rig's own transform is only an offset. */
  start(rig: Rig, velocity: Vector3, shove: Shove | null) {
    rig.updateWorldMatrix(true, false); rig.getWorldPosition(this.origin); rig.getWorldQuaternion(_q);
    const P = (i: number, b: number) => this.p[i].copy(rig.bonePos(b, _a)).applyQuaternion(_q).add(this.origin);
    P(J.waist, B.spine); P(J.hip, B.thighL); P(J.hip + 1, B.thighR); P(J.sh, B.upperArmL); P(J.sh + 1, B.upperArmR);
    P(J.elbow, B.foreArmL); P(J.elbow + 1, B.foreArmR); P(J.wrist, B.handL); P(J.wrist + 1, B.handR); P(J.knee, B.shinL); P(J.knee + 1, B.shinR); P(J.ankle, B.footL); P(J.ankle + 1, B.footR);
    P(J.head, B.head).add(_b.set(0, 0.09, 0.008).applyQuaternion(rig.boneQuat(B.head)).applyQuaternion(_q));
    for (const s of [0, 1]) P(J.toe + s, s ? B.footR : B.footL).add(_b.set(0, -0.045, 0.15).applyQuaternion(rig.boneQuat(s ? B.footR : B.footL)).applyQuaternion(_q));
    LIMB.forEach((l, i) => this.poles[i].copy(l.hint).applyQuaternion(rig.boneQuat(l.bones[0])).applyQuaternion(_q));
    this.headF.set(0, 0, 1).applyQuaternion(rig.boneQuat(B.head)).applyQuaternion(_q);
    this.hands.forEach((h, s) => h.copy(rig.boneQuat(s ? B.foreArmR : B.foreArmL)).invert().multiply(rig.boneQuat(s ? B.handR : B.handL)));
    _r.copy(_q).multiply(rig.pose.gunQ); _a.copy(rig.pose.gun).applyQuaternion(_q).add(this.origin);
    this.p[J.butt].set(0, 0, -0.24).applyQuaternion(_r).add(_a); this.p[J.muzzle].set(0, 0.03, 0.56).applyQuaternion(_r).add(_a);
    this.gunLen = this.p[J.butt].distanceTo(this.p[J.muzzle]); this.gunUp.set(0, 1, 0).applyQuaternion(_r);
    const hold = [J.butt, J.muzzle, J.butt, J.muzzle]; hold.forEach((g, i) => (this.held[i] = this.p[g].distanceTo(this.p[J.wrist + (i >> 1)])));
    this.flung = !!shove && !shove.at; this.limp = shove?.limp ?? 0; this.tone = 1 - this.limp; this.time = this.left = this.still = 0; this.asleep = false;
    this.p.forEach((p, i) => {
      _x.copy(velocity);
      if (shove) {
        const k = !shove.at ? 0.8 + 0.4 * Math.abs(Math.sin(i * 12.9 + p.x * 7.3)) : i < BODY ? 0.22 + 0.78 * Math.exp(-((p.distanceTo(shove.at) / 0.24) ** 2)) : 0.1;
        _x.addScaledVector(shove.v, k);
      }
      this.q[i].copy(p).addScaledVector(_x, -STEP);
    });
    this.solids.forEach((s, k) => this.p.forEach((p, i) => { this.local(s, p, _x); if (_x.x > s.lo[0] && _x.x < s.hi[0] && _x.y > s.lo[1] - 0.1 && _x.y < s.hi[1] && _x.z > s.lo[2] && _x.z < s.hi[2]) this.inside.add(`${k}:${i}`); }));
    rig.position.copy(this.origin); rig.rotation.set(0, 0, 0);
  }

  update(dt: number) {
    if (dt <= 0 || (this.asleep && !this.inside.size)) return;
    const moving = this.follow(dt); if (this.asleep) { if (!moving) return; this.asleep = false; this.still = 0; this.time = Math.max(this.time, 1); }
    this.left = Math.min(this.left + dt, 0.1);
    const steps = Math.floor(this.left / STEP), move = steps ? dt / steps : 0; this.left -= steps * STEP;
    for (let i = 0; i < steps && !this.asleep; i++) { for (const s of this.solids) { s.x += s.vx! * move; s.y += s.vy! * move; s.z += s.vz! * move; } this.step(moving); }
  }

  private local(s: Solid, p: Vector3, out: Vector3) { const dx = p.x - s.x, dz = p.z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return out.set(dx * c - dz * n, p.y - s.y, dx * n + dz * c); }

  private pull(a: number, b: number, d: number, k = 1) {
    const p = this.p[a], q = this.p[b], w = INV[a] + INV[b], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, m = ((l - d) / l / w) * k;
    p.x += dx * m * INV[a]; p.y += dy * m * INV[a]; p.z += dz * m * INV[a]; q.x -= dx * m * INV[b]; q.y -= dy * m * INV[b]; q.z -= dz * m * INV[b];
  }
  /** Left-to-right axis (pointing left) of the pelvis or the shoulders. */
  private across(i: number, out: Vector3) { return out.copy(this.p[i]).sub(this.p[i + 1]).normalize(); }

  /** Knees fold back and elbows fold forward; the wrong way round is pushed straight. */
  private hinge(l: (typeof LIMB)[number]) {
    const p = this.p; _x.copy(p[l.mid]).sub(p[l.up]).normalize(); this.across(l.arm ? J.sh : J.hip, _y);
    _z.copy(_x).cross(_y); const n = _z.length(); if (n < 0.45) return; _z.multiplyScalar(1 / n);
    const wrong = _a.copy(p[l.end]).sub(p[l.mid]).dot(_z) * (l.arm ? -1 : 1);
    if (wrong > 0) { const m = (l.arm ? 1 : -1) * wrong * 0.5; p[l.end].addScaledVector(_z, m); p[l.mid].addScaledVector(_z, -m * 0.6); }
  }

  /** Thighs swing far forward but hardly back, and feet stay in line with the shin. */
  private legs() {
    const p = this.p; this.across(J.hip, _x); _y.copy(p[J.waist]).sub(p[J.hip]).addScaledVector(_x, 0.095); _z.copy(_x).cross(_y).normalize();
    for (const s of [0, 1]) {
      const k = p[J.knee + s], h = p[J.hip + s], back = -0.13 - _a.copy(k).sub(h).dot(_z);
      if (back > 0) { k.addScaledVector(_z, back * 0.5); h.addScaledVector(_z, -back * 0.25); p[J.waist].addScaledVector(_z, back * 0.2); }
      const an = p[J.ankle + s], toe = p[J.toe + s]; _a.copy(an).sub(k).normalize(); _b.copy(_a).cross(this.poles[s * 2 + 1]).normalize();
      const side = _a.copy(toe).sub(an).dot(_b); if (Math.abs(side) > 0.05) toe.addScaledVector(_b, -(side - Math.sign(side) * 0.05) * 0.6);
    }
  }

  private step(moving: boolean) {
    this.time += STEP; this.tone = Math.max(0, 1 - this.limp - this.time / 0.45);
    let fast = 0; const hips = Math.min(this.p[J.hip].y, this.p[J.hip + 1].y);
    for (let i = 0; i < N; i++) {
      const p = this.p[i], q = this.q[i]; _a.copy(p).sub(q); const v = _a.length(); if (i < BODY) fast = Math.max(fast, v / STEP);
      if (v > 0.16) _a.multiplyScalar(0.16 / v);
      // Only a blast throws legs over a man's head; one who drops where he stands never swings them up past his hips.
      if (!this.flung && i >= J.knee && i < J.butt && p.y > hips) { if (_a.y > 0) _a.y *= 0.5; _a.x *= 0.97; _a.z *= 0.97; }
      q.copy(p); p.addScaledVector(_a, 0.994); p.y -= 9.81 * STEP * STEP;
    }
    for (let k = 0; k < ITER; k++) {
      for (const [a, b, d] of LINK) this.pull(a, b, d);
      for (const [a, b, lo, hi] of RANGE) { const d = this.p[a].distanceTo(this.p[b]); if (d < lo) this.pull(a, b, lo, 0.6); else if (d > hi) this.pull(a, b, hi, 0.8); }
      for (const [a, b, lo] of APART) if (this.p[a].distanceTo(this.p[b]) < lo) this.pull(a, b, lo, 0.5);
      if (this.tone > 0) for (const s of [0, 1]) { const t = this.tone * 0.12; this.pull(J.hip + s, J.sh + s, D(J.hip, J.sh), t); const h = J.hip + s, a = J.ankle + s; if (this.p[h].distanceTo(this.p[a]) > 0.45) this.pull(h, a, 0.8, t * 0.5); }
      for (const l of LIMB) this.hinge(l);
      this.legs();
      this.pull(J.butt, J.muzzle, this.gunLen);
      // The right hand keeps hold a little longer than the left.
      for (let i = 0; i < 4; i++) if (this.time < (i < 2 ? 0.12 : 0.3) * (1 - 0.7 * this.limp)) this.pull(J.wrist + (i >> 1), i % 2 ? J.muzzle : J.butt, this.held[i], 0.5);
      for (let i = 0; i < N; i++) this.collide(i, k === ITER - 1);
    }
    this.still = fast < 0.14 ? this.still + STEP : 0;
    if (this.still > 0.35 || (this.time > 7 && !(moving && this.inside.size))) this.asleep = true;
  }

  private collide(i: number, last: boolean) {
    const p = this.p[i], q = this.q[i], r = RADIUS[i]; let hit = false, on: Solid | null = null;
    const g = this.ground(p.x, p.z) + r; if (p.y < g) { p.y = g; hit = true; }
    for (let k = 0; k < this.solids.length; k++) {
      const s = this.solids[k], l = this.local(s, p, _x), key = `${k}:${i}`;
      const over = l.x > s.lo[0] - r && l.x < s.hi[0] + r && l.z > s.lo[2] - r && l.z < s.hi[2] + r;
      if (!over || l.y > s.hi[1] + r || l.y < s.lo[1] - r) { this.inside.delete(key); continue; }
      if (this.inside.has(key)) { if (s.floor !== undefined && l.y < s.floor + r) { p.y = s.y + s.floor + r; hit = true; on = s; } continue; }
      // Out through the nearest face
      const e = [l.x - s.lo[0] + r, s.hi[0] + r - l.x, l.z - s.lo[2] + r, s.hi[2] + r - l.z, s.hi[1] + r - l.y, l.y - s.lo[1] + r], m = e.indexOf(Math.min(...e));
      if (m >= 4) p.y += m === 4 ? e[4] : -e[5];
      else { const lx = m === 0 ? -e[0] : m === 1 ? e[1] : 0, lz = m === 2 ? -e[2] : m === 3 ? e[3] : 0, c = Math.cos(s.yaw), n = Math.sin(s.yaw); p.x += lx * c + lz * n; p.z += -lx * n + lz * c; }
      hit = true; on = s;
    }
    // Sand grips: most sliding and all bounce is lost on contact.
    if (hit && last) { const f = 0.38, s = on as Solid | null, vx = (s?.vx ?? 0) * STEP, vy = (s?.vy ?? 0) * STEP, vz = (s?.vz ?? 0) * STEP; q.x += (p.x - vx - q.x) * f; q.z += (p.z - vz - q.z) * f; q.y += (p.y - vy - q.y) * 0.9; }
  }

  /** Writes the points back to the skeleton, relative to where the body stood. */
  apply(rig: Rig, dt: number) {
    const p = this.p, W = rig.W, P = rig.P, o = this.origin;
    const torso = (i: number, up: Vector3, b: number) => { this.across(i, _x); _y.copy(up).addScaledVector(_x, -up.dot(_x)).normalize(); _z.copy(_x).cross(_y); basisQuat(_z, _x, W[b]); };
    _a.copy(p[J.hip]).add(p[J.hip + 1]).multiplyScalar(0.5); torso(J.hip, _b.copy(p[J.waist]).sub(_a), B.hips);
    P[0].copy(_a).sub(o).add(_b.set(0, 0.04, 0).applyQuaternion(W[0]));
    _a.copy(p[J.sh]).add(p[J.sh + 1]).multiplyScalar(0.5); torso(J.sh, _b.copy(_a).sub(p[J.waist]), B.chest);
    W[B.spine].copy(W[0]).slerp(W[B.chest], 0.5); rig.placeSpine(1, 3);
    // The head lags behind the chest, then rolls where its weight takes it.
    _y.copy(p[J.head]).sub(o).sub(P[B.neck]).normalize();
    _z.set(0, 0, 1).applyQuaternion(W[B.chest]); this.headF.lerp(_z, 1 - Math.exp(-dt * 5)); _z.copy(this.headF).addScaledVector(_y, -this.headF.dot(_y));
    if (_z.lengthSq() < 0.02) _z.set(0, -1, 0).applyQuaternion(W[B.chest]).addScaledVector(_y, 0.001);
    _z.normalize(); _x.copy(_y).cross(_z).normalize(); basisQuat(_z, _x, W[B.head]);
    W[B.neck].copy(W[B.chest]).slerp(W[B.head], 0.5); rig.placeSpine(3, 4);
    LIMB.forEach((l, i) => {
      const pole = this.poles[i], [b1, b2, b3] = l.bones;
      _a.copy(p[l.end]).sub(p[l.up]).normalize(); _b.copy(p[l.mid]).sub(p[l.up]); _b.addScaledVector(_a, -_b.dot(_a));
      const bend = _b.length(); if (bend > 0.012) pole.lerp(_b.multiplyScalar(1 / bend), Math.min(1, bend * 9)); pole.addScaledVector(_a, -pole.dot(_a)).normalize();
      P[b1].copy(p[l.up]).sub(o); P[b2].copy(p[l.mid]).sub(o); P[b3].copy(p[l.end]).sub(o);
      basisQuat(_a.copy(p[l.mid]).sub(p[l.up]).normalize(), pole, W[b1]).multiply(l.q1);
      basisQuat(_a.copy(p[l.end]).sub(p[l.mid]).normalize(), pole, W[b2]).multiply(l.q2);
      if (l.arm) { this.hands[l.side].slerp(_q.identity(), 1 - Math.exp(-dt * 2.5)); W[b3].copy(W[b2]).multiply(this.hands[l.side]); }
      else basisQuat(_a.copy(p[J.toe + l.side]).sub(p[l.end]).normalize(), _b.copy(p[l.mid]).sub(p[l.end]).normalize(), W[b3]).multiply(FOOT);
    });
    rig.writeBones();
  }

  /** The dropped weapon, relative to where the body stood; it comes to rest on its side. */
  weapon(pos: Vector3, quat: Quaternion, dt: number) {
    const a = this.p[J.butt], b = this.p[J.muzzle]; _z.copy(b).sub(a).normalize();
    const low = a.y - this.ground(a.x, a.z) < 0.1 && b.y - this.ground(b.x, b.z) < 0.1;
    if (low) { _x.set(0, 1, 0).cross(_z).normalize(); if (_x.dot(this.gunUp) < 0) _x.negate(); this.gunUp.lerp(_x, 1 - Math.exp(-dt * 12)); }
    this.gunUp.addScaledVector(_z, -this.gunUp.dot(_z)).normalize();
    basisQuat(_z, _x.copy(this.gunUp).cross(_z), quat);
    pos.copy(a).sub(this.origin).add(_y.set(0, 0, 0.24).applyQuaternion(quat));
  }
}
