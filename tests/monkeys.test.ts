import { describe, expect, it } from 'vitest';
import { FRIGHT, MONKEYS, Troop, seat, shape, type Roost } from '../src/game/monkeys.ts';
import { NOISE, Notice, noiseAt } from '../src/game/notice.ts';
import { CAMP, TREES, jungle } from '../src/maps/jungle.ts';
import { Site } from '../src/maps/site.ts';

const roosts: Roost[] = TREES.flatMap((t, tree) => t.limbs.map((l) => ({ x: t.x + l.x, y: CAMP + l.y, z: t.z + l.z, tree, hang: !!l.hang })));
const site = new Site(jungle), ground = (x: number, z: number) => site.height(x, z), EYE = { x: 0, y: 40.42, z: -6 };
const run = (t: Troop, s: number) => { for (let i = 0; i < s * 30; i++) t.update(1 / 30, ground); };

describe('the monkeys', () => {
  it('are eight, each in a place of its own', () => { const t = new Troop(roosts); expect(t.all).toHaveLength(MONKEYS); expect(new Set(t.all.map((m) => m.roost)).size).toBe(MONKEYS); });
  it('can all be seen by Wren, wherever they sit or hang', () => { for (const r of roosts) { const p = seat(r); for (const y of [0.2, 0.55]) expect(site.clear(EYE, { x: p.x, y: p.y + y, z: p.z }), JSON.stringify(r)).toBe(true); } });
  it('hang or sit well above the men', () => { for (const r of roosts) expect(seat(r).y - CAMP).toBeGreaterThan(5); });
  it('can be hit in the body and the head', () => { const t = new Troop(roosts); for (const m of t.all) { const s = shape(m); expect(t.test(EYE, { x: s.body.x * 1.1, y: 40.42 + (s.body.y - 40.42) * 1.1, z: -6 + (s.body.z + 6) * 1.1 })?.m).toBe(m); expect(t.test({ ...s.head, z: s.head.z + 3 }, { ...s.head, z: s.head.z - 3 })?.head).toBe(true); } });
  it('fall to the ground when shot, and stay there', () => { const t = new Troop(roosts), m = t.all[0], sounds: string[] = []; t.onSound = (k) => sounds.push(k); t.shot(m, { x: 0, y: 0, z: -1 }); expect(t.alive).toBe(MONKEYS - 1); run(t, 5); expect(m.mood).toBe('dead'); expect(m.p.y - ground(m.p.x, m.p.z)).toBeCloseTo(0.16); expect(sounds[0]).toBe('scream'); expect(sounds).toContain('land'); expect(t.test({ ...m.p, z: m.p.z + 3 }, { ...m.p, z: m.p.z - 3 })).toBeNull(); });
  it('leap away when a shot lands near, and those far off stay', () => { const t = new Troop(roosts), m = t.all[0], was = t.all.map((o) => o.roost); t.all.forEach((o) => { o.t = 0; o.span = 99; }); t.scare(m.p); run(t, 1.2); expect(m.roost).not.toBe(was[0]); t.all.forEach((o, i) => { if (Math.hypot(o.p.x - m.p.x, o.p.z - m.p.z) > FRIGHT.near * 3) expect(o.roost).toBe(was[i]); }); });
  it('never share a place, however long they move about', () => { const t = new Troop(roosts, 3); for (let i = 0; i < 60; i++) { run(t, 3); t.scare(t.all[i % 8].p); const r = t.all.filter((m) => m.mood !== 'dead').map((m) => m.roost); expect(new Set(r).size).toBe(r.length); for (const m of t.all) expect(Object.values(m.p).every(Number.isFinite)).toBe(true); } });
  it('are back in place after a new start', () => { const t = new Troop(roosts); t.shot(t.all[2], { x: 0, y: 0, z: -1 }); run(t, 4); t.reset(); expect(t.alive).toBe(MONKEYS); });
});

describe('a frightened troop', () => {
  it('howls for longer, but never for more than one full round', () => { const n = new Notice(); n.time = NOISE.first + 10; expect(noiseAt(n.time + 4).loud).toBe(false); n.longer(FRIGHT.more); expect(noiseAt(n.time + 4).loud).toBe(true); n.longer(60); expect(n.time).toBeCloseTo(NOISE.first); });
  it('does not start howling in the quiet', () => { const n = new Notice(); for (const t of [3, NOISE.first + NOISE.loud + 5]) { n.time = t; n.longer(FRIGHT.more); expect(n.time).toBe(t); } });
});
