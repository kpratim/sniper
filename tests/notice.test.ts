import { describe, expect, it } from 'vitest';
import { NOISE, NOTICE, Notice, noiseAt, sees, swell, type Eyes } from '../src/game/notice.ts';
import { ship } from '../src/maps/ship.ts';
import { Site } from '../src/maps/site.ts';
import { warehouse } from '../src/maps/warehouse.ts';

const open = () => true, wall = () => false, CYCLE = NOISE.loud + NOISE.quiet;
const man = (id: number, x: number, z: number, yaw = 0): Eyes => ({ id, x, y: 1.6, z, yaw }), at = (x: number, z: number, y = 1.2) => ({ x, y, z });
const loudNotice = () => { const n = new Notice(); n.time = NOISE.first + 1; return n; };
const pass = (n: Notice, s: number, bodies = [] as any[], eyes = [] as Eyes[], clear = open) => { const out: number[] = []; for (let i = 0; i < Math.round(s * 20); i++) out.push(...n.update(0.05, () => bodies, () => eyes, clear)); return out; };

describe('noise', () => {
  it('starts quiet, then comes round again and again', () => { expect(noiseAt(0).loud).toBe(false); for (let k = 0; k < 5; k++) { const t = NOISE.first + k * CYCLE; expect([noiseAt(t + 0.01).loud, noiseAt(t + NOISE.loud - 0.01).loud, noiseAt(t + NOISE.loud + 0.01).loud, noiseAt(t + CYCLE - 0.01).loud]).toEqual([true, true, false, false]); } });
  it('counts down while it is loud and up while it is quiet', () => { const t = NOISE.first; expect(noiseAt(t + 1).share).toBeGreaterThan(noiseAt(t + 5).share); expect(noiseAt(t + 15).share).toBeLessThan(noiseAt(t + 30).share); });
  it('is at full strength for as long as it covers a shot, and silent in between', () => { for (let t = 0; t < 200; t += 0.05) if (noiseAt(t).loud) expect(swell(t)).toBe(1); expect(swell(0)).toBe(0); expect(swell(NOISE.first + NOISE.loud + 12)).toBe(0); });
  it('has no jumps', () => { for (let t = 0; t < 120; t += 0.01) expect(Math.abs(swell(t + 0.01) - swell(t))).toBeLessThan(0.02); });
});

describe('a shot', () => {
  it('raises the alarm in the quiet', () => { const n = new Notice(); n.shot(); expect(n.alarm).toBe('shot'); });
  it('goes unheard under the noise', () => { const n = loudNotice(); n.shot(); expect(n.alarm).toBeNull(); });
  it('that lands beside a man upsets him, one far off does not', () => { const n = loudNotice(); expect(n.missed(at(0, 0), [man(1, 2, 0), man(2, 9, 0)])).toEqual([1]); });
});

describe('sight', () => {
  it('needs him to face that way', () => { expect(sees(man(0, 0, 0, 0), at(0, 10), 20, open)).toBe(true); expect(sees(man(0, 0, 0, Math.PI), at(0, 10), 20, open)).toBe(false); });
  it('ends at its reach, and at anything solid', () => { expect(sees(man(0, 0, 0), at(0, 21), 20, open)).toBe(false); expect(sees(man(0, 0, 0), at(0, 10), 20, wall)).toBe(false); });
  it('works across the back, where angles wrap round', () => expect(sees(man(0, 0, 0, 3.1), at(-0.5, -10), 20, open)).toBe(true));
});

describe('a witness', () => {
  it('raises the alarm once he has had time to shout', () => { const n = loudNotice(); expect(n.fell(0, at(0, 5), [man(1, 0, 0)], open)).toEqual([1]); pass(n, NOTICE.shout - 0.2); expect(n.alarm).toBeNull(); pass(n, 0.4); expect(n.alarm).toBe('seen'); });
  it('says nothing if he falls first', () => { const n = loudNotice(); n.fell(0, at(0, 5), [man(1, 0, 0)], open); pass(n, 1); n.fell(1, at(0, 0), [], open); pass(n, 20); expect(n.alarm).toBeNull(); });
  it('who sees a second man fall gets no more time for it', () => { const n = loudNotice(), e = [man(1, 0, 0)]; n.fell(0, at(0, 5), e, open); pass(n, 2); expect(n.fell(2, at(0, 6), e, open)).toEqual([]); pass(n, 1.2); expect(n.alarm).toBe('seen'); });
  it('is anyone who is hit and lives', () => { const n = loudNotice(); n.hurt(4, at(0, 0)); pass(n, NOTICE.shout + 0.1); expect(n.alarm).toBe('seen'); });
  it('leaves enough time to answer after the bullet has flown', () => expect(NOTICE.shout - 0.85).toBeGreaterThan(1.8));
});

describe('a body', () => {
  it('is found by a man who comes close and faces it', () => { const n = loudNotice(); expect(pass(n, 1, [at(0, 6, 0.3)], [man(3, 0, 0)])).toEqual([3]); });
  it('is not found from afar, from behind or through a wall', () => { for (const [m, c] of [[man(3, 0, -6), open], [man(3, 0, 0, Math.PI), open], [man(3, 0, 0), wall]] as const) { const n = loudNotice(); expect(pass(n, 2, [at(0, 6, 0.3)], [m], c)).toEqual([]); expect(n.alarm).toBeNull(); } });
});

describe.each([['warehouse', warehouse], ['ship', ship]] as const)('%s', (_n, map) => {
  const s = new Site(map), eyes = map.terrorists.map((t, i) => ({ id: i, x: t.x, y: s.height(t.x, t.z) + 1.6, z: t.z, yaw: t.yaw ?? 0 }));
  it('has men who can fall unseen at the start, and men who cannot', () => {
    const watched = eyes.map((e) => eyes.some((o) => o !== e && sees(o, { x: e.x, y: e.y - 0.4, z: e.z }, NOTICE.fall, (a, b) => s.clear(a, b)))), free = watched.filter((w) => !w).length;
    expect(free).toBeGreaterThanOrEqual(2); expect(free).toBeLessThanOrEqual(10);
  });
});
