// A map at work: its ground, solid things, hiding places and paths. Pure.
import type { P3 } from '../game/ballistics.ts';
import { segBox } from '../game/hits.ts';
import type { Solid } from '../game/ragdoll.ts';
import { inside, type Block, type Hard, type Layout } from './layout.ts';
import { Nav } from './nav.ts';

const local = (s: Solid, p: P3): P3 => { const dx = p.x - s.x, dz = p.z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return { x: dx * c - dz * n, y: p.y - s.y, z: dx * n + dz * c }; };
export interface Strike { t: number; block: Block; /** Way out of the face that was hit, in world space. */ n: P3 }

export class Site {
  readonly solids: Solid[]; readonly nav: Nav;
  private tops: Block[]; private reach: number[];

  constructor(readonly map: Layout) {
    this.tops = map.blocks.filter((b) => b.top);
    this.solids = map.blocks.map((b) => ({ x: b.x, y: b.y, z: b.z, yaw: b.yaw ?? 0, lo: [-b.w / 2, 0, -b.d / 2], hi: [b.w / 2, b.h, b.d / 2] }));
    this.reach = map.blocks.map((b) => Math.hypot(b.w, b.d) / 2);
    const room = (x: number, z: number, h: number) => map.ground(x, z) !== 'water' && !map.blocks.some((b) => b.y < h + 1.7 && b.y + b.h > h + 0.3 && inside(b, x, z, 0.29));
    this.nav = new Nav(...map.area, (x, z) => this.height(x, z), room);
  }

  /** Hiding places that have lost their cover. */ readonly bare = new Set<number>();
  /** Something low is all that is left of a block. */
  flatten(b: Block, h: number) { this.solids[this.map.blocks.indexOf(b)].hi[1] = h; this.map.slots.forEach((v, i) => { if (!v.out && v.z < b.z && inside(b, v.x, v.z, 0.5)) this.bare.add(i); }); }
  /** Puts every block back. */
  mend() { this.bare.clear(); this.map.blocks.forEach((b, i) => (this.solids[i].hi[1] = b.h)); }

  /** Highest thing to stand on at a place, or the highest one not above `y`. */
  height(x: number, z: number, y = Infinity): number {
    let h = this.map.floor(x, z); if (h > y + 0.3) h = this.map.bed?.(x, z) ?? h;
    for (const b of this.tops) { const t = b.y + b.h; if (t > h && t <= y + 0.3 && inside(b, x, z)) h = t; }
    return h;
  }
  /** Bare ground under a falling body. Everything standing on it is in `near`. */
  bed(x: number, z: number) { return (this.map.bed ?? this.map.floor)(x, z); }
  /** Solid boxes within reach of a falling body. */
  near(x: number, z: number, r = 5): Solid[] { return this.solids.filter((s, i) => Math.hypot(s.x - x, s.z - z) < this.reach[i] + r); }

  /** First solid thing on the way from `p` to `q`. */
  strike(p: P3, q: P3): Strike | null {
    let best: Strike | null = null; const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, half = Math.hypot(q.x - p.x, q.z - p.z) / 2;
    this.solids.forEach((s, i) => {
      if (Math.hypot(s.x - mx, s.z - mz) > this.reach[i] + half) return;
      const a = local(s, p), b = local(s, q), t = segBox(a, b, s.lo, s.hi); if (t < 0 || (best && t >= best.t)) return;
      const at = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t], gap = [0, 1, 2].flatMap((k) => [Math.abs(at[k] - s.lo[k]), Math.abs(at[k] - s.hi[k])]), f = gap.indexOf(Math.min(...gap)), n = [0, 0, 0]; n[f >> 1] = f & 1 ? 1 : -1;
      const c = Math.cos(s.yaw), v = Math.sin(s.yaw); best = { t, block: this.map.blocks[i], n: { x: n[0] * c + n[2] * v, y: n[1], z: -n[0] * v + n[2] * c } };
    });
    return best;
  }
  /** Nothing solid between two points. */
  clear(p: P3, q: P3) { return !this.strike(p, q); }
  hard(x: number, z: number): Hard { return this.map.ground(x, z); }
}
