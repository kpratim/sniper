import { Texture, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BURST, PALLET, ROUND, fly, lift, reach, type Torn } from '../src/game/drums.ts';
import { blastDamage } from '../src/game/harm.ts';
import { Notice, NOISE } from '../src/game/notice.ts';
import { ship } from '../src/maps/ship.ts';
import { Site } from '../src/maps/site.ts';
import { warehouse } from '../src/maps/warehouse.ts';
import { Drums } from '../src/world/drums.ts';
import { Kit } from '../src/world/kit.ts';
import { dress, type Barrel } from '../src/world/looks.ts';

const build = (map: typeof ship) => { const site = new Site(map), k = new Kit(), barrels: Barrel[] = []; map.blocks.forEach((b, i) => dress(k, b, i, barrels)); return { site, barrels, drums: new Drums(barrels, {} as any, new Texture(), site) }; };
const EYE = new Vector3(0, 40.4, -6);

describe.each([['warehouse', warehouse, 3], ['ship', ship, 2]] as const)('fuel drums: %s', (_id, map, pallets) => {
  const { site, barrels, drums } = build(map), full = drums.stacks.filter((s) => s.block.look === 'drums');
  it('puts every drum in exactly one group that bursts together', () => { expect(drums.stacks.flatMap((s) => s.barrels)).toHaveLength(barrels.length); expect(full).toHaveLength(pallets); });
  it('keeps every drum inside the block that stops bullets', () => { for (const s of drums.stacks) for (const b of s.barrels) { expect(Math.abs(b.at.x - s.block.x)).toBeLessThan(s.block.w / 2); expect(b.at.y + b.h / 2).toBeLessThanOrEqual(s.block.y + s.block.h + 0.02); } });
  it('bursts when a bullet from Wren hits any drum on a pallet', () => {
    for (const s of full) for (const b of s.barrels) { const to = b.at.clone().add(b.at.clone().sub(EYE).normalize()), hit = site.strike(EYE, to)!, w = EYE.clone().lerp(to, hit.t); expect(hit.block).toBe(s.block); expect(drums.struck(hit.block, w, to.sub(EYE).normalize())).toBe(s); }
  });
  it('keeps hostages out of reach of every burst while they stay where they are', () => {
    for (const s of drums.stacks) for (const h of map.hostages) { const d = Math.hypot(h.x - s.x, h.z - s.z); expect(d).toBeGreaterThan(BURST.clear); expect(blastDamage(d, reach(s.power), true)).toBe(0); }
  });
  it('kills the man hiding behind a pallet, and only hurts one five steps away', () => { expect(blastDamage(1.2, reach(BURST.pallet), false)).toBeGreaterThan(100); expect(blastDamage(3.6, reach(BURST.pallet), false)).toBeLessThan(100); expect(blastDamage(3.6, reach(BURST.pallet), false)).toBeGreaterThan(0); });
  it('takes the cover away, and gives it back for the next try', () => {
    const s = full[0], x = s.block.x, z = s.block.z, y = s.block.y + 0.6, a = { x, y, z: z + 1 }, b = { x, y, z: z - 1 };
    expect(site.clear(a, b)).toBe(false); drums.burst(s);
    expect(site.clear(a, b)).toBe(true); expect(site.clear({ ...a, y: s.block.y + PALLET / 2 }, { ...b, y: s.block.y + PALLET / 2 })).toBe(false); expect(site.bare.size).toBeLessThanOrEqual(1); expect(drums.struck(s.block, new Vector3(x, y, z), new Vector3(0, 0, -1))).toBeNull();
    for (const i of site.bare) expect(Math.hypot(map.slots[i].x - x, map.slots[i].z - z)).toBeLessThan(1.5);
    drums.reset(); expect(site.clear(a, b)).toBe(false); expect(site.bare.size).toBe(0); expect(s.gone).toBe(false);
  });
  it('leaves everyone else a hiding place when all the cover drums are gone', () => { full.forEach((s) => drums.burst(s)); expect(map.slots.length - site.bare.size).toBeGreaterThanOrEqual(map.terrorists.filter((t) => t.shield === undefined && t.role !== 'broker').length); drums.reset(); });
});

describe('drums on the shelves of the warehouse', () => {
  const { site, drums } = build(warehouse), pairs = drums.stacks.filter((s) => s.block.look === 'rack');
  it('burst in pairs, only when the bullet meets them', () => {
    expect(pairs.length).toBeGreaterThan(0); for (const s of pairs) { expect(s.barrels).toHaveLength(2); const b = s.barrels[0].at, dir = b.clone().sub(EYE).normalize(), w = b.clone().addScaledVector(dir, -1); expect(drums.struck(s.block, w, dir)).toBe(s); expect(drums.struck(s.block, w.clone().setX(s.x + 40), dir)).toBeNull(); }
    drums.burst(pairs[0]); expect(site.bare.size).toBe(0); drums.reset();
  });
});

describe('a torn drum', () => {
  const make = (): Torn => ({ p: { x: 0, y: 1, z: 0 }, v: { x: 2, y: 8, z: 1 }, up: { x: 0, y: 1, z: 0 }, spin: { x: 5, y: 0, z: -4 }, h: 1, rest: false });
  it('goes up, comes down and rests on its side on the ground', () => {
    const t = make(); let top = 0, time = 0; while (!t.rest && time < 12) { fly(t, 1 / 120, () => 0); time += 1 / 120; top = Math.max(top, t.p.y); expect(t.p.y).toBeGreaterThanOrEqual(lift(t) - 1e-6); }
    expect(top).toBeGreaterThan(3); expect(t.rest).toBe(true); expect(time).toBeLessThan(8); expect(Math.abs(t.up.y)).toBeLessThan(0.05); expect(t.p.y).toBeCloseTo(ROUND, 1); expect(Math.hypot(t.p.x, t.p.z)).toBeLessThan(6);
  });
});

it('no noise covers a burst', () => { const n = new Notice(); n.time = NOISE.first + 1; n.shot(); expect(n.alarm).toBeNull(); n.blast(); expect(n.alarm).toBe('shot'); });
