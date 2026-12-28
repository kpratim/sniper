import { describe, expect, it } from 'vitest';
import { LAMP, Lamps } from '../src/game/lamps.ts';
import { NOTICE, Notice, type Eyes } from '../src/game/notice.ts';
import { CAMP, FIRE, LAMPS, jungle } from '../src/maps/jungle.ts';
import { Site } from '../src/maps/site.ts';

const site = new Site(jungle), EYE = { x: 0, y: 40.42, z: -6 }, all = () => new Lamps(LAMPS, FIRE);
/** A point beyond the lamp on the line from Wren through it. */
const past = (l: { x: number; y: number; z: number }) => ({ x: l.x * 1.02, y: EYE.y + (l.y - EYE.y) * 1.02, z: EYE.z + (l.z - EYE.z) * 1.02 });

describe('the lights of the camp', () => {
  it.each(LAMPS.map((l, i) => [i, l] as const))('light %i can be hit from the ledge', (i, l) => {
    expect(all().test(EYE, past(l))?.i).toBe(i); const wall = site.strike(EYE, past(l)); if (wall) expect(all().test(EYE, past(l))!.t).toBeLessThan(wall.t);
  });
  it('are out for good once hit, until a new start', () => { const s = all(); s.break(2); expect(s.test(EYE, past(LAMPS[2]))?.i).not.toBe(2); expect(s.lit).toBe(LAMPS.length - 1); s.reset(); expect(s.lit).toBe(LAMPS.length); });
  it('leave it dark only where no other light reaches', () => {
    const s = all(), lone = LAMPS[0]; expect(s.dark(lone)).toBe(false); s.break(0); expect(s.dark(lone)).toBe(true); expect(s.dark(LAMPS[2])).toBe(false);
    LAMPS.forEach((_, i) => s.break(i)); expect(s.dark(FIRE)).toBe(false); expect(s.dark({ x: 200, z: -600 })).toBe(false);
  });
  it('have each at least one man near them', () => { for (const l of LAMPS) expect(jungle.terrorists.some((t) => Math.hypot(t.x - l.x, t.z - l.z) < LAMP.reach + 4)).toBe(true); });
  it('hide a falling man from anyone who is not close', () => {
    const eye = (id: number, d: number): Eyes => ({ id, x: 0, y: CAMP + 1.6, z: d, yaw: Math.PI }), p = { x: 0, y: CAMP + 1, z: 0 }, men = [eye(1, 5), eye(2, 15)];
    expect(new Notice().fell(0, p, men, () => true)).toEqual([1, 2]); expect(new Notice().fell(0, p, men, () => true, LAMP.dim)).toEqual([1]); expect(LAMP.dim).toBeLessThan(NOTICE.fall);
  });
});
