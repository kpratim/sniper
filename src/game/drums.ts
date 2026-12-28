// Fuel drums: how hard they burst, whom that reaches, and how the torn drums fly. Pure.
import type { P3 } from './ballistics.ts';

/** `pallet`, `rack`: power of a full pallet, and of two drums on a shelf. One on a truck has 1.25. `chain`: metres to the next drums that it sets off. `clear`: no hostage stands closer than this when a mission starts. */
export const BURST = { pallet: 0.5, rack: 0.25, chain: 3.2, clear: 5.2 };
/** Height of the wooden pallet, which is all that stays standing. */
export const PALLET = 0.14;
/** Metres a blast of this power reaches. */
export const reach = (power: number) => 6.5 * Math.cbrt(power);

/** A torn drum in the air or on the ground. `up` is the way its axis points. `h` is its height; its radius is `ROUND` times that. */
export interface Torn { p: P3; v: P3; up: P3; spin: P3; h: number; rest: boolean }
export const ROUND = 0.325;
/** How far its middle is above the ground it touches. */
export const lift = (t: Torn) => { const y = Math.min(1, Math.abs(t.up.y)); return (y * t.h) / 2 + Math.sqrt(1 - y * y) * t.h * ROUND; };

/** One step of its flight. `ground` is the height under it. */
export function fly(t: Torn, dt: number, ground: (x: number, z: number, y: number) => number) {
  if (t.rest) return;
  t.v.y -= 9.81 * dt; t.p.x += t.v.x * dt; t.p.y += t.v.y * dt; t.p.z += t.v.z * dt;
  const { up, spin: w } = t, turn = { x: w.y * up.z - w.z * up.y, y: w.z * up.x - w.x * up.z, z: w.x * up.y - w.y * up.x };
  up.x += turn.x * dt; up.y += turn.y * dt; up.z += turn.z * dt; tidy(up);
  const g = ground(t.p.x, t.p.z, t.p.y); if (t.p.y > g + lift(t)) return;
  if (t.v.y < -1.6) { t.v.y *= -0.3; for (const k of ['x', 'y', 'z'] as const) w[k] *= 0.55; } else t.v.y = 0;
  const drag = Math.exp(-6 * dt); t.v.x *= drag; t.v.z *= drag; for (const k of ['x', 'y', 'z'] as const) w[k] *= drag;
  // It tips over and comes to rest on its side.
  up.y *= Math.exp(-5 * dt); if (Math.hypot(up.x, up.z) < 0.05) up.x += 0.1; tidy(up); t.p.y = g + lift(t);
  if (Math.abs(up.y) < 0.03 && Math.hypot(t.v.x, t.v.y, t.v.z) < 0.15) t.rest = true;
}
const tidy = (v: P3) => { const l = Math.hypot(v.x, v.y, v.z) || 1; v.x /= l; v.y /= l; v.z /= l; };
