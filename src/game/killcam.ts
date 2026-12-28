// Close-up on the kill that ends an act. The mission stands still while it plays: only bodies, smoke and debris move, in slow motion.
import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { segBox } from './hits.ts';
import type { Solid } from './ragdoll.ts';

const UP = new Vector3(0, 1, 0), FOV = 34;
/** Clicks before this are the player still shooting, not asking to skip. */
export const SKIP_AFTER = 0.8;
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3();

/** What the camera has to frame and what may stand in its way. */
export interface Stage {
  /** Chest at the moment of the hit, and where the body comes to rest. */ focus: Vector3; land: Vector3;
  /** Points to keep in sight: at the start (0) or the end (1) of the move, and how much each matters. */ marks: [0 | 1, Vector3, number][];
  /** Way the victim faces, in radians, if that matters. */ facing: number | null;
  /** Distance at the start and at the end. */ near: number; far: number; heights: number[];
  boxes: Solid[]; balls: { x: number; y: number; z: number; r: number }[]; people: Vector3[]; fires: Vector3[];
  sun: Vector3; ground: (x: number, z: number) => number;
}
export interface View { from: Vector3; to: Vector3 }

const toBox = (s: Solid, p: Vector3, out: Vector3) => { const dx = p.x - s.x, dz = p.z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return out.set(dx * c - dz * n, p.y - s.y, dx * n + dz * c); };
const inBox = (s: Solid, p: Vector3, m: number) => { toBox(s, p, _a); return _a.x > s.lo[0] - m && _a.x < s.hi[0] + m && _a.y > s.lo[1] - m && _a.y < s.hi[1] + m && _a.z > s.lo[2] - m && _a.z < s.hi[2] + m; };
/** Distance from a point to a segment. */
const off = (p: Vector3, a: Vector3, b: Vector3) => { _a.copy(b).sub(a); const t = clamp(_b.copy(p).sub(a).dot(_a) / Math.max(_a.lengthSq(), 1e-9)); return _b.copy(a).addScaledVector(_a, t).distanceTo(p); };

/** True when a truck, a rock or the ground hides `to` from `from`. */
export function hidden(s: Stage, from: Vector3, to: Vector3): boolean {
  for (const b of s.boxes) if (segBox(toBox(b, from, _a), toBox(b, to, _b), b.lo as [number, number, number], b.hi as [number, number, number]) >= 0) return true;
  for (const b of s.balls) if (off(_c.set(b.x, b.y, b.z), from, to) < b.r) return true;
  for (let i = 1; i < 8; i++) { _a.lerpVectors(from, to, i / 8); if (_a.y < s.ground(_a.x, _a.z)) return true; }
  return false;
}

/** Best of a ring of camera places: clear sight first, then sun on the subject, a face rather than a back, and the fall seen side-on. */
export function pickView(s: Stage): View {
  const mid = _c.lerpVectors(s.focus, s.land, 0.5).clone(), fall = s.land.clone().sub(s.focus).setY(0), sun = s.sun.clone().setY(0).normalize();
  if (fall.lengthSq() > 0.01) fall.normalize(); else fall.set(0, 0, 0);
  const place = (a: number, d: number, h: number) => { const x = mid.x + Math.sin(a) * d, z = mid.z + Math.cos(a) * d; return new Vector3(x, Math.max(s.ground(x, z), s.focus.y - 2.2) + h, z); };
  let best: View | null = null, top = -Infinity;
  for (let i = 0; i < 32; i++) for (const h of s.heights) {
    const a = (i / 32) * Math.PI * 2, sweep = 0.12, ends = [place(a, s.near, h), place(a + sweep, s.far, h)], dir = new Vector3(Math.sin(a), 0, Math.cos(a));
    let v = -Math.abs(dir.dot(sun) - 0.6) * 1.8 - Math.abs(h - s.heights[1]) * 0.4 - 0.8 * Math.abs(dir.dot(fall));
    if (s.facing !== null) v += 1.2 * Math.cos(a - s.facing);
    for (const e of ends) {
      for (const b of s.boxes) if (inBox(b, e, 0.45)) v -= 20;
      for (const b of s.balls) if (_a.set(b.x, b.y, b.z).distanceTo(e) < b.r + 0.4) v -= 20;
      for (const p of s.people) if (p.distanceTo(e) < 1.2) v -= 8;
      for (const f of s.fires) v -= Math.max(0, 11 - Math.hypot(f.x - e.x, f.z - e.z)) * 1.2;
    }
    for (const [k, m, w] of s.marks) {
      if (hidden(s, ends[k], m)) v -= w;
      for (const p of s.people) if (off(p, ends[k], m) < 0.5) v -= w * 0.6;
      for (const f of s.fires) if (off(f, ends[k], m) < 2.2) v -= w * 0.6;
    }
    if (v > top) { top = v; best = { from: ends[0], to: ends[1] }; }
  }
  return best!;
}

/** Simulated seconds per real second: nearly still at the hit, then slow, then close to full speed as the body settles. Blasts run faster, or the fireball would fill the screen. */
export const pace = (t: number, length: number, blast = false) => lerp(blast ? lerp(0.35, 0.65, smoothstep(0, 0.4, t)) : lerp(0.1, 0.42, smoothstep(0.15, 0.55, t)), 0.85, smoothstep(length * 0.5, length * 0.85, t));

export interface Cut {
  view: View; length: number; blast: boolean;
  /** Where to look now. */ follow: (out: Vector3) => Vector3;
  /** The victim, or null when the shot is of a truck. */ star: object | null;
  /** Travels along with what it follows, for moving trucks. */ ride: boolean;
}

export class KillCam {
  active = false;
  /** Real and simulated seconds since the hit. */ t = 0; sim = 0;
  private length = 3; private cut!: Cut; private aim = new Vector3(); private from = new Vector3(); private landed = false;

  start(cut: Cut) { this.active = true; this.t = this.sim = 0; this.cut = cut; this.length = cut.length; this.landed = false; cut.follow(this.aim); this.from.copy(this.aim); }
  cancel() { this.active = false; }
  get star() { return this.cut.star; }
  get canSkip() { return this.active && this.t > SKIP_AFTER; }
  /** Ends early, with the same short fade. */
  skip() { if (this.canSkip) this.length = Math.min(this.length, this.t + 0.12); }

  /** Advances by real time and returns the simulated time that passed. */
  step(dt: number): number {
    const s = dt * pace(this.t, this.length, this.cut.blast); this.t += dt; this.sim += s;
    if (this.t >= this.length) this.active = false;
    return s;
  }
  /** Follows the body. Returns true once, when it reaches the ground. */
  track(dt: number, ground: (x: number, z: number) => number): boolean {
    this.cut.follow(_a); this.aim.lerp(_a, 1 - Math.exp(-dt * 7));
    if (!this.cut.star || this.landed || _a.y - ground(_a.x, _a.z) > 0.42) return false;
    return (this.landed = true);
  }
  camera(cam: PerspectiveCamera, post: any) {
    const k = smoothstep(0, 1, this.t / this.length);
    cam.position.lerpVectors(this.cut.view.from, this.cut.view.to, k); if (this.cut.ride) { cam.position.x += this.aim.x - this.from.x; cam.position.z += this.aim.z - this.from.z; } cam.up.copy(UP); cam.fov = FOV; cam.near = 0.12; cam.lookAt(this.aim);
    // Cuts hide behind a short fade. No motion blur on the first frames: the view has jumped 600 m.
    post.fade.value = Math.max(1 - this.t / 0.16, clamp(1 - (this.length - this.t) / 0.12), 0);
    post.scope.value = 0; post.damage.value = 0; post.blur.value = this.t < 0.12 ? 0 : 0.4; post.dof.value = 0;
  }
}
