// Swept-segment tests for bullets. Pure geometry.
import type { P3 } from './ballistics.ts';

export type BodyZone = 'head' | 'torso' | 'limb';
export type TruckZone = 'engine' | 'tyre' | 'glass' | 'drum' | 'tank' | 'cargo' | 'body';
export interface Capsule { a: P3; b: P3; r: number; zone: BodyZone }

/** Smallest fraction t in [0,1] along p->q where the segment enters the capsule, or -1. */
export function segCapsule(p: P3, q: P3, a: P3, b: P3, r: number): number {
  const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z;
  const L = Math.hypot(dx, dy, dz) || 1e-9;
  // Closest approach between two segments, then step back to the surface.
  const wx = p.x - a.x, wy = p.y - a.y, wz = p.z - a.z;
  const A = dx * dx + dy * dy + dz * dz, B = dx * ex + dy * ey + dz * ez, C = ex * ex + ey * ey + ez * ez, D = dx * wx + dy * wy + dz * wz, E = ex * wx + ey * wy + ez * wz, den = A * C - B * B;
  let s = den > 1e-9 ? (B * E - C * D) / den : 0; s = Math.min(1, Math.max(0, s));
  let u = C > 1e-9 ? (B * s + E) / C : -1; // a capsule of no length is a ball
  if (u < 0 || u > 1) { u = Math.min(1, Math.max(0, u)); s = Math.min(1, Math.max(0, (B * u - D) / (A || 1e-9))); }
  const d = Math.hypot(wx + dx * s - ex * u, wy + dy * s - ey * u, wz + dz * s - ez * u);
  if (d > r) return -1;
  return Math.max(0, s - Math.sqrt(r * r - d * d) / L);
}

/** Entry fraction into an axis-aligned box, or -1. */
export function segBox(p: P3, q: P3, lo: [number, number, number], hi: [number, number, number]): number {
  let t0 = 0, t1 = 1;
  const o = [p.x, p.y, p.z], d = [q.x - p.x, q.y - p.y, q.z - p.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return -1; continue; }
    const a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    if (t0 > t1) return -1;
  }
  return t0;
}

export interface TruckShape { drum?: [number, number, number]; cargo: [number, number, number]; cabRear: number }
export interface TruckHit { t: number; zone: TruckZone; wheel?: number }
const WHEELS: [number, number][] = [[1.45, 0.72], [1.45, -0.72], [-1.5, 0.72], [-1.5, -0.72]];

/** Every zone a segment in the truck's own frame (+X forward) passes through, nearest first. */
export function truckHits(p: P3, q: P3, s: TruckShape): TruckHit[] {
  const out: TruckHit[] = [];
  const add = (t: number, zone: TruckZone, wheel?: number) => { if (t >= 0) out.push({ t, zone, wheel }); };
  WHEELS.forEach(([x, z], i) => { const c = Math.sign(z); add(segCapsule(p, q, { x, y: 0.375, z: z - c * 0.05 }, { x, y: 0.375, z: z + c * 0.05 }, 0.37), 'tyre', i); });
  add(segBox(p, q, [0.95, 0.5, -0.62], [2.2, 1.08, 0.62]), 'engine');
  add(segBox(p, q, [-1.25, 0.34, 0.25], [-0.45, 0.56, 0.66]), 'tank');
  if (s.drum) { const [x, y, z] = s.drum; add(segBox(p, q, [x - 0.3, y - 0.42, z - 0.66], [x + 0.3, y + 0.46, z + 0.66]), 'drum'); }
  { const [x, y, z] = s.cargo; add(segCapsule(p, q, { x: x - 0.9, y, z }, { x: x + 0.9, y, z }, 0.17), 'cargo'); }
  add(segBox(p, q, [s.cabRear, 1.1, -0.72], [0.62, 1.66, 0.72]), 'glass');
  add(segBox(p, q, [-2.7, 0.45, -0.85], [2.35, 1.08, 0.85]), 'body');
  return out.sort((a, b) => a.t - b.t);
}
