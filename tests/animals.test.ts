import { describe, expect, it } from 'vitest';
import { KINDS, Wild, type Beast, type Species } from '../src/game/animals.ts';
import { HOMES, WADES, bank, jungle } from '../src/maps/jungle.ts';
import { inside } from '../src/maps/layout.ts';
import { Site } from '../src/maps/site.ts';

const site = new Site(jungle), ground = (x: number, z: number) => site.height(x, z), EYE = { x: 0, y: 40.42, z: -6 };
const make = (seed?: number) => new Wild(HOMES, WADES, bank, seed), run = (w: Wild, s: number, each?: () => void) => { for (let i = 0; i < s * 30; i++) { w.update(1 / 30, ground); each?.(); } };
const at = (b: Beast) => { const s = Wild.shape(b); return { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2, z: (s.a.z + s.b.z) / 2 }; };
const past = (p: { x: number; y: number; z: number }) => ({ x: p.x * 1.01, y: EYE.y + (p.y - EYE.y) * 1.01, z: EYE.z + (p.z - EYE.z) * 1.01 });

describe('the animals by the river', () => {
  it('are of five kinds', () => expect(new Set(make().all.map((b) => b.kind)).size).toBe(Object.keys(KINDS).length));
  it('can each be hit from the ledge, over minutes of moving about', () => {
    const w = make(); for (let i = 0; i < 40; i++) { run(w, 4); for (const b of w.all) { if (b.p.y < -0.3) continue; const p = at(b), hit = w.test(EYE, past(p)); expect(hit, `${b.kind} ${JSON.stringify(b.p)}`).not.toBeNull(); expect(site.clear(EYE, { ...p, y: p.y + 0.1 }), b.kind).toBe(true); } }
  });
  it('stay where they belong, frightened or not', () => {
    const w = make(5); let n = 0; run(w, 240, () => { if (++n % 400 === 0) w.scare({ x: (n * 7) % 80 - 40, z: -582 }, 30); for (const b of w.all) {
      if (b.kind === 'caiman') expect(site.hard(b.p.x, b.p.z)).toBe('water'); else if (b.kind !== 'heron') { expect(site.hard(b.p.x, b.p.z), b.kind).not.toBe('water'); expect(jungle.blocks.some((q) => inside(q, b.p.x, b.p.z, 0.3)), `${b.kind} ${b.p.x} ${b.p.z}`).toBe(false); }
      expect(Number.isFinite(b.p.x + b.p.y + b.p.z + b.yaw)).toBe(true); } });
  });
  it.each(['capybara', 'tapir', 'jaguar', 'caiman', 'heron'] as Species[])('%s flees from a shot nearby and calms down again', (kind) => {
    const w = make(), b = w.all.find((o) => o.kind === kind)!, was = { ...b.p }; w.scare(b.p); expect(['flee', 'under', 'fly']).toContain(b.mood); run(w, 3); expect(Math.hypot(b.p.x - was.x, b.p.y - was.y, b.p.z - was.z)).toBeGreaterThan(1); let calm = false; run(w, 30, () => { calm ||= b.mood === 'rest'; }); expect(calm).toBe(true);
  });
  it.each(['capybara', 'tapir', 'jaguar', 'caiman', 'heron'] as Species[])('%s falls when hit, and stays down', (kind) => {
    const w = make(), b = w.all.find((o) => o.kind === kind)!; w.shot(b, { x: 0, y: 0, z: -1 }); run(w, 4); expect(b.mood).toBe('dead'); expect(b.roll).toBe(1); const p = { ...b.p }; w.scare(b.p); run(w, 5); expect(b.p).toEqual(p); expect(w.test(EYE, past(at(b)))?.b).not.toBe(b);
  });
  it('comes down when shot in the air', () => { const w = make(), b = w.all.find((o) => o.kind === 'heron')!; w.scare(b.p); run(w, 2); expect(b.p.y).toBeGreaterThan(2); w.shot(b, { x: 0, y: 0, z: -1 }); run(w, 6); expect(b.mood).toBe('dead'); expect(b.p.y).toBeLessThan(1.5); });
  it('caimans cannot be hit under water', () => { const w = make(), b = w.all.find((o) => o.kind === 'caiman')!; w.scare(b.p); run(w, 2); expect(b.p.y).toBeLessThan(-1); expect(w.test(EYE, past(at(b)))?.b).not.toBe(b); });
  it('leaves those far away alone', () => { const w = make(); w.scare({ x: 300, z: -580 }); expect(w.all.every((b) => b.mood === 'rest')).toBe(true); });
  it('no two herons share a place', () => { const w = make(9); run(w, 300, () => { const s = w.all.filter((b) => b.spot >= 0).map((b) => b.spot); expect(new Set(s).size).toBe(s.length); }); });
  it('are all back after a new start', () => { const w = make(); w.all.forEach((b) => w.shot(b, { x: 0, y: 0, z: -1 })); run(w, 4); w.reset(); expect(w.all).toHaveLength(HOMES.length); expect(w.all.every((b) => b.mood === 'rest' && !b.roll)).toBe(true); });
});

describe('room for each body', () => {
  it('never lets two animals on land or in the water start, or stop, inside each other', () => {
    for (let seed = 1; seed < 60; seed++) {
      const w = new Wild(HOMES, WADES, bank, seed), calm = () => w.all.filter((b) => b.kind !== 'heron' && b.mood === 'rest');
      for (let i = 0; i < 1200; i++) { if (i % 60 === 0) for (const a of calm()) for (const b of calm()) if (a.id < b.id) expect(Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z), `seed ${seed}: ${a.kind} ${a.id} and ${b.kind} ${b.id}`).toBeGreaterThan(1.4); w.update(0.1, () => 0); }
    }
  });
});
