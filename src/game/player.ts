import { Ragdoll } from './ragdoll.ts';
import { Quaternion, Vector3, type PerspectiveCamera } from 'three/webgpu';
import { clamp, damp, lerp, smoothstep } from '../core/math.ts';
import type { Input } from '../core/input.ts';
import { EYE, EYEPIECE, type PeopleKit } from '../models/people.ts';
import { Pose, aimPose, idlePose, pronePose, runPose } from '../models/pose.ts';
import { heightAt } from '../world/heightfield.ts';
import type { Blocker } from '../world/scatter.ts';
import { BASE_FOV, scopeFov } from './ballistics.ts';

/** Firing position on the crest. */
export const FIRST = new Vector3(0, 0, -6);
const FLY = 0.5;
export const MAG = 7;
/** Seconds between two shots, and to change an empty magazine. */
export const HANDLING = { bolt: 0.5, reload: 1 };
const _v = new Vector3(), _w = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), UP = new Vector3(0, 1, 0);

/** Wren: movement, stance, scope and both cameras. */
export class Player {
  readonly pos = new Vector3(4, 0, 24);
  yaw = 0; pitch = -0.04;
  speed = 0; prone = false; dead = false; health = 100;
  zoom = 10; private zoomNow = 10;
  /** 0 third person .. 1 eye at the scope. */ fly = 0;
  scoped = false; wantScope = false;
  mag = MAG; bolt = 0; reloading = 0;
  breath = 1; holding = false; strain = 0;
  readonly aim = { yaw: 0, pitch: 0 };
  private vel = new Vector3(); private phase = 0; private bodyYaw = Math.PI; private kick = 0; private recoil = 0; private recoilV = 0; private t = 0;
  shake = 0; private sinceHit = 99; private deadT = 0; private doll: Ragdoll | null = null;
  private want = new Pose(); private camPos = new Vector3(); private camInit = false; private height = 1.55;
  onStep: (run: boolean) => void = () => {};
  readonly fig: ReturnType<PeopleKit['makeWren']>;

  /** How far Wren can walk: x from, x to, z from, z to. */ limits = [-150, 60, -46, 40];
  constructor(kit: PeopleKit, private blockers: Blocker[]) { this.fig = kit.makeWren(); }

  reset(at: Vector3, prone: boolean) {
    this.doll = null; this.pos.copy(at); this.pos.y = heightAt(at.x, at.z); this.yaw = 0; this.pitch = -0.05; this.prone = prone; this.dead = false; this.health = 100; this.speed = 0; this.vel.set(0, 0, 0);
    this.fly = 0; this.scoped = this.wantScope = false; this.mag = MAG; this.bolt = this.reloading = 0; this.breath = 1; this.strain = 0; this.recoil = this.recoilV = 0; this.shake = 0; this.sinceHit = 99; this.deadT = 0; this.bodyYaw = Math.PI; this.camInit = false;
    this.pose(1); this.fig.rig.pose.copy(this.want);
  }
  get canFire() { return this.scoped && this.bolt <= 0 && this.reloading <= 0 && this.mag > 0 && !this.dead; }

  hurt(d: number): boolean {
    if (this.dead) return false;
    this.health -= d; this.sinceHit = 0; this.shake = Math.max(this.shake, 0.35);
    if (this.health > 0) return false;
    this.health = 0; this.dead = true; this.wantScope = false; return true;
  }
  fired() { this.mag--; this.bolt = HANDLING.bolt; this.recoilV += 0.17; this.kick = 1; this.strain = Math.min(1, this.strain + 0.05); }
  reload() { if (this.reloading <= 0 && this.mag < MAG && !this.dead) this.reloading = HANDLING.reload; }

  update(dt: number, input: Input | null) {
    this.t += dt; this.sinceHit += dt;
    if (this.sinceHit > 5 && !this.dead) this.health = Math.min(100, this.health + 9 * dt);
    const m = input?.take() ?? { dx: 0, dy: 0, wheel: 0 }, k = (this.scoped ? scopeFov(this.zoomNow) / BASE_FOV : 1) * 0.0021;
    if (!this.dead) { this.yaw -= m.dx * k; this.pitch = clamp(this.pitch - m.dy * k, this.prone ? -0.5 : -0.9, this.prone ? 0.32 : 0.8); }
    if (this.scoped && m.wheel) this.zoom = clamp(this.zoom * Math.exp(-m.wheel * 0.16), 6, 64);
    this.zoomNow = damp(this.zoomNow, this.zoom, 14, dt);

    // Movement
    let fx = 0, fz = 0;
    if (input && !this.dead) { if (input.down('KeyW', 'ArrowUp')) fz++; if (input.down('KeyS', 'ArrowDown')) fz--; if (input.down('KeyD', 'ArrowRight')) fx++; if (input.down('KeyA', 'ArrowLeft')) fx--; }
    const moving = fx !== 0 || fz !== 0, sprint = moving && fz >= 0 && !!input?.down('ShiftLeft', 'ShiftRight');
    if (sprint && this.prone) this.prone = false;
    if (sprint) this.wantScope = false;
    const top = !moving ? 0 : this.scoped || this.fly > 0.2 ? 0 : this.prone ? 0.95 : sprint ? 6.6 : 3.4;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), n = Math.hypot(fx, fz) || 1;
    _v.set((fx * c - fz * s) / n, 0, (-fx * s - fz * c) / n).multiplyScalar(top);
    this.vel.lerp(_v, 1 - Math.exp(-dt * (moving ? 7 : 10)));
    this.pos.addScaledVector(this.vel, dt);
    const [x0, x1, z0, z1] = this.limits; this.pos.x = clamp(this.pos.x, x0, x1); this.pos.z = clamp(this.pos.z, z0, z1);
    for (const b of this.blockers) {
      if (b.r < 0.32 || Math.abs(b.x - this.pos.x) > 4 || Math.abs(b.z - this.pos.z) > 4) continue;
      const ex = this.pos.x - b.x, ez = this.pos.z - b.z, d = Math.hypot(ex, ez), r = b.r + 0.3;
      if (d < r && d > 1e-4 && b.y + b.r > this.pos.y + 0.3) { this.pos.x = b.x + (ex / d) * r; this.pos.z = b.z + (ez / d) * r; }
    }
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // Stamina and breath
    this.strain = clamp(this.strain + (this.speed > 5 ? 0.12 : -0.07) * dt);
    this.holding = this.scoped && !!input?.down('Space') && this.breath > 0;
    this.breath = clamp(this.breath + (this.holding ? -1 / 6 : 1 / 5) * dt);
    if (this.breath <= 0) this.strain = Math.max(this.strain, 0.7);
    this.bolt = Math.max(0, this.bolt - dt);
    if (this.reloading > 0 && (this.reloading -= dt) <= 0) this.mag = MAG;

    // Scope
    const canScope = this.wantScope && !this.dead && this.speed < 2.2;
    this.fly = clamp(this.fly + (canScope ? dt : -dt * 1.4) / FLY);
    this.scoped = canScope && this.fly >= 1;
    const w = (this.holding ? 0.1 : 1) * (this.prone ? 0.22 : 1.15) * (1 + this.strain * 2.6) * 0.001, t = this.t;
    this.recoilV += (-this.recoil * 90 - this.recoilV * 13) * dt; this.recoil += this.recoilV * dt;
    this.aim.yaw = this.yaw + w * (Math.sin(t * 0.83) + 0.55 * Math.sin(t * 1.91 + 1.3)) + this.recoil * 0.22;
    this.aim.pitch = this.pitch + w * (Math.sin(t * 1.13 + 0.7) + 0.5 * Math.sin(t * 2.37)) + this.recoil;
    this.kick = Math.max(0, this.kick - dt * 5); this.shake = Math.max(0, this.shake - dt * 1.3);
    this.pose(dt);
  }

  private pose(dt: number) {
    const p = this.want, rig = this.fig.rig;
    if (this.dead) {
      this.deadT += dt;
      if (!this.doll) { this.doll = new Ragdoll(heightAt); this.doll.start(rig, new Vector3(this.vel.x, 0, this.vel.z), { v: new Vector3(0.4, 0.2, 2.2), limp: 0.4 }); }
      if (!this.doll.asleep) { this.doll.update(dt); this.doll.apply(rig, dt); this.doll.weapon(this.fig.gun.position, this.fig.gun.quaternion, dt); }
      this.fig.strips.uSwing.value.set(0, 0, 0); return;
    }
    if (this.speed > 0.3 && !this.prone) {
      const n = clamp((this.speed - 1.6) / 5), before = this.phase;
      this.phase += (this.speed * dt * lerp(0.58, 0.36, n)) / lerp(0.72, 1.32, n);
      runPose(p, this.phase, n);
      if (Math.floor(before * 2) !== Math.floor(this.phase * 2)) this.onStep(n > 0.5);
    } else if (this.prone) { this.phase += this.speed * dt * 1.3; pronePose(p, clamp(this.pitch, -0.25, 0.25), 0, Math.sin(this.t * (1.6 + this.strain * 3)), clamp(this.speed), this.phase, this.kick); }
    else if (this.wantScope) aimPose(p, this.pitch, 1, this.t, this.kick);
    else idlePose(p, this.t);
    // Heading: along travel when running, along the view otherwise
    const run = this.speed > 0.6 && !this.prone, want = run ? Math.atan2(this.vel.x, this.vel.z) : this.yaw + Math.PI;
    let d = want - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.bodyYaw += d * (1 - Math.exp(-dt * (run ? 9 : 12)));
    rig.pose.toward(p, 1 - Math.exp(-dt * (run ? 16 : 8)), 1 - Math.exp(-dt * 11));
    rig.position.copy(this.pos); rig.rotation.y = this.bodyYaw;
    // Lie along the slope
    const pr = this.prone ? 1 : 0, fx = Math.sin(this.bodyYaw), fz = Math.cos(this.bodyYaw);
    const slope = (heightAt(this.pos.x + fx, this.pos.z + fz) - heightAt(this.pos.x - fx, this.pos.z - fz)) / 2;
    rig.rotation.order = 'YXZ'; rig.rotation.x = damp(rig.rotation.x, -Math.atan(slope) * pr, 8, dt);
    rig.solve();
    this.fig.gun.position.copy(rig.pose.gun); this.fig.gun.quaternion.copy(rig.pose.gunQ);
    this.fig.strips.uSwing.value.set(0, 0, -0.012 * this.speed + 0.012 * Math.sin(this.phase * 12.566) * Math.min(1, this.speed));
  }

  /** Eye behind the scope, from which every shot is measured. */
  eye(out: Vector3) { return out.set(this.pos.x, this.pos.y + (this.prone ? 0.42 : 0.98), this.pos.z); }

  camera(cam: PerspectiveCamera, dt: number, post: any): boolean {
    const blend = smoothstep(0, 1, this.fly), run = clamp((this.speed - 3) / 3.6);
    this.height = damp(this.height, this.dead ? 0.8 : this.prone ? 0.62 : 1.62, 6, dt);
    const s = this.scoped;
    post.scope.value = s ? 1 : 0; post.blur.value = s ? 0.12 : 0.55; post.dof.value = s ? 0 : smoothstep(0.1, 0.75, this.fly); post.dofRadius.value = lerp(0.34, 0.1, blend);
    // A blink of black hides the cut from the eyepiece to the view through the glass.
    post.fade.value = s ? Math.max(0, (post.fade.value as number) - dt * 6) : smoothstep(0.86, 1, this.fly);
    if (s) {
      this.eye(cam.position);
      cam.quaternion.setFromAxisAngle(UP, this.aim.yaw).multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), this.aim.pitch));
      const j = this.shake * 0.0025; if (j) cam.quaternion.multiply(_q.set(Math.sin(this.t * 71) * j, Math.sin(this.t * 83) * j, 0, 1).normalize());
      cam.fov = scopeFov(this.zoomNow); cam.near = 250;
      return true;
    }
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), dist = this.prone ? 2.5 : lerp(2.9, 3.5, run);
    _w.set(this.pos.x + cy * 0.42, this.pos.y + this.height, this.pos.z - sy * 0.42);
    _v.set(sy * cp, -Math.sin(this.pitch), cy * cp);
    let d = dist;
    for (const b of this.blockers) {
      if (Math.abs(b.x - _w.x) > 6 || Math.abs(b.z - _w.z) > 6) continue;
      const ox = b.x - _w.x, oy = b.y - _w.y, oz = b.z - _w.z, along = ox * _v.x + oy * _v.y + oz * _v.z, off = ox * ox + oy * oy + oz * oz - along * along, r = b.r + 0.2;
      if (along > 0 && off < r * r) d = Math.min(d, Math.max(0.9, along - Math.sqrt(r * r - off)));
    }
    _w.addScaledVector(_v, d);
    _w.y = Math.max(_w.y, heightAt(_w.x, _w.z) + 0.24);
    if (!this.camInit) { this.camPos.copy(_w); this.camInit = true; }
    this.camPos.lerp(_w, 1 - Math.exp(-dt * 18));
    cam.position.copy(this.camPos);
    cam.quaternion.setFromAxisAngle(UP, this.yaw).multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), this.pitch));
    const bob = run * 0.004, j = this.shake * this.shake * 0.03;
    cam.quaternion.multiply(_q.set(Math.sin(this.phase * 12.566) * bob + Math.sin(this.t * 67) * j, Math.sin(this.phase * 6.283) * bob * 0.7 + Math.sin(this.t * 59) * j, Math.sin(this.t * 73) * j, 1).normalize());
    cam.fov = lerp(BASE_FOV + run * 5, 30, blend); cam.near = lerp(0.12, 0.02, blend);
    if (blend > 0) {
      // Fly to the eyepiece along the rifle's own axis.
      const g = this.fig.gun; this.fig.rig.updateMatrixWorld(true);
      const u = this.fly, near = smoothstep(0.35, 1, u);
      _w.set(lerp(-0.3, 0, near), EYE.y + lerp(0.2, 0, near), lerp(-0.75, EYEPIECE.z - 0.035, near)); g.localToWorld(_w);
      cam.position.lerp(_w, smoothstep(0, 0.6, u));
      _w.copy(EYEPIECE); _w.z += 0.4; g.localToWorld(_w);
      _w.sub(cam.position).normalize(); _q2.setFromUnitVectors(_v.set(0, 0, -1), _w);
      // Keep the horizon level
      const yaw = Math.atan2(-_w.x, -_w.z), pitch = Math.asin(clamp(_w.y, -1, 1));
      _q2.setFromAxisAngle(UP, yaw).multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), pitch));
      cam.quaternion.slerp(_q2, smoothstep(0.05, 0.8, this.fly));
    }
    return false;
  }
}
