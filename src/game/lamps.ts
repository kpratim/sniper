// Lights of the camp that a bullet puts out, and how dark it is without them. Pure.
import type { P3 } from './ballistics.ts';
import { segBox, segCapsule } from './hits.ts';

/** `hit`: radius of a lantern for a bullet. `reach`: metres a light carries. `fire`: metres the camp fire does. `dim`: how far away a falling man is noticed in the dark, against `NOTICE.fall` in the light. */
export const LAMP = { hit: 0.2, reach: 10, fire: 13, dim: 8 };
/** `foot`: where its pole stands. A window has a width and a height instead, and shows the lamp behind it. */
export interface Lamp extends P3 { foot?: P3; w?: number; h?: number }

export class Lamps {
  readonly out: boolean[];
  constructor(readonly all: Lamp[], private fire: { x: number; z: number }) { this.out = all.map(() => false); }
  reset() { this.out.fill(false); }
  break(i: number) { this.out[i] = true; }
  get lit() { return this.out.filter((o) => !o).length; }
  /** First burning light on the way from `p` to `q`. */
  test(p: P3, q: P3): { t: number; i: number } | null {
    let best: { t: number; i: number } | null = null;
    this.all.forEach((l, i) => {
      if (this.out[i]) return; const w = (l.w ?? 0) / 2, h = (l.h ?? 0) / 2, t = w ? segBox(p, q, [l.x - w, l.y - h, l.z - 0.2], [l.x + w, l.y + h, l.z + 0.2]) : segCapsule(p, q, l, l, LAMP.hit);
      if (t >= 0 && (!best || t < best.t)) best = { t, i };
    });
    return best;
  }
  /** Whether a light that has been shot out left this place dark. Places that never had one count as they always did. */
  dark(p: { x: number; z: number }): boolean {
    const near = (l: { x: number; z: number }, r: number) => Math.hypot(l.x - p.x, l.z - p.z) < r;
    return !near(this.fire, LAMP.fire) && this.all.some((l, i) => this.out[i] && near(l, LAMP.reach)) && !this.all.some((l, i) => !this.out[i] && near(l, LAMP.reach));
  }
}
