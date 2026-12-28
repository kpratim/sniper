// How the animals by the river move: gaits, grazing, swimming, flight, and going limp. Each follows its `Beast`.
import { Group, Matrix4, Vector3, type PerspectiveCamera } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { KINDS, Wild, type Beast } from '../game/animals.ts';
import { Puppet, type Leg, type Zoo } from '../models/puppet.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), _m = new Matrix4(), _r = new Matrix4(), _p = V(), TAU = Math.PI * 2;
/** `walk`, `run`: metres covered by one full stride. `high`: how far a foot is lifted. `flex`: how much the back bends at a run. `lie`: half its width, on which it lies when dead. `graze`: turn of neck, nape and head with the mouth on the ground. */
interface Gait { walk: number; run: number; high: number; flex: number; lie: number; graze: [number, number, number]; tail: number }
const GAITS: Record<'jaguar' | 'capybara' | 'tapir', Gait> = {
  jaguar: { walk: 0.95, run: 2.3, high: 0.09, flex: 0.34, lie: 0.125, graze: [0.42, 0.2, -0.05], tail: 7 },
  capybara: { walk: 0.5, run: 1.05, high: 0.05, flex: 0.16, lie: 0.16, graze: [0.5, 0.28, 0.05], tail: 0 },
  tapir: { walk: 1.05, run: 2.0, high: 0.1, flex: 0.12, lie: 0.225, graze: [0.72, 0.2, -0.12], tail: 1 },
};
/** When in the stride each foot is set down: hind left, fore left, hind right, fore right. */
const WALK = [0, 0.25, 0.5, 0.75], RUN = [0, 0.5, 0.1, 0.62];

/** Pixels that a metre takes up at some distance: what decides how much detail is drawn. */
export const sharpness = (cam: PerspectiveCamera, d: number, lines = 1080) => lines / (2 * Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, d));
export const detail = (px: number) => (px > 34 ? 0 : px > 9 ? 1 : 2);
const _way = V();
/** The level of detail for an animal at `p`. Outside the picture the plainest one is enough, for its shadow. */
export function tierOf(cam: PerspectiveCamera, p: { x: number; y: number; z: number }) { _p.set(p.x, p.y + 0.4, p.z).sub(cam.position); const d = _p.length(), half = (cam.fov * Math.PI) / 360, wide = Math.atan(Math.tan(half) * Math.max(1, cam.aspect)) * 1.25 + 2 / Math.max(2, d); return _p.angleTo(cam.getWorldDirection(_way)) > wide ? 2 : detail(sharpness(cam, d)); }

interface Figure { b: Beast; p: Puppet; legs: Leg[]; phase: number; last: number; amp: number; blend: number }
type Height = (x: number, z: number) => number;
export class WildView {
  /** True while the graphics card is being prepared: everything is drawn, near or not. */ warming = false; readonly root = new Group(); private all: Figure[]; private was = 0;
  constructor(private wild: Wild, zoo: Zoo, private ground: Height) {
    this.all = wild.all.map((b) => { const p = new Puppet(zoo[b.kind]), L = b.kind === 'caiman' ? [] : b.kind === 'heron' ? ['L', 'R'].map((s) => p.leg([`thigh${s}`, `shin${s}`, `hock${s}`, `foot${s}`])) : ['L', 'R'].flatMap((s) => [p.leg([`thigh${s}`, `shin${s}`, `hock${s}`, `foot${s}`]), p.leg([`arm${s}`, `fore${s}`, `wrist${s}`, `paw${s}`])]); p.root.matrixAutoUpdate = false; this.root.add(p.root); return { b, p, legs: L, phase: b.id * 0.37, last: b.step, amp: 0, blend: 0 }; });
    this.update(0);
  }
  /** Shows every level of detail at once, so that the graphics card has met them all before play. */
  warm(on: boolean) { this.warming = on; for (const f of this.all) f.p.show(on ? -1 : 2); }
  /** Where the head really is, so that a bullet meets it where it is seen. */
  private face(f: Figure) { const { b, p } = f, [y, z] = KINDS[b.kind].head.at, i = p.id('head'), w = V(0, y, z).sub(p.J[i]).applyQuaternion(p.Q[i]).add(p.P[i]).applyMatrix4(p.root.matrix); b.face = { x: w.x, y: w.y, z: w.z }; }

  update(t: number, cam?: PerspectiveCamera) {
    const dt = clamp(t - this.was, 0, 0.1); this.was = t;
    for (const f of this.all) {
      f.b = this.wild.all[f.b.id]; if (f.b.step < f.last) f.last = f.b.step; if (cam && !this.warming) f.p.show(tierOf(cam, f.b.p));
      if (f.b.kind === 'caiman') this.swim(f, t); else if (f.b.kind === 'heron') this.bird(f, t, dt); else this.walk(f, GAITS[f.b.kind as keyof typeof GAITS], t, dt); f.p.write(); this.face(f); f.p.root.matrixWorldNeedsUpdate = true;
    }
  }

  private walk(f: Figure, g: Gait, t: number, dt: number) {
    const { b, p } = f, limp = Wild.lives(b) ? 0 : smoothstep(0, 0.8, b.roll), id = b.id * 1.9, run = smoothstep(0.25, 0.6, b.pace), stride = lerp(g.walk, g.run, run), moved = b.step - f.last; f.last = b.step; f.phase += moved / (stride * b.size); f.amp += ((moved > 1e-5 && !limp ? 1 : 0) - f.amp) * Math.min(1, dt * 7);
    const still = (1 - f.amp) * (1 - limp), calm = b.mood === 'rest' ? smoothstep(-0.1, 0.35, Math.sin(t * 0.31 + id)) * still : 0, air = Math.sin(f.phase * TAU), bound = run * f.amp, breath = Math.sin(t * (1.5 + run * 5) + id), roll = (b.roll * Math.PI) / 2, s = b.size;
    // It stands along the slope, and lies on its side when dead.
    const sx = Math.sin(b.yaw), cz = Math.cos(b.yaw), l = 0.4 * s, up = this.ground(b.p.x + sx * l, b.p.z + cz * l), dn = this.ground(b.p.x - sx * l, b.p.z - cz * l), flat = b.p.y < Math.max(up, dn) + 0.4 ? 1 : 0, base = p.root.matrix; base.makeRotationY(b.yaw).setPosition(b.p.x, lerp(b.p.y, (up + dn) / 2 - 0.022, flat) + Math.sin(roll) * g.lie * s, b.p.z); base.multiply(_m.makeRotationX(-Math.atan2(up - dn, 2 * l) * flat)).multiply(_m.makeRotationZ(roll)).multiply(_m.makeScale(s, s, s));
    // Back: rolls along at a walk, folds and stretches at a run.
    const flex = g.flex * bound * air, sway = 0.05 * f.amp * (1 - run) * Math.sin(f.phase * TAU), look = still * (1 - calm) * Math.sin(t * 0.47 + id * 2.3) * 0.45, high = p.J[p.id('loin')].y, crouch = -0.12 * high * (limp * (1 - limp) * 4) - 0.02 * high * bound + 0.045 * high * bound * Math.cos(f.phase * TAU) + 0.012 * high * f.amp * (1 - run) * Math.cos(f.phase * TAU * 2);
    p.turn('loin', -flex * 0.3, sway * 0.5, 0); p.turn('pelvis', -flex * 0.75, sway * 0.8, 0.04 * f.amp * (1 - run) * air); p.turn('chest', flex * 0.85 + 0.008 * breath + 0.1 * calm, -sway, -0.03 * f.amp * (1 - run) * air);
    const nod = 0.05 * f.amp * (1 - run) * Math.sin(f.phase * TAU * 2 + 0.6), G = g.graze.map((a) => a * calm), stretch = bound * 0.18; p.turn('neck', G[0] + nod - flex * 0.5 + stretch, look * 0.35 - limp * 0.12, 0); p.turn('nape', G[1] - nod * 0.4 + stretch * 0.6 + limp * 0.1, look * 0.3 - limp * 0.12, 0); p.turn('head', G[2] - nod * 0.6 - stretch * 1.4 - 0.05 * calm * Math.sin(t * 5) + limp * 0.15, look * 0.6, look * 0.12 - limp * 0.1);
    p.turn('jaw', calm * 0.07 * Math.max(0, Math.sin(t * 5.2 + id)) + bound * 0.09 + limp * 0.14, 0, 0); for (const [S, q] of [['L', 1], ['R', -1]] as const) { const flick = Math.max(0, Math.sin(t * 0.9 + id * 3 + q)) ** 24 * Math.sin(t * 34); p.turn(`ear${S}`, bound * -0.5 - 0.08, q * (0.25 * Math.sin(t * 0.6 + q + id) + 0.5 * flick) * (1 - limp), 0); }
    if (g.tail > 1) for (let i = 0; i < g.tail; i++) p.turn(`tail${i}`, (i < 2 ? 0.28 : 0.1) * bound - (i > 3 ? 0.13 * (0.6 + 0.4 * Math.sin(t * 0.7 + id)) : 0) * (1 - limp), (0.05 + i * 0.028) * Math.sin(t * (1.1 + bound * 4) - i * 0.65 + id) * (1 - limp) - flex * 0.05, 0); else if (g.tail) p.turn('tail0', -0.15 + 0.3 * bound, 0.4 * Math.max(0, Math.sin(t * 0.8 + id)) ** 6 * Math.sin(t * 16), 0);
    const land = lerp(0.63, 0.36, run), feet = f.legs.map((leg, i) => {
      const at = WALK[i] + (((RUN[i] - WALK[i] + 1.5) % 1) - 0.5) * run, ph = (((f.phase - at) % 1) + 1) % 1, on = ph < land, u = on ? ph / land : (ph - land) / (1 - land), S = stride * land * f.amp, front = i % 2 === 1, e = u * u * (3 - 2 * u), to = leg.rest.clone(); to.z += on ? S * (0.5 - u) : S * (e - 0.5); if (!front) to.z -= 0.1 * S * run; const lift = on ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 1.2 * f.amp; to.y += lift * lerp(g.high, g.high * 2.4, run); to.x *= 1 - 0.25 * f.amp;
      // The heel rises before the foot leaves the ground, and the foot folds back on its way forward.
      const push = on ? smoothstep(0.62, 1, u) * 0.55 * f.amp : 0, fold = push + (on ? 0 : lerp(0.55, front ? 1.25 : 0.95, Math.sin(Math.PI * Math.min(1, u * 1.1))) * (1 - e) * f.amp * lerp(0.85, front ? 1.1 : 0.9, run)), toe = push * 0.6 + (on ? 0 : 1.1 * (1 - e) * f.amp); return { leg, to, fold, toe, front, i, reach: on ? S * (0.5 - u) : S * (e - 0.5) };
    });
    for (const o of feet) if (o.front) p.turn(`blade${o.i < 2 ? 'L' : 'R'}`, -0.45 * clamp(o.reach / Math.max(0.3, g.walk), -0.7, 0.7) + 0.1 * limp, 0, 0);
    p.spine(_p.set(0, crouch, 0)); if (still > 0.02 || f.amp > 0.02) { const inv = _r.copy(base).invert(); for (const o of feet) { const w = V(o.to.x, 0, o.to.z).applyMatrix4(base); w.y = this.ground(w.x, w.z); o.to.y += clamp(w.applyMatrix4(inv).y, -0.2, 0.2) * flat * (1 - limp); } }
    for (const o of feet) {
      // Dead, the legs lie half bent, one on top of the other.
      if (limp) { const h = o.leg.rest.y, top = p.J[o.leg.ids[0]], upper = o.i < 2 ? 1 : 0, down = V(-g.lie / s + 0.03 + upper * 0.055 + (o.front ? 0.01 : 0), h + (top.y - h) * 0.12 + 0.03 * upper, o.leg.rest.z + (o.front ? 0.17 : 0.1) * high + (upper ? -0.09 : 0.03) * high); o.to.lerp(down, limp); o.fold = lerp(o.fold, o.front ? 0.35 : 0.25, limp); o.toe = lerp(o.toe, 0.75, limp); }
      p.reach(o.leg, o.to, o.fold, o.toe);
    }
  }

  private swim(f: Figure, t: number) {
    const { b, p } = f, dead = Wild.lives(b) ? 0 : smoothstep(0, 1, b.roll), moved = b.step - f.last, dtFast = clamp(moved * 60, 0, 1); f.last = b.step; f.amp += (dtFast - f.amp) * 0.06; f.phase += moved * 1.4; const id = b.id * 2.1, A = (0.05 + 0.17 * f.amp) * (1 - dead), w = t * 0.7 + f.phase * TAU + id;
    p.root.matrix.makeRotationY(b.yaw).setPosition(b.p.x, b.p.y - 0.012 + 0.008 * Math.sin(t * 1.1 + id) - dead * 0.02, b.p.z).multiply(_m.makeRotationZ(b.roll * Math.PI * 0.93)).multiply(_m.makeRotationX(0.012 * Math.sin(t * 0.7 + id))).multiply(_m.makeScale(b.size, b.size, b.size));
    p.turn('loin', 0, A * 0.35 * Math.sin(w), 0); p.turn('chest', 0, A * 0.3 * Math.sin(w + 0.9), 0); p.turn('neck', 0, -A * 0.5 * Math.sin(w + 0.5) + 0.14 * Math.sin(t * 0.23 + id) * (1 - dead), 0); p.turn('head', dead * 0.1, -A * 0.35 * Math.sin(w) + 0.1 * Math.sin(t * 0.23 + id - 0.5) * (1 - dead), 0); p.turn('jaw', dead * 0.22 + 0.015, 0, 0); p.turn('pelvis', 0, -A * 0.5 * Math.sin(w - 0.6), 0); for (let i = 0; i < 7; i++) p.turn(`tail${i}`, dead * 0.05, A * (0.55 + i * 0.13) * Math.sin(w - 1.1 - i * 0.62) + dead * 0.08, 0);
    for (const s of [1, -1]) { const S = s > 0 ? 'L' : 'R', k = 0.25 * Math.sin(w + s) * f.amp; p.turn(`arm${S}`, 0, s * (0.5 * f.amp + k) * (1 - dead), dead * s * 0.4); p.turn(`shin${S}`, 0, s * (0.4 * f.amp - k) * (1 - dead), dead * s * 0.4); } p.spine(_p.set(0, 0, 0));
  }

  private bird(f: Figure, t: number, dt: number) {
    const { b, p } = f, id = b.id * 2.7, alive = Wild.lives(b), want = b.mood === 'fly' || (b.mood === 'fall' && b.p.y > 0.6) ? 1 : 0; f.blend += clamp(want - f.blend, -dt * 3.2, dt * 5); const k = smoothstep(0, 1, f.blend), limp = alive ? 0 : smoothstep(0, 0.9, b.roll), up = Math.sin((b.roll * Math.PI) / 2) * 0.075 * (1 - k), rise = b.mood === 'fly' ? 1 - Math.min(1, b.t / b.span) * 1.6 : 0; p.wings(f.blend > 0.12);
    const beat = t * (alive ? 11.5 : 5) + id, flap = Math.sin(beat), glide = b.mood === 'fly' ? smoothstep(0.5, 0.7, b.t / b.span) * 0.6 : 0, amp = (1 - glide) * k * (alive ? 1 : 0.35);
    p.root.matrix.makeRotationY(b.yaw).setPosition(b.p.x, b.p.y + up - 0.07 * (1 - k) + k * amp * 0.05 * Math.cos(beat), b.p.z).multiply(_m.makeRotationZ((b.roll * Math.PI) / 2 * (1 - k * 0.6))).multiply(_m.makeScale(b.size, b.size, b.size));
    // Standing it waits with a folded neck, stretches it to look about, and leans in when it hunts.
    const calm = alive && b.mood === 'rest' ? 1 - k : 0, high = calm * smoothstep(-0.2, 0.6, Math.sin(t * 0.21 + id)), hunt = calm * smoothstep(0.35, 0.8, Math.sin(t * 0.33 + id * 1.7)) * (1 - high), look = calm * Math.sin(t * 0.4 + id) * 0.5, s0 = 0.03 * Math.sin(t * 1.4 + id);
    p.turn('chest', hunt * 0.35 - high * 0.12 + k * (0.38 - rise * 0.3) + limp * 0.1, 0, 0); p.turn('pelvis', -hunt * 0.1 + k * 0.12, 0, 0); const N = [[0.1, -0.12, -0.35], [0.3, -0.2, -0.95], [0.2, 0.28, -0.75], [0.25, 0.22, 1.35], [0.15, 0.0, 1.15]]; N.forEach(([h, u, w], i) => p.turn(`n${i}`, h * hunt * 1.5 + u * high + w * k + s0 * (i % 2 ? 1 : -1) * calm + limp * (0.35 - i * 0.1), look * 0.15 - limp * 0.16, 0)); p.turn('head', -0.55 * hunt + 0.06 * high - k * 0.75 + limp * 0.4, look * 0.6, 0);
    for (const s of [1, -1]) { const S = s > 0 ? 'L' : 'R'; p.turn(`wingA${S}`, -0.28 * k + 0.12 * Math.cos(beat) * amp, s * (0.05 + 0.1 * Math.max(0, -Math.cos(beat)) * amp), s * (0.1 * k + 0.62 * flap * amp)); p.turn(`wingB${S}`, 0, s * 0.28 * Math.max(0, Math.cos(beat)) * amp, s * (0.05 * k + 0.35 * Math.sin(beat - 0.7) * amp)); p.turn(`wingC${S}`, 0.18 * Math.cos(beat) * amp, s * 0.35 * Math.max(0, Math.cos(beat)) * amp, s * (0.42 * Math.sin(beat - 1.35) * amp)); }
    p.spine(_p.set(0, -0.05 * hunt, 0)); f.legs.forEach((leg, i) => { const s = i ? -1 : 1, to = leg.rest.clone(); to.lerp(V(s * 0.03, 0.5 + 0.03 * flap * amp, -0.72), k).lerp(V(-0.03 + (i ? 0 : 0.03), 0.16, 0.12 - i * 0.1), limp * (1 - k)); p.reach(leg, to, lerp(0, 1.5, k) + limp * 0.4, lerp(0, 1.75, k) + limp * 1.1, V(0, k * 0.4, 1)); });
  }
}
