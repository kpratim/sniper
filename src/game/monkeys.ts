// The howler monkeys of the jungle: where each one is, what frightens it, and how it falls. Pure.
import { rng } from '../core/math.ts';
import type { P3 } from './ballistics.ts';
import { segCapsule } from './hits.ts';

export const MONKEYS = 8;
/** `near`: a bullet landing this close, or another monkey shot this close, sends it off. `more`: seconds the howling goes on for when one is shot. `r`: radius of body and head for a bullet. */
export const FRIGHT = { near: 9, more: 6, r: { body: 0.24, head: 0.17 } } as const;

/** A place on a limb. `hang`: under it, by one arm. */
export interface Roost extends P3 { tree: number; hang: boolean }
export type Mood = 'rest' | 'leap' | 'fall' | 'dead';
export interface Monkey { id: number; mood: Mood; roost: number; /** Middle of the hips. */ p: P3; v: P3; /** Direction it faces, 0 toward Wren. */ yaw: number; /** Lean forward while falling, in radians. */ turn: number; spin: number; /** Seconds in this mood, and how long it lasts. */ t: number; span: number; from: P3; /** 0 sitting, 1 hanging. */ hang: number; size: number; /** Middle of the head as it is drawn. */ face?: P3 }

/** Where the hips are at a roost. */
export const seat = (r: Roost): P3 => ({ x: r.x, y: r.y + (r.hang ? -1.02 : 0.24), z: r.z });
/** Middle of the chest and of the head. */
export function shape(m: Monkey): { body: P3; head: P3 } {
  const c = Math.cos(m.turn), s = Math.sin(m.turn), n = Math.sin(m.yaw), k = Math.cos(m.yaw), at = (y: number, z: number): P3 => { const f = (y * s + z * c) * m.size; return { x: m.p.x + f * n, y: m.p.y + (y * c - z * s) * m.size, z: m.p.z + f * k }; };
  return { body: at(0.2, 0.04), head: m.face ?? at(0.54, 0.13) };
}

export class Troop {
  readonly all: Monkey[] = [];
  private random: () => number;
  /** Something for the ear: a scream, or a body landing. */ onSound: (kind: 'scream' | 'land', p: P3) => void = () => {};

  constructor(readonly roosts: Roost[], seed = 77) { this.random = rng(seed); this.reset(); }

  /** Two in each tree, one place left free. */
  reset() {
    this.all.length = 0; const trees = [...new Set(this.roosts.map((r) => r.tree))];
    trees.forEach((t) => this.roosts.map((r, i) => ({ r, i })).filter((o) => o.r.tree === t).slice(0, 2).forEach(({ r, i }) => {
      const p = seat(r); this.all.push({ id: this.all.length, mood: 'rest', roost: i, p, v: { x: 0, y: 0, z: 0 }, yaw: this.R(-0.7, 0.7), turn: 0, spin: 0, t: this.R(0, 6), span: this.R(9, 26), from: { ...p }, hang: +r.hang, size: this.R(0.95, 1.12) });
    }));
  }
  private R(a: number, b: number) { return a + this.random() * (b - a); }
  get alive() { return this.all.filter((m) => m.mood === 'rest' || m.mood === 'leap').length; }

  /** First monkey on the way from `p` to `q`. */
  test(p: P3, q: P3): { t: number; m: Monkey; head: boolean } | null {
    let best: { t: number; m: Monkey; head: boolean } | null = null;
    for (const m of this.all) {
      if (m.mood === 'fall' || m.mood === 'dead') continue; const s = shape(m);
      for (const [at, r, head] of [[s.body, FRIGHT.r.body, false], [s.head, FRIGHT.r.head, true]] as const) { const t = segCapsule(p, q, at, at, r * m.size); if (t >= 0 && (!best || t < best.t)) best = { t, m, head }; }
    }
    return best;
  }

  /** It lets go and falls, pushed a little along `dir`. */
  shot(m: Monkey, dir: P3) {
    if (m.mood === 'fall' || m.mood === 'dead') return; m.mood = 'fall'; m.t = 0; m.v = { x: dir.x * 1.6 + this.R(-0.3, 0.3), y: 0.6, z: dir.z * 1.6 }; m.spin = this.R(1.6, 3.4) * (this.random() < 0.5 ? -1 : 1);
    this.onSound('scream', m.p); this.scare(m.p);
  }
  /** Everyone near `p` leaps away. */
  scare(p: P3, near = FRIGHT.near) { for (const m of this.all) if (m.mood === 'rest' && Math.hypot(m.p.x - p.x, m.p.y - p.y, m.p.z - p.z) < near) m.span = Math.min(m.span, m.t + this.R(0.15, 0.9)); }

  /** To a free place in the same tree. */
  private leave(m: Monkey) {
    const home = this.roosts[m.roost].tree, free = this.roosts.map((_, i) => i).filter((i) => this.roosts[i].tree === home && !this.all.some((o) => o.roost === i && o.mood !== 'fall' && o.mood !== 'dead'));
    m.t = 0; if (!free.length) { m.span = this.R(4, 9); return; }
    const to = free[Math.floor(this.random() * free.length)], e = seat(this.roosts[to]), d = Math.hypot(e.x - m.p.x, e.y - m.p.y, e.z - m.p.z);
    m.mood = 'leap'; m.roost = to; m.from = { ...m.p }; m.span = 0.45 + d * 0.075; m.yaw = Math.atan2(e.x - m.p.x, e.z - m.p.z);
  }

  update(dt: number, ground: (x: number, z: number) => number) {
    for (const m of this.all) {
      m.t += dt; const r = this.roosts[m.roost];
      if (m.mood === 'rest') { m.hang += (+r.hang - m.hang) * Math.min(1, dt * 7); if (m.t > m.span) this.leave(m); }
      else if (m.mood === 'leap') {
        const k = Math.min(1, m.t / m.span), e = seat(r), up = 4 * k * (1 - k) * (0.5 + Math.hypot(e.x - m.from.x, e.z - m.from.z) * 0.13);
        m.p = { x: m.from.x + (e.x - m.from.x) * k, y: m.from.y + (e.y - m.from.y) * k + up, z: m.from.z + (e.z - m.from.z) * k };
        if (k >= 1) { m.mood = 'rest'; m.t = 0; m.span = this.R(7, 24); m.yaw = this.R(-0.8, 0.8); }
      } else if (m.mood === 'fall') {
        m.v.y -= 9.81 * dt; m.p.x += m.v.x * dt; m.p.y += m.v.y * dt; m.p.z += m.v.z * dt; m.turn += m.spin * dt; const g = ground(m.p.x, m.p.z) + 0.16;
        if (m.p.y < g) {
          m.p.y = g; if (m.v.y < -2.5) this.onSound('land', m.p);
          if (m.v.y < -5) { m.v.y *= -0.16; m.v.x *= 0.4; m.v.z *= 0.4; m.spin *= 0.4; } else { m.mood = 'dead'; m.t = 0; m.from.x = m.turn; m.span = Math.round((m.turn - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2; }
        }
      } else if (m.t < 1) m.turn = m.from.x + (m.span - m.from.x) * Math.min(1, m.t / 0.3); // rolls flat on its back or front
    }
  }
}
