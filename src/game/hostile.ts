import { Group, Quaternion, Vector3, Vector4, type PerspectiveCamera, type Scene, type SkinnedMesh } from 'three/webgpu';
import { clamp, lerp } from '../core/math.ts';
import { WOUNDS } from '../materials/clothMaterial.ts';
import { BONE } from '../models/skeleton.ts';
import { Pose, aimPose, boundPose, coverPose, duckPose, freedPose, gunnerPose, heldPose, idlePose, kneelPose, marchPose, runPose, shieldPose, sitPose } from '../models/pose.ts';
import type { PeopleKit } from '../models/people.ts';
import type { Post, Slot } from '../maps/layout.ts';
import type { Site } from '../maps/site.ts';
import { bedAt, heightAt } from '../world/heightfield.ts';
import type { Fleet } from './fleet.ts';
import { Ragdoll, type Shove } from './ragdoll.ts';
import { segCapsule, type BodyZone } from './hits.ts';

export type HState = 'guard' | 'patrol' | 'ride' | 'gun' | 'bail' | 'run' | 'cover' | 'aim' | 'open' | 'shield' | 'held' | 'kneel' | 'duck' | 'freed' | 'dead';
/** Difficulty: seconds a terrorist stays up to look and shoot, and how long he hides between. */
export const PACE = { up: [4, 7], down: [2.4, 5.5], gap: [1.3, 3.2] } as const;
const R = (a: number, b: number) => a + Math.random() * (b - a);
const _a = new Vector3(), _b = new Vector3(), _q = new Quaternion(), _g = new Vector3();
const B = BONE;
const LIMB: [number, number, number, BodyZone][] = [
  [B.thighL, B.shinL, 0.085, 'limb'], [B.shinL, B.footL, 0.065, 'limb'], [B.thighR, B.shinR, 0.085, 'limb'], [B.shinR, B.footR, 0.065, 'limb'],
  [B.upperArmL, B.foreArmL, 0.06, 'limb'], [B.foreArmL, B.handL, 0.05, 'limb'], [B.upperArmR, B.foreArmR, 0.06, 'limb'], [B.foreArmR, B.handR, 0.05, 'limb'],
];
/** Where a man using a hostage as a shield stands: this far to one side of the hostage, and this far behind. */
export const SHIELD = { side: 0.5, back: 0.45 };
/** Cover beside a truck: offset along the road from its centre, all on the far side. */
const SLOTS = [-1.65, 1.55, -0.55, 2.3, 0.6];

/** What the hostiles need to know about the fight. */
export interface Battlefield {
  fleet: Fleet; /** The map, when it is one without trucks. */ site: Site | null; scene: Scene; player: Vector3; alert: boolean; located: boolean;
  /** Slots in use, keyed "truck:slot". */ taken: Set<string>;
  fire: (muzzle: Vector3, dir: Vector3) => void;
  dust: (x: number, z: number, s: number) => void;
}

export interface Part { driver?: boolean; gunner?: boolean; /** Makes this a hostage: where they are put, along the road from the truck and toward the ridge. */ spot?: [number, number]; order?: number; /** On a map without trucks: where they are before the first shot. */ post?: Post; /** A hostage on such a map. */ captive?: boolean }

/** Anyone in the convoy: a terrorist, or a hostage if given a spot. */
export class Hostile {
  readonly rig; readonly gun: Group; readonly mark: SkinnedMesh | null = null;
  state: HState = 'ride'; hp = 100; alive = true;
  readonly pos = new Vector3(); yaw = 0;
  private t = Math.random() * 50; private timer = 0; private delay = 0; private phase = 0; private kick = 0; private crouch = 1; private burst = 0; private shotT = 0; private speed = 4.6;
  private path: Vector3[] = []; private slot = ''; private hop = new Vector3(); private want = new Pose(); private settled = 0; private slumped = false; private doll: Ragdoll | null = null; private drift = new Vector3(); wounded = false;
  readonly isGunner: boolean; readonly driver: boolean; readonly hostage: boolean; private frameSkip = 0;
  /** Where he hides, on a map without trucks, and what he does when he gets where he is going. */ private nook: Slot | null = null; private then: 'cover' | 'aim' | null = null; private leg = 0; private readonly post: Post | null;
  /** The hostage this terrorist hides behind, or the terrorist holding this hostage. */ private partner: Hostile | null = null;

  constructor(kit: PeopleKit, readonly index: number, readonly truck: number, readonly seat: [number, number, number], private part: Part = {}) {
    this.post = part.post ?? null; this.hostage = !!part.spot || !!part.captive; this.driver = !!part.driver; this.isGunner = !!part.gunner;
    if (this.hostage) { const f = kit.makeHostage(index); this.rig = f.rig; this.gun = f.gun; this.mark = f.mark; }
    else { const f = kit.makeFighter(index); this.rig = f.rig; this.gun = f.gun; }
    this.rig.rotation.order = 'YXZ'; for (const m of this.rig.lods) m.userData.wounds = this.wounds;
  }
  /** Blood on the clothes, read by the cloth shader: place and size, then direction and seed. */
  private wounds = Array.from({ length: WOUNDS * 2 }, () => new Vector4()); private grow: { t: number; size: number }[] = []; private bone = 0; private sore = new Vector3(); private jolt = 0;
  /** Marks where a bullet went in, given in world space. Call before the body moves. */
  wound(p: Vector3, dir: Vector3, size: number) {
    if (this.hostage) return;
    this.rig.updateWorldMatrix(true, false); const at = this.rig.worldToLocal(p.clone()), to = this.rig.worldToLocal(p.clone().add(dir)).sub(at), b = this.rig.boneAt(at), k = this.grow.length < WOUNDS ? this.grow.length : WOUNDS - 1;
    this.rig.toBind(b, at, this.sore); to.applyQuaternion(_q.copy(this.rig.boneQuat(b)).invert()).normalize(); this.bone = b; this.jolt = 1;
    this.wounds[k * 2].set(this.sore.x, this.sore.y, this.sore.z, 0.012); this.wounds[k * 2 + 1].set(to.x, to.y, to.z, Math.random()); this.grow[k] = { t: 0, size };
  }
  /** Where the latest wound is now. */
  woundAt(out: Vector3) { this.rig.updateWorldMatrix(true, false); return this.rig.localToWorld(this.rig.fromBind(this.bone, this.sore, out)); }
  get down() { return !this.alive && !!this.doll; }
  private soak(dt: number) { this.grow.forEach((g, i) => { g.t += dt; this.wounds[i * 2].w = 0.012 + g.size * (0.35 * (1 - Math.exp(-g.t * 5)) + 0.65 * (1 - Math.exp(-g.t / 3.2))); }); }
  /** Makes this terrorist use that hostage as a shield. */
  hold(h: Hostile) { this.partner = h; h.partner = this; }

  reset(bf: Battlefield) {
    this.grow = []; this.jolt = 0; for (const w of this.wounds) w.set(0, 0, 0, 0);
    this.hp = 100; this.alive = true; this.path = []; this.slot = ''; this.settled = 0; this.slumped = false; this.doll = null; this.kept = null; this.kick = 0; this.wounded = false; this.crouch = 1; this.burst = 0; this.speed = this.hostage ? 1.9 : 4.6; this.timer = R(0.5, 3); this.phase = Math.random(); this.rig.visible = true; this.rig.rotation.set(0, 0, 0);
    this.delay = this.hostage ? 1.3 + (this.part.order ?? 0) * 0.9 + R(0, 0.4) : R(0.15, 1.1) + (this.driver ? 0.1 : 0);
    const p = this.post; this.nook = null; this.then = null; this.leg = 0;
    if (p) {
      bf.scene.add(this.rig); this.pos.set(p.x, heightAt(p.x, p.z), p.z); this.yaw = p.yaw ?? 0; if (this.hostage) this.yaw = this.toward(this.pos, bf); this.state = this.hostage ? 'kneel' : p.to ? 'patrol' : 'guard'; this.armed(true); this.delay = R(0.1, 1); this.timer = R(0, 3);
      this.rig.position.copy(this.pos); this.rig.rotation.y = this.yaw; this.think(0, bf); this.rig.pose.copy(this.want); this.solve(); return;
    }
    bf.fleet.v[this.truck].truck.chassis.add(this.rig); this.rig.position.set(...this.seat); this.state = this.isGunner ? 'gun' : 'ride'; this.armed(false);
    if (!this.hostage && !this.driver && !this.isGunner) this.armed(true);
    this.think(0, bf); this.rig.pose.copy(this.want); this.solve();
  }
  private armed(on: boolean) { this.gun.visible = on && !this.hostage; }
  worldPos(out: Vector3) { return this.rig.getWorldPosition(out); }
  get aboard() { return this.state === 'ride' || this.state === 'gun'; }
  /** Middle of the chest, in world space. */
  chest(out: Vector3) { this.rig.updateWorldMatrix(true, false); return this.rig.localToWorld(this.rig.bonePos(B.chest, out)); }
  head(out: Vector3) { this.rig.updateWorldMatrix(true, false); this.rig.bonePos(B.head, out); out.add(_b.set(0, 0.1, 0.02).applyQuaternion(this.rig.boneQuat(B.head))); return this.rig.localToWorld(out); }

  /** Nearest body part a world-space segment enters. */
  test(p: Vector3, q: Vector3): { t: number; zone: BodyZone } | null {
    if (!this.alive) return null;
    this.chest(_a);
    if (Math.abs(_a.x - (p.x + q.x) / 2) > 2 || _a.distanceToSquared(p) > 60) return null;
    let best: { t: number; zone: BodyZone } | null = null;
    const add = (t: number, zone: BodyZone) => { if (t >= 0 && (!best || t < best.t || (zone === 'head' && t < best.t + 0.03))) best = { t, zone }; };
    const w = (i: number, o: Vector3) => this.rig.localToWorld(this.rig.bonePos(i, o)), a = new Vector3(), b = new Vector3();
    this.head(a); add(segCapsule(p, q, a, a, 0.135), 'head');
    add(segCapsule(p, q, w(B.hips, a), w(B.neck, b), 0.18), 'torso');
    for (const [i, j, r, z] of LIMB) add(segCapsule(p, q, w(i, a), w(j, b), r), z);
    return best;
  }
  /** Returns true if this kills. */
  damage(d: number): boolean {
    if (!this.alive) return false;
    this.hp -= d;
    if (this.hp > 0) { this.wounded = true; this.speed = 2.4; this.timer = Math.max(this.timer, 1.2); return false; }
    this.alive = false; return true;
  }
  /** `shove` is what struck the body: it decides how it falls. */
  die(scene: Scene, bf: Battlefield, blown: boolean, shove: Shove | null = null) {
    this.alive = false; bf.taken.delete(this.slot); this.settled = 0;
    if (!this.hostage) this.partner?.startle(5);
    if (blown && this.aboard) { this.rig.visible = false; this.state = 'dead'; return; }
    if (this.aboard && this.state === 'ride') { this.state = 'dead'; this.slumped = true; return; } // slumps in the seat
    const v = _a.set(0, 0, 0); if (this.aboard) { this.leave(scene); v.x = -bf.fleet.cars[this.truck].speed; } else if (this.state === 'run' || (this.state === 'patrol' && this.path.length)) v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(this.state === 'run' ? this.speed : 1.15); else if (this.state === 'bail') v.copy(this.drift);
    this.state = 'dead'; this.rig.position.copy(this.pos); this.rig.rotation.set(0, this.yaw, 0);
    const near = bf.site?.near(this.pos.x, this.pos.z); this.doll = new Ragdoll(bedAt, near ? () => near : bf.fleet.solids(this.pos.x, this.pos.z)); this.doll.start(this.rig, v.clone(), shove);
  }
  /** Between chest and hips, in world space: what a camera should follow. */
  middle(out: Vector3) { this.rig.updateWorldMatrix(true, false); this.rig.bonePos(B.chest, out).lerp(this.rig.bonePos(B.hips, _b), 0.4); return this.rig.localToWorld(out); }
  /** Has a body to look at: not burned up inside a truck. */
  get shown() { return this.rig.visible; }
  get falling() { return !!this.doll; }
  /** Head and hips at each time after the hit. */
  foresee(times: number[]) { return this.doll?.foresee(times) ?? []; }

  private kept: Pose | null = null;
  /** Kill camera: moves the figure for show, `ahead` seconds past the frozen moment. Nothing the mission reads changes. */
  show(dt: number, ahead: number, lod: number) {
    if (!this.rig.visible) return;
    this.rig.setLod(lod); this.soak(dt);
    if (this.doll) { this.doll.update(dt); if (!this.doll.asleep) { this.doll.apply(this.rig, dt); this.doll.weapon(this.gun.position, this.gun.quaternion, dt); } return; }
    if (this.slumped) { if ((this.settled += dt) < 2.2) { this.think(0, null!); this.rig.pose.toward(this.want, 1 - Math.exp(-dt * 6.5), 1 - Math.exp(-dt * 9.5)); this.solve(); } return; }
    if ((this.state !== 'run' && this.state !== 'bail') || !this.path[0]) return;
    if (!this.kept) this.kept = new Pose().copy(this.rig.pose);
    const g = this.path[0], at = this.rig.position;
    if (this.state === 'run') {
      const v = this.speed, n = clamp((v - 1.6) / 4.4), d = Math.min(v * ahead, Math.hypot(g.x - this.pos.x, g.z - this.pos.z));
      at.x = this.pos.x + Math.sin(this.yaw) * d; at.z = this.pos.z + Math.cos(this.yaw) * d; at.y = heightAt(at.x, at.z);
      this.gait(this.want, this.phase + (d * lerp(0.58, 0.36, n)) / lerp(0.72, 1.32, n), n);
    } else { const k = Math.min(1, 1 - (this.timer - ahead) / 0.5); at.lerpVectors(this.hop, g, k); at.y += Math.sin(k * Math.PI) * 0.35; coverPose(this.want, this.t); }
    this.rig.pose.toward(this.want, 1 - Math.exp(-dt * 14), 1 - Math.exp(-dt * 17)); this.solve();
  }
  /** Puts everything `show` moved back where the mission left it. */
  unshow() {
    this.doll?.resync();
    if (this.kept) { this.rig.pose.copy(this.kept); this.kept = null; this.rig.position.copy(this.pos); this.solve(); }
  }
  private leave(scene: Scene) { this.rig.updateWorldMatrix(true, false); this.rig.getWorldPosition(this.pos); this.rig.getWorldQuaternion(_q); _g.set(0, 0, 1).applyQuaternion(_q); this.yaw = Math.atan2(_g.x, _g.z); scene.add(this.rig); this.armed(true); this.rig.position.copy(this.pos); this.rig.rotation.set(0, this.yaw, 0); }

  private gait(p: Pose, phase: number, n: number) { if (this.hostage) marchPose(p, phase, n, this.t); else runPose(p, phase, n); }
  /** Hostages: gets down flat for a while. */
  startle(seconds: number) { if (this.hostage && this.alive && (this.state === 'kneel' || this.state === 'held' || this.state === 'duck')) { this.timer = this.state === 'duck' ? Math.max(this.timer, seconds) : seconds; this.state = 'duck'; } }
  /** Hostages: a shot landed close by. A man holding one does not let go. */
  shotNear(x: number, z: number) { if (this.state !== 'held' && Math.hypot(this.pos.x - x, this.pos.z - z) < 7) this.startle(R(2.5, 4)); }
  /** Hostages: it is over. */
  release() { if (this.alive && !this.aboard) { this.path = []; this.state = 'freed'; this.timer = R(0, 1.3); } }

  /** Heads round the nearer end of the truck to a place on the ridge side. */
  private walkRound(bf: Battlefield, goal: Vector3) {
    const f = bf.fleet, x = f.cars[this.truck].x, off = this.pos.x - x, atEnd = Math.abs(off) > 2.9, e = atEnd ? Math.sign(off) * 3.4 : Math.sign(goal.x - x) * 3.5; this.path = [];
    if (this.pos.z < f.v[this.truck].truck.position.z + 1.2) { if (!atEnd) this.path.push(f.beside(this.truck, e, -1.7, new Vector3())); this.path.push(f.beside(this.truck, e, 1.8, new Vector3())); }
    this.path.push(goal);
  }
  private spot(bf: Battlefield, out: Vector3) { const [dx, dz] = this.part.spot!; return bf.fleet.beside(this.truck, dx, dz, out); }
  /** Way from a hostage's place to Wren. */
  private toward(from: Vector3, bf: Battlefield) { return Math.atan2(bf.player.x - from.x, bf.player.z - from.z); }

  /** Picks cover: own truck first, then the nearest one standing, then open ground. */
  private seek(bf: Battlefield) {
    bf.taken.delete(this.slot); this.slot = '';
    if (this.post) return this.hide(bf);
    if (this.hostage) return this.walkRound(bf, this.spot(bf, new Vector3()));
    const h = this.partner;
    if (h?.alive) { const g = h.spot(bf, new Vector3()), y = this.toward(g, bf), s = Math.sin(y), c = Math.cos(y); g.x += -s * SHIELD.back - c * SHIELD.side; g.z += -c * SHIELD.back + s * SHIELD.side; g.y = heightAt(g.x, g.z); this.slot = 'shield'; return this.walkRound(bf, g); }
    const f = bf.fleet, list = f.cars.map((c, i) => ({ i, c, d: Math.abs(c.x - this.pos.x) + (c.wrecked ? 9 : 0) })).filter((o) => o.c.halted && o.d < 45).sort((a, b) => a.d - b.d);
    for (const { i, c } of list) for (let k = 0; k < SLOTS.length; k++) {
      const key = `${i}:${k}`; if (bf.taken.has(key)) continue;
      bf.taken.add(key); this.slot = key;
      const goal = f.beside(i, SLOTS[k], c.wrecked ? -2.1 : -1.5, new Vector3()); this.path = [];
      if (this.pos.z > goal.z + 1.6 && Math.abs(this.pos.x - c.x) < 3.2) { const e = Math.sign(this.pos.x - c.x || 1) * 3.5; this.path.push(f.beside(i, e, 1.6, new Vector3()), f.beside(i, e, -1.6, new Vector3())); }
      this.path.push(goal); return;
    }
    const x = this.pos.x + R(-9, 9), z = this.pos.z - R(1, 6); this.path = [new Vector3(x, heightAt(x, z), z)];
  }
  /** Way over the map to a place on the same level. */
  private walk(bf: Battlefield, x: number, z: number): Vector3[] | null { return bf.site!.nav.path(this.pos, { x, z }, this.pos.y, heightAt(x, z))?.map((p) => new Vector3(p.x, heightAt(p.x, p.z), p.z)) ?? null; }
  /** `seek` on a map without trucks: his hostage, or one of the nearest hiding places nobody has taken. */
  private hide(bf: Battlefield) {
    const h = this.partner, site = bf.site!; this.nook = null; this.then = 'cover';
    if (h?.alive) { const y = this.toward(h.pos, bf), s = Math.sin(y), c = Math.cos(y), way = this.walk(bf, h.pos.x - s * SHIELD.back - c * SHIELD.side, h.pos.z - c * SHIELD.back + s * SHIELD.side); if (way) { this.slot = 'shield'; this.path = way; return; } }
    const free = site.map.slots.map((v, i) => ({ v, i, d: Math.hypot(v.x - this.pos.x, v.z - this.pos.z) + R(0, 5) })).filter((o) => !bf.taken.has(`s${o.i}`)).sort((a, b) => a.d - b.d);
    for (const { v, i } of free) { const way = this.walk(bf, v.x, v.z); if (!way) continue; this.slot = `s${i}`; bf.taken.add(this.slot); this.nook = v; this.path = way; return; }
    this.path = [];
  }
  /** Own cover just blew up. */
  scatter(bf: Battlefield) { if (this.alive && (this.state === 'cover' || this.state === 'aim' || this.state === 'open')) { this.state = 'run'; this.seek(bf); } }

  /** The first shot has been heard. Everyone takes a moment to react. */
  private startled(dt: number, bf: Battlefield) { if (!bf.alert || (this.delay -= dt) > 0) return false; this.state = 'run'; this.speed = this.wounded ? 2.4 : 4.6; this.seek(bf); return true; }

  private think(dt: number, bf: Battlefield) {
    const p = this.want, car = bf?.fleet.cars[this.truck], face = (v: Vector3) => Math.atan2(v.x - this.pos.x, v.z - this.pos.z);
    this.timer -= dt; this.kick = Math.max(0, this.kick - dt * 9);
    switch (this.state) {
      case 'guard': idlePose(p, this.t + this.index * 3.1); this.turn((this.post!.yaw ?? 0) + 0.35 * Math.sin(this.t * 0.23 + this.index * 2), dt, 1.5); this.startled(dt, bf); break;
      case 'patrol': {
        if (this.startled(dt, bf)) break;
        const g = this.path[0];
        if (!g) { idlePose(p, this.t + this.index); if (this.timer <= 0) { const o = this.post!, [x, z] = this.leg++ % 2 ? [o.x, o.z] : o.to!; this.path = this.walk(bf, x, z) ?? []; this.timer = R(2.5, 6); } break; }
        const dx = g.x - this.pos.x, dz = g.z - this.pos.z, d = Math.hypot(dx, dz), v = 1.15, m = Math.min(d, v * dt); this.turn(Math.atan2(dx, dz), dt, 5);
        if (d > 1e-3) { this.pos.x += (dx / d) * m; this.pos.z += (dz / d) * m; } this.pos.y = heightAt(this.pos.x, this.pos.z); this.phase += (v * dt * 0.58) / 0.72; runPose(p, this.phase, 0);
        if (d < 0.05) { this.path.shift(); this.timer = R(2.5, 6); }
        break;
      }
      case 'ride':
        this.rig.rotation.y = Math.PI / 2; if (this.hostage) boundPose(p, this.t, this.index); else sitPose(p, this.t, this.driver, this.index);
        if (bf.alert && car.halted && (this.delay -= dt) <= 0) this.bail(bf);
        break;
      case 'gun': {
        const T = bf.fleet.v[this.truck].truck, pivot = T.spec.gun!;
        this.rig.position.set(pivot[0] - 0.64, 0.66, pivot[2]); this.rig.rotation.y = Math.PI / 2;
        gunnerPose(p, _b.set(0, pivot[1] - 0.7, 0.19), this.t);
        if (bf.alert && car.halted && (this.delay -= dt) <= 0) this.bail(bf);
        break;
      }
      case 'bail': {
        const k = Math.min(1, 1 - this.timer / 0.5);
        this.drift.copy(this.path[0]).sub(this.hop).multiplyScalar(2);
        this.pos.lerpVectors(this.hop, this.path[0], k); this.pos.y += Math.sin(k * Math.PI) * 0.35;
        coverPose(p, this.t);
        if (k >= 1) { this.pos.copy(this.path[0]); bf.dust(this.pos.x, this.pos.z, 0.35); this.state = 'run'; this.seek(bf); }
        break;
      }
      case 'run': {
        const g = this.path[0];
        if (!g) { this.arrive(); break; }
        const dx = g.x - this.pos.x, dz = g.z - this.pos.z, d = Math.hypot(dx, dz), v = this.speed;
        this.turn(Math.atan2(dx, dz), dt, 10);
        const m = Math.min(d, v * dt); if (d > 1e-3) { this.pos.x += (dx / d) * m; this.pos.z += (dz / d) * m; } this.pos.y = heightAt(this.pos.x, this.pos.z);
        const n = clamp((v - 1.6) / 4.4), was = this.phase; this.phase += (v * dt * lerp(0.58, 0.36, n)) / lerp(0.72, 1.32, n); this.gait(p, this.phase, n);
        if (Math.floor(was * 2) !== Math.floor(this.phase * 2)) bf.dust(this.pos.x, this.pos.z, 0.16);
        if (d < (this.path.length > 1 ? 0.12 : 0.01)) { this.path.shift(); if (!this.path.length) this.arrive(); }
        break;
      }
      case 'cover':
        this.turn(face(bf.player) + 0.5, dt, 5); coverPose(p, this.t);
        if (this.timer <= 0 && this.nook?.out) { this.sidestep(this.nook.out, 'aim'); break; }
        if (this.timer <= 0) { this.state = 'aim'; this.timer = R(...PACE.up); this.shotT = R(0.6, 1.2); this.burst = 0; }
        break;
      case 'aim': case 'open': {
        const up = this.state === 'aim' ? 0.02 : this.wounded ? 1 : 0.95; this.crouch = lerp(this.crouch, up, Math.min(1, dt * 5));
        this.turn(face(bf.player), dt, 6);
        aimPose(p, 0.066, this.crouch, this.t, this.kick);
        if (bf.located) this.shoot(dt, bf);
        if (this.state === 'aim' && this.timer <= 0 && this.nook?.out) { this.sidestep([0, 0], 'cover'); break; }
        if (this.state === 'aim' && this.timer <= 0) { this.state = 'cover'; this.crouch = 1; this.timer = R(...PACE.down); }
        break;
      }
      case 'shield':
        this.turn(this.toward(this.pos, bf), dt, 6); shieldPose(p, SHIELD.side, SHIELD.back, this.t, this.kick);
        if (!this.partner!.alive) { this.state = 'run'; this.seek(bf); } else if (bf.located) this.shoot(dt, bf);
        break;
      case 'held': case 'kneel':
        this.turn(this.toward(this.pos, bf), dt, 6); if (this.state === 'held') heldPose(p, this.t); else kneelPose(p, this.t);
        break;
      case 'duck': duckPose(p, this.t); if (this.timer <= 0) this.state = 'kneel'; break;
      case 'freed': if (this.timer > 0) break; this.turn(this.toward(this.pos, bf), dt, 3); freedPose(p, this.t, this.index % 2 === 0); break;
      case 'dead':
        sitPose(p, 0, this.driver, 1); p.chestQ.setFromAxisAngle(_a.set(1, 0, 0), 0.75); p.headQ.setFromAxisAngle(_a, 1.25); p.hold[0] = p.hold[1] = 0; p.free[0].set(0.22, 0.2, 0.3); p.free[1].set(-0.22, 0.2, 0.3);
        break;
    }
  }
  private bail(bf: Battlefield) {
    this.leave(this.rig.parent!.parent!.parent as Scene); this.hop.copy(this.pos);
    const side = this.seat[2] > 0 && !this.hostage ? -1 : 1, e = bf.fleet.beside(this.truck, -this.seat[0], side * 1.65, new Vector3());
    if (this.seat[0] < -0.9) bf.fleet.beside(this.truck, 3.3, this.seat[2] * -1, e);
    this.path = [e]; this.state = 'bail'; this.timer = 0.5; this.yaw = Math.atan2(e.x - this.pos.x, e.z - this.pos.z);
  }
  /** Moves between the hidden spot and the one he shoots from, a step or two to the side. */
  private sidestep([dx, dz]: [number, number], then: 'cover' | 'aim') { const v = this.nook!, x = v.x + dx, z = v.z + dz; this.path = [new Vector3(x, heightAt(x, z), z)]; this.then = then; this.state = 'run'; this.speed = this.wounded ? 1.6 : 2.4; }
  private arrive() {
    this.path = [];
    if (this.then === 'aim') { this.then = 'cover'; this.state = 'aim'; this.timer = R(...PACE.up); this.shotT = R(0.6, 1.2); this.burst = 0; this.crouch = 0.6; return; }
    if (this.post && this.slot === 'shield' && this.partner!.alive) { this.partner!.timer = 0; this.partner!.state = 'held'; }
    if (this.hostage) this.state = this.partner?.alive ? 'held' : 'kneel';
    else if (this.slot === 'shield') { this.state = 'shield'; this.shotT = R(0.6, 2); }
    else if (this.slot) { this.state = 'cover'; this.timer = R(0.8, 3.5); }
    else { this.state = 'open'; this.shotT = R(0.4, 1.2); }
  }
  private turn(y: number, dt: number, r: number) { const d = Math.atan2(Math.sin(y - this.yaw), Math.cos(y - this.yaw)); this.yaw += d * (1 - Math.exp(-r * dt)); }
  private shoot(dt: number, bf: Battlefield) {
    this.shotT -= dt;
    if (this.shotT > 0) return;
    if (this.burst <= 0) this.burst = Math.ceil(R(1, 4));
    this.burst--; this.kick = 1; this.shotT = this.burst > 0 ? 0.17 : R(...PACE.gap);
    this.gun.localToWorld(_a.set(0, 0.05, 0.62)); bf.fire(_a, _b.copy(bf.player).sub(_a).normalize());
  }

  private solve() {
    this.rig.solve();
    this.gun.position.copy(this.rig.pose.gun); this.gun.quaternion.copy(this.rig.pose.gunQ);
  }
  update(dt: number, bf: Battlefield, cam: PerspectiveCamera, pixelScale: number) {
    if (!this.rig.visible) return;
    this.t += dt; this.soak(dt);
    const px = (1.75 * pixelScale) / Math.max(1, this.post ? this.pos.distanceTo(cam.position) : Math.hypot(cam.position.x - bf.fleet.cars[this.truck].x, cam.position.z + 620));
    this.rig.setLod(px > 170 ? 0 : px > 38 ? 1 : 2);
    if (this.doll) { this.doll.update(dt); if (!this.doll.asleep) { this.doll.apply(this.rig, dt); this.doll.weapon(this.gun.position, this.gun.quaternion, dt); } return; }
    if (this.slumped && (this.settled += dt) > 2.2) return;
    this.think(dt, bf);
    // A man who is hit and lives buckles round the wound before he recovers.
    if (this.jolt > 0 && this.alive) { this.jolt = Math.max(0, this.jolt - dt * 1.5); const j = Math.sin(Math.min(1, this.jolt * 1.4) * Math.PI * 0.5); this.want.hips.y -= 0.13 * j; this.want.chestQ.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0.35), 0.5 * j)); this.want.headQ.multiply(_q); }
    if (this.rig.parent && this.state !== 'ride' && this.state !== 'gun' && !this.slumped) { this.rig.position.copy(this.pos); this.rig.rotation.y = this.yaw; }
    const r = this.jolt > 0.5 ? 20 : this.state === 'dead' ? 6.5 : this.state === 'run' ? 14 : 8;
    this.rig.pose.toward(this.want, 1 - Math.exp(-dt * r), 1 - Math.exp(-dt * (r + 3)));
    // Bones a few pixels tall need no solve every frame.
    if (px > 14 || ++this.frameSkip % 3 === 0) this.solve();
  }
}
