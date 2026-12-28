import { describe, expect, it } from 'vitest';
import { afterMission, readClues } from '../src/game/clues.ts';
import { NOISE, noiseAt, untilLoud } from '../src/game/notice.ts';
import { Evidence, MARKSMAN, OFFICER, SEARCH, WORK, searchTime, snipeChance } from '../src/game/roles.ts';
import { ship } from '../src/maps/ship.ts';
import { Site } from '../src/maps/site.ts';
import { warehouse } from '../src/maps/warehouse.ts';

describe('the spotter', () => {
  it('finds Wren as fast as they always did', () => expect(searchTime(true)).toBe(9));
  it('costs them a long time when he is gone', () => { expect(searchTime(false)).toBe(SEARCH.alone); expect(SEARCH.alone).toBeGreaterThan(SEARCH.helped * 2.5); });
});

describe('the marksman', () => {
  it('usually hits someone who stays put, and rarely someone who has moved two metres', () => { expect(snipeChance(0)).toBe(MARKSMAN.stay); expect(snipeChance(2)).toBeCloseTo(MARKSMAN.gone); expect(snipeChance(50)).toBeCloseTo(MARKSMAN.gone); });
  it('gets worse with every step', () => { for (let d = 0; d < 3; d += 0.1) expect(snipeChance(d + 0.1)).toBeLessThanOrEqual(snipeChance(d)); });
  it('leaves time to crawl clear after a moment to react', () => expect((MARKSMAN.glint - 0.8) * 0.95).toBeGreaterThan(MARKSMAN.far));
  it('cannot kill with one shot, nor with two in a row', () => expect(MARKSMAN.damage * 2).toBeLessThan(100));
});

describe('the officer', () => {
  it('gives an order less often than it takes to carry one out', () => expect(OFFICER.gap).toBeGreaterThan(OFFICER.wave * 4));
  it('leaves them helpless for a few seconds only', () => { expect(OFFICER.freeze).toBeGreaterThanOrEqual(3); expect(OFFICER.freeze).toBeLessThanOrEqual(8); });
});

describe('the evidence', () => {
  it('is gone once the clerk has had his time, and says so once', () => { const e = new Evidence(); let n = 0; for (let i = 0; i < (WORK + 5) * 10; i++) n += +e.work(0.1); expect([n, e.fate]).toEqual([1, 'lost']); });
  it('is saved if he falls first, even before he starts', () => { for (const s of [0, WORK - 1]) { const e = new Evidence(); if (s) e.work(s); expect(e.clerkFell()).toBe(true); expect(e.fate).toBe('saved'); expect(e.work(99)).toBe(false); expect(e.fate).toBe('saved'); } });
  it('is not brought back by killing him afterwards', () => { const e = new Evidence(); e.work(WORK); expect(e.clerkFell()).toBe(false); expect(e.fate).toBe('lost'); });
});

describe('clues', () => {
  const none = { ledger: false, radio: false };
  it('survive being stored', () => expect(readClues(JSON.stringify({ ledger: true, radio: false }))).toEqual({ ledger: true, radio: false }));
  it('are empty when nothing sensible is stored', () => { for (const s of [null, '', 'x', '7', 'null', '{"ledger":"yes"}']) expect(readClues(s)).toEqual(none); });
  it('come home only from a mission that was won', () => { expect(afterMission(none, 'desert', false, 'saved')).toEqual(none); expect(afterMission(none, 'desert', true, 'saved')).toEqual({ ledger: true, radio: false }); });
  it('are lost again if they burn next time', () => expect(afterMission({ ledger: true, radio: true }, 'desert', true, 'lost')).toEqual({ ledger: false, radio: true }));
  it('do not come from the Ship', () => expect(afterMission(none, 'ship', true, 'saved')).toEqual(none));
});

describe('the time until the noise', () => {
  it('runs out exactly when it gets loud', () => { for (let t = 0; t < 150; t += 0.37) { const s = untilLoud(t); if (noiseAt(t).loud) expect(s).toBe(0); else { expect(noiseAt(t + s + 0.01).loud).toBe(true); expect(s).toBeLessThanOrEqual(NOISE.quiet); expect(noiseAt(t + s - 0.02).loud).toBe(false); } } });
});

describe.each([new Site(warehouse), new Site(ship)].map((s) => [s.map.id, s] as const))('roles on the %s', (id, s) => {
  const { map } = s, roles = map.terrorists.map((t) => t.role).filter(Boolean).sort(), EYE = { x: 0, y: 40.42, z: -6 };
  it('are each held by one man, and by nobody behind a hostage', () => { expect(roles).toEqual(id === 'ship' ? ['broker', 'marksman', 'officer', 'spotter'] : ['clerk', 'marksman', 'officer', 'spotter']); for (const t of map.terrorists) if (t.role) expect(t.shield).toBeUndefined(); });
  it('can be seen by Wren before the alarm', () => { for (const t of map.terrorists) if (t.role) { const h = s.height(t.x, t.z); for (const y of [1.3, 1.65]) expect(s.clear(EYE, { x: t.x, y: h + y, z: t.z }), t.role).toBe(true); } });
  it('give the clerk something to destroy, and only him', () => expect(!!map.clue).toBe(roles.includes('clerk')));
  if (map.clue) it('let the clerk reach the evidence and leave him in view there', () => {
    const c = map.slots[map.clue!.slot], t = map.terrorists.find((m) => m.role === 'clerk')!, h = s.height(c.x, c.z); expect(s.nav.path(t, c, s.height(t.x, t.z), h)).not.toBeNull();
    for (const y of [1.3, 1.65]) expect(s.clear(EYE, { x: c.x, y: h + y, z: c.z })).toBe(true); expect(Math.hypot(map.clue!.x - c.x, map.clue!.z - c.z)).toBeLessThan(1.1);
  });
});
