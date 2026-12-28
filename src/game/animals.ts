// The animals along the river: what each one does, what frightens it, and how it falls. Pure. The monkeys have rules of their own.
import { rng } from '../core/math.ts';
import type { P3 } from './ballistics.ts';
import { segCapsule } from './hits.ts';

export type Species = 'capybara' | 'tapir' | 'jaguar' | 'caiman' | 'heron';
/** Metres and seconds. `body` runs from `a` to `b`, each a height and a distance forward of the middle, and is `r` thick; so is the head. `fear`: a bullet landing this close sets it off. */
interface Kind { walk: number; run: number; fear: number; body: { a: [number, number]; b: [number, number]; r: number }; head: { at: [number, number]; r: number } }
export const KINDS: Record<Species, Kind> = {
  capybara: { walk: 0.45, run: 5, fear: 16, body: { a: [0.36, -0.36], b: [0.38, 0.28], r: 0.2 }, head: { at: [0.5, 0.54], r: 0.14 } },
  tapir: { walk: 0.6, run: 6, fear: 18, body: { a: [0.68, -0.55], b: [0.72, 0.45], r: 0.29 }, head: { at: [0.82, 0.88], r: 0.18 } },
  jaguar: { walk: 0.8, run: 9, fear: 14, body: { a: [0.53, -0.48], b: [0.54, 0.38], r: 0.18 }, head: { at: [0.66, 0.7], r: 0.14 } },
  caiman: { walk: 0.3, run: 1.6, fear: 12, body: { a: [-0.02, -0.7], b: [0, 0.6], r: 0.19 }, head: { at: [0.03, 0.95], r: 0.13 } },
  heron: { walk: 0, run: 0, fear: 20, body: { a: [0.6, -0.16], b: [0.7, 0.12], r: 0.14 }, head: { at: [1.08, 0.24], r: 0.1 } },
};
/** Where one lives. On land: from `x0` to `x1`, `off` metres up from the water. In the river: the same, `off` metres out. Birds use `spots`. */
export interface Home { kind: Species; x0: number; x1: number; off: number }
export type Mood = 'rest' | 'go' | 'flee' | 'under' | 'fly' | 'fall' | 'dead';
export interface Beast { id: number; home: Home; kind: Species; mood: Mood; /** Its feet, or the water line for a caiman. */ p: P3; /** 0 is toward Wren. */ yaw: number; /** Seconds in this mood, and until it ends. */ t: number; span: number; goal: { x: number; z: number }; from: P3; v: P3; /** Which spot a bird has taken. */ spot: number; /** Metres walked, for the legs. */ step: number; pace: number; /** 0 upright, 1 on its side. */ roll: number; size: number; /** Middle of the head as it is drawn, once it has been: it may graze or look round. */ face?: P3 }
type Level = (x: number, z: number) => number;

/** Seconds a caiman takes to go under or come up, and how deep it goes. */
const DIVE = 0.9, DEEP = 1.3;

export class Wild {
  readonly all: Beast[] = []; private random: () => number;
  /** Something for the ear and the eye: a cry, a body landing, a splash. */ onSound: (what: 'cry' | 'land' | 'splash', b: Beast) => void = () => {};
  /** `edge`: the water line at each x. */
  constructor(readonly homes: Home[], readonly spots: { x: number; z: number }[], private edge: (x: number) => number, private seed = 91) { this.random = rng(seed); this.reset(); }

  reset() {
    this.random = rng(this.seed); this.all.length = 0; let bird = 0;
    this.homes.forEach((home, id) => {
      const spot = home.kind === 'heron' ? bird++ : -1, x = this.room(home, id), at = spot < 0 ? { x, z: this.place(home, x) } : this.spots[spot], p = { x: at.x, y: 0, z: at.z };
      this.all.push({ id, home, kind: home.kind, mood: 'rest', p, yaw: this.R(-1.6, 1.6), t: this.R(0, 5), span: this.R(6, 14) + (spot < 0 ? 0 : 24), goal: { x: p.x, z: p.z }, from: { ...p }, v: { x: 0, y: 0, z: 0 }, spot, step: 0, pace: 0, roll: 0, size: this.R(0.92, 1.1) });
    });
  }
  private R(a: number, b: number) { return a + this.random() * (b - a); }
  /** A place in its home with room for its body: not where another one stands or is going. */
  private room(h: Home, id: number) { let x = 0; for (let i = 0; i < 60; i++) { x = this.R(h.x0, h.x1); if (this.all.every((o) => o.id === id || o.spot >= 0 || Math.min(Math.abs(o.p.x - x), Math.abs(o.goal.x - x)) > 2.6)) break; } return x; }
  private place(h: Home, x: number) { return h.kind === 'caiman' ? this.edge(x) + h.off + this.R(0, 5) : this.edge(x) - h.off - this.R(0, 0.9); }
  static lives(b: Beast) { return b.mood !== 'fall' && b.mood !== 'dead'; }

  /** What a bullet can hit: both ends of the body, and the head. */
  static shape(b: Beast): { a: P3; b: P3; r: number; head: P3; hr: number } {
    const k = KINDS[b.kind], s = Math.sin(b.yaw), c = Math.cos(b.yaw), at = ([y, z]: [number, number]): P3 => ({ x: b.p.x + s * z * b.size, y: b.p.y + y * b.size, z: b.p.z + c * z * b.size });
    return { a: at(k.body.a), b: at(k.body.b), r: k.body.r * b.size, head: b.face ?? at(k.head.at), hr: k.head.r * b.size };
  }
  /** First animal on the way from `p` to `q`. One under water is safe. */
  test(p: P3, q: P3): { t: number; b: Beast } | null {
    let best: { t: number; b: Beast } | null = null;
    for (const b of this.all) { if (!Wild.lives(b) || b.p.y < -0.3) continue; const s = Wild.shape(b); for (const t of [segCapsule(p, q, s.a, s.b, s.r), segCapsule(p, q, s.head, s.head, s.hr)]) if (t >= 0 && (!best || t < best.t)) best = { t, b }; }
    return best;
  }

  shot(b: Beast, dir: P3) {
    if (!Wild.lives(b)) return; b.v = b.mood === 'fly' ? { x: dir.x * 2 + this.R(-1, 1), y: 0.4, z: dir.z * 2 } : { x: 0, y: 0, z: 0 }; b.mood = 'fall'; b.t = 0; b.pace = 0;
    this.onSound('cry', b); this.scare(b.p, 9);
  }
  /** Everyone near `p` takes flight. Without a distance, each kind has its own. */
  scare(p: { x: number; z: number }, near?: number) { for (const b of this.all) if (Wild.lives(b) && b.mood !== 'flee' && b.mood !== 'fly' && b.mood !== 'under' && Math.hypot(b.p.x - p.x, b.p.z - p.z) < (near ?? KINDS[b.kind].fear)) this.flee(b, p.x); }

  private flee(b: Beast, x: number) {
    b.t = 0; if (b.kind === 'heron') return this.takeOff(b);
    const { x0, x1 } = b.home, far = Math.abs(x - x0) > Math.abs(x - x1) ? x0 : x1; this.head(b, far + (x0 + x1 - 2 * far) * this.R(0, 0.12) + Math.sign(x0 + x1 - 2 * far) * (b.id % 2) * 3.4);
    if (b.kind === 'caiman') { b.mood = 'under'; b.span = this.R(7, 12); this.onSound('splash', b); } else b.mood = 'flee';
  }
  private head(b: Beast, x: number) { b.goal = { x, z: this.place(b.home, x) }; }
  private takeOff(b: Beast) {
    const free = this.spots.map((_, i) => i).filter((i) => !this.all.some((o) => o.spot === i && Wild.lives(o))); if (!free.length) { b.span = this.R(8, 20); return; }
    b.spot = free[Math.floor(this.random() * free.length)]; b.goal = { ...this.spots[b.spot] }; b.from = { ...b.p }; b.mood = 'fly'; b.span = 3.2 + Math.hypot(b.goal.x - b.p.x, b.goal.z - b.p.z) * 0.12;
  }

  update(dt: number, ground: Level) {
    for (const b of this.all) {
      b.t += dt; const k = KINDS[b.kind];
      if (b.mood === 'rest') { b.pace = Math.max(0, b.pace - dt * 3); b.p.y = this.floor(b, ground); if (b.t > b.span) { b.t = 0; if (b.kind === 'heron') this.takeOff(b); else { b.mood = 'go'; this.head(b, this.room(b.home, b.id)); } } }
      else if (b.mood === 'go' || b.mood === 'flee' || b.mood === 'under') {
        const fast = b.mood !== 'go', dx = b.goal.x - b.p.x, dz = b.goal.z - b.p.z, d = Math.hypot(dx, dz), v = Math.min(fast ? k.run : k.walk, 0.15 + d * 3), there = d < 0.15;
        if (!there) { const s = Math.min(d, v * dt), off = Math.atan2(Math.sin(Math.atan2(dx, dz) - b.yaw), Math.cos(Math.atan2(dx, dz) - b.yaw)); b.yaw += off * Math.min(1, dt * (fast ? 9 : 2.5)); b.p.x += (dx / d) * s; b.p.z += (dz / d) * s; b.step += s; b.pace += (v / k.run - b.pace) * Math.min(1, dt * 5); }
        if (b.mood === 'under') { b.p.y = -DEEP * Math.max(0, Math.min(1, b.t / DIVE, (b.span - b.t) / DIVE)); if (b.t >= b.span) this.settle(b); } else { b.p.y = this.floor(b, ground); if (there) this.settle(b); }
      } else if (b.mood === 'fly') {
        const s = Math.min(1, b.t / b.span), e = s * s * (3 - 2 * s), y0 = this.floor(b, ground), high = 5 + b.span * 0.9; b.yaw += Math.atan2(Math.sin(Math.atan2(b.goal.x - b.from.x, b.goal.z - b.from.z) - b.yaw), Math.cos(Math.atan2(b.goal.x - b.from.x, b.goal.z - b.from.z) - b.yaw)) * Math.min(1, dt * 5);
        b.p.x = b.from.x + (b.goal.x - b.from.x) * e; b.p.z = b.from.z + (b.goal.z - b.from.z) * e; b.p.y = y0 + 4 * s * (1 - s) * high; b.pace = 1; if (s >= 1) { this.settle(b); b.span = this.R(20, 50); b.pace = 0; }
      } else if (b.mood === 'fall') {
        const g = this.floor(b, ground); b.roll = Math.min(1, b.roll + dt * (b.kind === 'caiman' ? 0.9 : 2.6)); b.p.x += b.v.x * dt; b.p.z += b.v.z * dt; b.v.y -= 9.81 * dt; b.p.y = Math.max(g, b.p.y + b.v.y * dt);
        if (b.roll >= 1 && b.p.y <= g) { b.mood = 'dead'; b.t = 0; this.onSound(b.kind === 'caiman' || g <= 0 ? 'splash' : 'land', b); }
      }
    }
  }
  private settle(b: Beast) { b.mood = 'rest'; b.t = 0; b.span = this.R(4, 13); }
  /** A caiman floats at the water line, everyone else stands on the ground. */
  private floor(b: Beast, ground: Level) { return b.kind === 'caiman' ? 0 : ground(b.p.x, b.p.z); }
}
