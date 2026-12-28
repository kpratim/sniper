// Who notices what before the alarm, on the maps where Wren can kill quietly. Pure.
import type { P3 } from './ballistics.ts';

/** Seconds of noise that covers a shot, and of quiet between. `first`: quiet before the first noise. */
export const NOISE = { first: 9, loud: 12, quiet: 25 };
/** What a calm man notices: `fall` metres to a man who drops, `body` metres to one on the ground, `half` of the angle he sees, in radians. `miss`: a bullet landing this close upsets him. `shout`: seconds until he has raised the alarm. */
export const NOTICE = { fall: 22, body: 8, half: 1.05, miss: 5, shout: 3 };

/** Where the noise is in its cycle. `share` runs from 1 to 0 while it is loud, and from 0 to 1 while it is quiet. */
export function noiseAt(t: number): { loud: boolean; share: number } {
  if (t < NOISE.first) return { loud: false, share: Math.max(0, t / NOISE.first) };
  const k = (t - NOISE.first) % (NOISE.loud + NOISE.quiet);
  return k < NOISE.loud ? { loud: true, share: 1 - k / NOISE.loud } : { loud: false, share: (k - NOISE.loud) / NOISE.quiet };
}
/** Seconds until the next noise starts, 0 while there is one. */
export function untilLoud(t: number): number { const n = noiseAt(t); return n.loud ? 0 : t < NOISE.first ? NOISE.first - t : NOISE.quiet * (1 - n.share); }
/** How loud it sounds, 0 to 1. Swells up before the shots are covered and dies away after, so what is covered always sounds loud. */
export function swell(t: number): number {
  const cycle = NOISE.loud + NOISE.quiet, k = t - NOISE.first, m = k < -2.5 ? -9 : ((k + 2.5) % cycle) - 2.5;
  return m < 0 ? Math.max(0, 1 + m / 2.5) ** 2 : m < NOISE.loud ? 1 : Math.max(0, 1 - (m - NOISE.loud) / 3.5) ** 2;
}

/** A calm man: his eyes, and the way he faces (0 is toward Wren). */
export interface Eyes extends P3 { id: number; yaw: number }
type Clear = (a: P3, b: P3) => boolean;
/** Whether he sees something at `p`, no more than `reach` metres away. */
export function sees(e: Eyes, p: P3, reach: number, clear: Clear): boolean {
  const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
  if (d > reach) return false;
  const off = Math.atan2(dx, dz) - e.yaw;
  // Right beside him he notices it whichever way he looks.
  return (d < 1.5 || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < NOTICE.half) && clear(e, p);
}

export type Cause = 'shot' | 'seen';
export class Notice {
  time = 0;
  /** What gave Wren away, once something has. */ alarm: Cause | null = null;
  /** Men who have seen something and are about to shout: what they saw, and the seconds left to stop them. */
  readonly witnesses = new Map<number, { at: P3; left: number }>();
  private look = 0;
  get covered() { return noiseAt(this.time).loud; }

  /** `bodies` are the dead, `eyes` the men who suspect nothing yet. Returns those who have just seen something. */
  update(dt: number, bodies: () => P3[], eyes: () => Eyes[], clear: Clear): number[] {
    this.time += dt; if (this.alarm) return [];
    for (const w of this.witnesses.values()) if ((w.left -= dt) <= 0) { this.alarm = 'seen'; return []; }
    if ((this.look -= dt) > 0) return [];
    this.look = 0.25; const dead = bodies(); if (!dead.length) return [];
    return this.each(eyes(), (e) => dead.find((b) => sees(e, b, NOTICE.body, clear)));
  }
  /** Wren fired. Without noise to cover it, everyone hears. */
  shot() { if (!this.covered) this.alarm ??= 'shot'; }
  /** The noise that is on goes on for `s` more seconds, up to one full round. */
  longer(s: number) { if (!this.covered) return; const n = Math.floor((this.time - NOISE.first) / (NOISE.loud + NOISE.quiet)); this.time = Math.max(NOISE.first + n * (NOISE.loud + NOISE.quiet), this.time - s); }
  /** Something blew up. No noise covers that. */
  blast() { this.alarm ??= 'shot'; }
  /** A man was hit at `p` and dropped. Returns those who saw, from no more than `reach` metres. */
  fell(id: number, p: P3, eyes: Eyes[], clear: Clear, reach = NOTICE.fall) { this.witnesses.delete(id); return this.each(eyes.filter((e) => e.id !== id), (e) => (sees(e, p, reach, clear) ? p : undefined)); }
  /** A bullet landed at `p`. Returns those it was too close to. */
  missed(p: P3, eyes: Eyes[]) { return this.each(eyes, (e) => (Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) < NOTICE.miss ? p : undefined)); }
  /** A man was hit and lives. */
  hurt(id: number, p: P3) { if (!this.alarm && !this.witnesses.has(id)) this.witnesses.set(id, { at: p, left: NOTICE.shout }); }

  private each(eyes: Eyes[], what: (e: Eyes) => P3 | undefined) {
    if (this.alarm) return [];
    return eyes.filter((e) => { const at = this.witnesses.has(e.id) ? undefined : what(e); if (at) this.witnesses.set(e.id, { at, left: NOTICE.shout }); return !!at; }).map((e) => e.id);
  }
}
