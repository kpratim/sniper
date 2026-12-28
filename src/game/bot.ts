// Development only: plays the mission through the same player controls, for automated checks.
import { Vector3 } from 'three/webgpu';
import { DRAG, trajectory, zeroAngle } from './ballistics.ts';
import type { Game } from './game.ts';
import type { Hostile } from './hostile.ts';
import { noiseAt } from './notice.ts';

const Z = zeroAngle(), _e = new Vector3(), _t = new Vector3(), _h = new Vector3();
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
/** How a test player shoots. `error`: spread in radians. `pause`: seconds to line up each shot. `margin`: metres kept clear of hostages. `drop`: allows for distance. */
export interface Skill { error: number; pause: [number, number]; margin: number; drop: boolean; /** Waits for noise and for men nobody is watching. */ quiet?: boolean; /** Knows which men matter most. */ wise?: boolean; /** Chance of noticing a glint and crawling away from it. */ dodge?: number; /** Seconds until this player sees which of the crew has no green line. */ seek: number }
export const SKILLS: Record<'steady' | 'novice' | 'quiet', Skill> = {
  steady: { error: 0.00012, pause: [0.7, 1.5], margin: 0.36, drop: true, wise: true, seek: 5 },
  quiet: { error: 0.00016, pause: [0.8, 1.6], margin: 0.36, drop: true, quiet: true, wise: true, seek: 7 },
  novice: { error: 0.0003, pause: [1.6, 3.6], margin: 0.42, drop: false, dodge: 0.7, seek: 22 },
};
export class Bot {
  /** `idle`: which act to stand still in, or 'all', to check losing. */
  constructor(private g: Game, public idle: string | null = null, private skill: Skill = SKILLS.steady) {}
  private wait = 0; private target: Hostile | null = null; private last = new Vector3(); private v = new Vector3(); private miss = [0, 0];
  private glintT = 0; private heeds = false; private way = 1;
  pending = false; private bored = 0; private kills = 0;

  update(dt: number) {
    const g = this.g, p = g.player, act = g.mission.act, none = new Set<string>(), site = g.site;
    this.wait -= dt;
    if (g.mission.over || p.dead || this.idle === act || this.idle === 'all') return none;
    if (act === 'ridge' && Math.hypot(p.pos.x, p.pos.z + 6) > 1.5 && p.pos.z > -5) { p.yaw = Math.atan2(p.pos.x, p.pos.z + 6); return new Set(['KeyW', 'ShiftLeft']); }
    // Moves out of a marksman's sight, about a second after the glint begins.
    if (this.skill.dodge && g.hostiles.some((h) => h.glinting > 0)) {
      if (!this.glintT) { this.heeds = Math.random() < this.skill.dodge; this.way = p.pos.x > 3 ? -1 : p.pos.x < -3 ? 1 : Math.random() < 0.5 ? -1 : 1; }
      if ((this.glintT += dt) > 0.9 && this.heeds) { p.wantScope = false; p.yaw = 0; return new Set([this.way > 0 ? 'KeyD' : 'KeyA']); }
    } else this.glintT = 0;
    if (p.speed > 0.4) return none;
    if (g.brief.night) g.goggles = true; p.prone = true; p.wantScope = true; p.zoom = 14; if (p.mag <= 0) p.reload();
    const keys = new Set<string>(); p.eye(_e);
    if (act === 'ridge') return keys;
    if (act === 'convoy' && !site) { // one shot into the sand ahead of the lead truck
      const c = g.fleet.cars[0]; if (g.stats.shots || c.x > 150) return keys;
      g.fleet.beside(0, -7, 3, _t); this.point(_t); if (p.canFire) this.pending = true; return keys;
    }
    const clear = (at: Vector3) => Math.min(9, ...g.hostages.filter((h) => h.alive).flatMap((h) => { const far = h.state === 'run' || h.state === 'bail' ? 1 : 0; return [h.chest(new Vector3()), h.head(new Vector3())].map((c) => [c, far] as const); }).map(([c, far]) => { const k = (c.z - _e.z) / (at.z - _e.z); return k > 1.004 ? 9 : Math.hypot(_e.x + (at.x - _e.x) * k - c.x, (_e.y + (at.y - _e.y) * k - c.y) * 0.6) - far; }));
    /** Best place to aim on this man: chest, head, or the side away from a hostage. */
    const aim = (h: Hostile, out: Vector3) => { h.chest(out); const best = out.clone(); let top = -1; for (const [dx, y] of [[0, 0], [-0.1, 0], [0.1, 0], [0, 0.36], [-0.05, 0.36], [0.05, 0.36]]) { _h.set(out.x + dx, out.y + y, out.z); const s = site && !site.clear(_e, _h) ? -1 : clear(_h) - Math.abs(dx) * 0.5 - y * 0.2; if (s > top) { top = s; best.copy(_h); } } out.copy(best); return top; };
    const score = (h: Hostile) => ({ aim: 6, open: 6, shield: 5, ride: 1, gun: 5, run: 1.5, guard: 4, patrol: 2, witness: 7, work: 5, kneel: g.hunt > this.skill.seek ? 5 : 0 } as Record<string, number>)[h.state] ?? 0;
    /** On top of that, for someone who knows: a glinting scope first, then the spotter while he still searches, the clerk at work, the officer. */
    const worth = (h: Hostile) => score(h) + (!this.skill.wise ? 0 : h.glinting > 0 ? 6 : h.role === 'spotter' && !g.located ? 4 : h.state === 'work' ? 2 : h.role === 'officer' ? 1 : 0);
    const ok = (h: Hostile) => h.alive && !h.grabbing && score(h) > 0 && aim(h, _t) > this.skill.margin;
    if (this.skill.quiet && site && g.quiet && g.hunt < 0 && this.bored < 80) {
      this.bored = g.stats.quiet === this.kills ? this.bored + dt : 0; this.kills = g.stats.quiet;
      const w = [...g.notice.witnesses].sort((a, b) => a[1].left - b[1].left).map(([i]) => g.hostiles[i]).find(ok);
      if (w && this.target !== w) { this.target = w; w.chest(this.last); this.v.set(0, 0, 0); this.settle(); this.wait = 0.45 + Math.random() * 0.4; }
      else if (!w) {
        const n = noiseAt(g.notice.time); if (!n.loud || n.share < 0.05) { this.target = null; return keys; }
        if (!this.target || !ok(this.target) || g.watchers(this.target).length) { this.target = g.hostiles.filter((h) => h.calm && ok(h) && !g.watchers(h).length)[0] ?? null; this.v.set(0, 0, 0); if (this.target) { this.target.chest(this.last); this.settle(); } }
      }
    } else if (!this.target || !ok(this.target) || (this.skill.wise && !this.target.glinting && g.hostiles.some((h) => h.glinting > 0 && ok(h)))) {
      this.target = g.hostiles.filter(ok).sort((a, b) => worth(b) - worth(a) || a.index - b.index)[0] ?? null; this.v.set(0, 0, 0);
      if (this.target) { this.target.chest(this.last); this.settle(); }
    }
    if (!this.target) return keys;
    this.target.chest(_t); if (dt > 0) this.v.lerp(_h.copy(_t).sub(this.last).divideScalar(dt).clampLength(0, 6), 0.1); this.last.copy(_t);
    aim(this.target, _t); this.point(_t, this.v);
    // Holds breath for the last moment only: running out of air makes the aim worse.
    if (this.wait < 0.7 && p.bolt < 0.5) keys.add('Space');
    if (this.wait <= 0 && p.canFire && p.holding) { this.pending = true; this.settle(); }
    return keys;
  }
  private settle() { const [a, b] = this.skill.pause; this.wait = a + Math.random() * (b - a); this.miss = [gauss() * this.skill.error, gauss() * this.skill.error]; }
  private point(t: Vector3, v?: Vector3) {
    const p = this.g.player, d = Math.hypot(t.x - _e.x, t.z - _e.z), tr = trajectory(d, Z, DRAG, undefined, 1 / 240), tx = t.x + (v?.x ?? 0) * tr.t, tz = t.z + (v?.z ?? 0) * tr.t;
    const yaw = Math.atan2(-(tx - _e.x), -(tz - _e.z)), pitch = Math.atan2(t.y - _e.y, Math.hypot(tx - _e.x, tz - _e.z)) - (this.skill.drop && !this.g.brief.night ? (tr.y - 0.08) / d : 0);
    p.yaw = yaw - (p.aim.yaw - p.yaw) + this.miss[0]; p.pitch = pitch - (p.aim.pitch - p.pitch) + this.miss[1];
  }
  /** Fires after the player update, so the shot uses this frame's aim. */
  after() { if (this.pending) { this.pending = false; this.g.fire(); } }
}
