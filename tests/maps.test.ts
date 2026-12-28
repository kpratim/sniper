import { describe, expect, it } from 'vitest';
import { SHIELD } from '../src/game/hostile.ts';
import { HOSTAGES, TERRORISTS } from '../src/game/mission.ts';
import { PERCH, inside } from '../src/maps/layout.ts';
import { jungle } from '../src/maps/jungle.ts';
import { ship } from '../src/maps/ship.ts';
import { Site } from '../src/maps/site.ts';
import { warehouse } from '../src/maps/warehouse.ts';

const maps = [new Site(warehouse), new Site(ship), new Site(jungle)].map((s) => [s.map.id, s] as const);
const EYE = { x: 0, y: PERCH + 0.42, z: -6 };
/** Which of these heights over the ground Wren can hit at a place. */
const seen = (s: Site, x: number, z: number, heights: number[]) => { const h = s.height(x, z); return heights.filter((y) => s.clear(EYE, { x, y: h + y, z })); };
const behind = (s: Site, i: number) => { const h = s.map.hostages[i], y = Math.atan2(EYE.x - h.x, EYE.z - h.z), n = Math.sin(y), c = Math.cos(y); return { x: h.x - n * SHIELD.back - c * SHIELD.side, z: h.z - c * SHIELD.back + n * SHIELD.side }; };

describe.each(maps)('%s', (_id, s) => {
  const { map, nav } = s;
  it('has the same people as the desert, and no vehicles', () => { expect([map.terrorists.length, map.hostages.length]).toEqual([TERRORISTS, HOSTAGES]); expect(map.blocks.filter((b) => /truck|\bcar\b|van|forklift|boat/.test(b.look))).toEqual([]); });
  it('has three men who use a hostage as a shield', () => expect(new Set(map.terrorists.map((t) => t.shield).filter((v) => v !== undefined)).size).toBe(3));
  it('stands nobody inside a solid thing or off the edge', () => {
    for (const p of [...map.terrorists, ...map.hostages, ...map.slots]) { const h = s.height(p.x, p.z); expect(map.ground(p.x, p.z), JSON.stringify(p)).not.toBe('water'); expect(map.blocks.filter((b) => b.y < h + 1.7 && b.y + b.h > h + 0.05 && inside(b, p.x, p.z, 0.12)).map((b) => b.look), JSON.stringify(p)).toEqual([]); }
  });
  it.each(map.slots.map((v, i) => [i, v] as const))('hiding place %i hides a crouching man and shows a standing one', (_i, v) => {
    expect(seen(s, v.x, v.z, [0.2, 0.5, 0.8]), 'crouching').toEqual([]);
    const [a, b] = v.out ?? [0, 0]; expect(seen(s, v.x + a, v.z + b, [1.3, 1.45, 1.68]), 'standing').toHaveLength(3);
  });
  it('shows Wren every hostage, and every man behind one', () => { map.hostages.forEach((h, i) => { expect(seen(s, h.x, h.z, [0.9, 1.1]), `hostage ${i}`).toHaveLength(2); const b = behind(s, i); expect(seen(s, b.x, b.z, [1.3, 1.65]), `behind ${i}`).toHaveLength(2); }); });
  it('shows Wren somebody to shoot before the alarm', () => expect(map.terrorists.filter((t) => seen(s, t.x, t.z, [1.3, 1.65]).length === 2).length).toBeGreaterThanOrEqual(10));
  it('keeps the four hostages far enough apart to shoot between', () => { for (let i = 0; i < 3; i++) expect(Math.abs(map.hostages[i].x - map.hostages[i + 1].x)).toBeGreaterThan(1.3); });
  it('leaves every man a way to several hiding places, or to his hostage', () => {
    map.terrorists.forEach((t, i) => {
      const h = s.height(t.x, t.z);
      if (t.shield !== undefined) { const b = behind(s, t.shield); expect(nav.path(t, b, h, s.height(b.x, b.z)), `man ${i}`).not.toBeNull(); }
      const ways = map.slots.filter((v) => nav.joined(t, v, h, s.height(v.x, v.z))).length; expect(ways, `man ${i}`).toBeGreaterThanOrEqual(1);
      if (t.to) expect(nav.path(t, { x: t.to[0], z: t.to[1] }, h, s.height(...t.to)), `walk of man ${i}`).not.toBeNull();
    });
  });
  it('has a hiding place for everyone on each level at the same time', () => {
    const left = new Set(map.slots.map((_, i) => i));
    map.terrorists.filter((t) => t.shield === undefined).forEach((t, k) => { const h = s.height(t.x, t.z), i = [...left].find((j) => nav.joined(t, map.slots[j], h, s.height(map.slots[j].x, map.slots[j].z))); expect(i, `man ${k}`).toBeDefined(); left.delete(i!); });
  });
  it('finds paths that go through nothing solid', () => {
    const a = map.terrorists.filter((t) => t.shield === undefined);
    for (const t of a) for (const v of map.slots) { const h = s.height(t.x, t.z), way = nav.path(t, v, h, s.height(v.x, v.z)); if (!way) continue; let p = { x: t.x, z: t.z }; for (const q of way) { expect(s.clear({ x: p.x, y: h + 0.9, z: p.z }, { x: q.x, y: h + 0.9, z: q.z }), JSON.stringify([t, v, p, q])).toBe(true); p = q; } }
  });
  it('gives Wren a level perch with room to run', () => { for (const [x, z] of [[0, -6], map.start, [map.limits[0], map.limits[2]], [map.limits[1], map.limits[3]]] as [number, number][]) expect(s.height(x, z)).toBe(PERCH); });
});

describe('solid things', () => {
  const s = maps[0][1], b = warehouse.blocks[0];
  it('stop a bullet at their near face', () => { const hit = s.strike({ x: b.x, y: 0.6, z: b.z + 3 }, { x: b.x, y: 0.6, z: b.z - 3 })!; expect(hit.block).toBe(b); expect(hit.n.z).toBeCloseTo(1); expect(3 - 6 * hit.t).toBeCloseTo(b.d / 2); });
  it('let one pass over them', () => expect(s.clear({ x: b.x, y: 1.4, z: b.z + 1 }, { x: b.x, y: 1.4, z: b.z - 1 })).toBe(true));
  it('hold up what falls beside them at the right level', () => { const c = warehouse.blocks.find((k) => k.top && k.look === 'container')!; expect(s.height(c.x, c.z)).toBeCloseTo(2.59); expect(s.height(c.x, c.z, 1)).toBe(0); });
  it('let a body that goes over the side sink', () => { const w = maps[1][1]; expect(w.bed(0, -600)).toBeLessThan(-2); expect(w.height(0, -600)).toBe(0); });
});
