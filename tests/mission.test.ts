import { describe, expect, it } from 'vitest';
import { STOP_LINE_X } from '../src/world/line.ts';
import { CRUISE, SIGHT_X, START_X, allStopped, disabled, escaped, newConvoy, stepConvoy } from '../src/game/convoyModel.ts';
import { HOSTAGES, Halt, Mission, REACTION, TERRORISTS, crewOf, type Facts } from '../src/game/mission.ts';

const base: Facts = { alive: TERRORISTS, convoyInSight: false, stopped: false, truckEscaped: false, playerDead: false, hostageLost: null };
const run = (m: Mission, seconds: number, f: Partial<Facts>, dt = 0.05) => { const ev = []; for (let i = 0; i < Math.round(seconds / dt); i++) ev.push(...m.update(dt, { ...base, ...f })); return ev; };

describe('mission flow', () => {
  it('has fourteen terrorists and six hostages, and twenty terrorists in the Jungle', () => { expect([TERRORISTS, HOSTAGES]).toEqual([14, 6]); expect((['desert', 'warehouse', 'ship', 'jungle'] as const).map(crewOf)).toEqual([14, 14, 14, 20]); });
  it('stays on the ridge until the convoy shows', () => { const m = new Mission(); run(m, 20, {}); expect(m.act).toBe('ridge'); run(m, 0.1, { convoyInSight: true }); expect(m.act).toBe('convoy'); });
  it('starts the rescue only when every truck has stopped', () => { const m = new Mission(); run(m, 60, { convoyInSight: true }); expect(m.act).toBe('convoy'); run(m, 0.1, { convoyInSight: true, stopped: true }); expect(m.act).toBe('rescue'); });
  it('has no time limit in the rescue', () => { const m = new Mission(); run(m, 1200, { convoyInSight: true, stopped: true, alive: 1 }, 1); expect(m.act).toBe('rescue'); });
});

describe('endings', () => {
  it.each([1, 7, 13])('does not end with %s terrorists left', (alive) => { const m = new Mission(); run(m, 1, { convoyInSight: true, stopped: true, alive }); expect(m.over).toBe(false); });
  it('wins when all fourteen are dead', () => { const m = new Mission(); run(m, 1, { convoyInSight: true, stopped: true }); expect(run(m, 0.05, { alive: 0 })).toContainEqual({ type: 'won' }); });
  it.each(['hostage', 'blast'] as const)('loses at once when a hostage is lost: %s', (hostageLost) => { const m = new Mission(); run(m, 0.05, { hostageLost }); expect([m.act, m.reason]).toEqual(['lost', hostageLost]); });
  it('a hostage lost with the last terrorist is still a loss', () => { const m = new Mission(); run(m, 0.05, { alive: 0, hostageLost: 'blast' }); expect(m.act).toBe('lost'); });
  it('loses when a truck passes the ruin', () => { const m = new Mission(); run(m, 1, { truckEscaped: true }); expect([m.act, m.reason]).toEqual(['lost', 'escaped']); });
  it('loses when Wren dies', () => { const m = new Mission(); run(m, 0.1, { playerDead: true }); expect([m.act, m.reason]).toEqual(['lost', 'killed']); });
  it('reports the end only once', () => { const m = new Mission(); expect(run(m, 5, { playerDead: true }).filter((e) => e.type === 'lost')).toHaveLength(1); });
});

/** Convoy and stop order together, as the game runs them. Fires `shots` at time `at`. */
function road(at: number, seconds: number, prepare: (c: ReturnType<typeof newConvoy>) => void = () => {}) {
  const cars = newConvoy(), halt = new Halt(); let t = 0, ordered = -1, lost = false; prepare(cars);
  for (; t < seconds; t += 1 / 60) { if (halt.update(1 / 60, t >= at ? 1 : 0, cars[0].x < SIGHT_X)) ordered = t; stepConvoy(cars, 1 / 60, halt.ordered); lost ||= escaped(cars, STOP_LINE_X); }
  return { cars, ordered, lost };
}
describe('one shot stops the convoy', () => {
  it.each([13, 25, 40, 60])('all five trucks stand still two seconds after a shot at %s s', (at) => { const r = road(at, at + REACTION + 1.1); expect(allStopped(r.cars)).toBe(true); expect(r.lost).toBe(false); });
  it('keeps the gaps open for people to get out', () => { const { cars } = road(20, 30); for (let i = 1; i < 5; i++) expect(cars[i].x - cars[i - 1].x).toBeGreaterThan(13); });
  it('a shot before the convoy is in view stops it once it is', () => { const { cars, ordered } = road(1, 40); expect(ordered).toBeGreaterThan((START_X - SIGHT_X) / CRUISE - 0.1); expect(allStopped(cars)).toBe(true); expect(cars[0].x).toBeGreaterThan(SIGHT_X - 10); });
  it('leaves about a minute to fire that shot', () => { expect(road(999, 65).lost).toBe(false); expect(road(999, 85).lost).toBe(true); });
  it('stops them all when the first bullet kills a driver, too', () => expect(allStopped(road(20, 30, (c) => { c[2].driverDead = true; }).cars)).toBe(true));
  it('never speeds up', () => { const c = newConvoy(); for (let i = 0; i < 3000; i++) { stepConvoy(c, 1 / 60, false); for (const k of c) expect(k.speed).toBeLessThanOrEqual(CRUISE + 1e-9); } });
});
describe('damage to moving trucks', () => {
  it.each([['driver', { driverDead: true }], ['engine', { engine: 1 }], ['two tyres', { flats: 2 }], ['wreck', { wrecked: true }]])('a lead truck lost to %s holds up the rest without a crash', (_n, hit) => { const c = newConvoy(); Object.assign(c[0], hit); for (let i = 0; i < 2400; i++) stepConvoy(c, 1 / 60, false); for (let i = 1; i < 5; i++) { expect(c[i].speed).toBeLessThan(0.3); expect(c[i].x - c[i - 1].x).toBeGreaterThan(6.9); } });
  it('one flat tyre slows a truck but does not stop it', () => { const c = newConvoy(1); c[0].flats = 1; for (let i = 0; i < 600; i++) stepConvoy(c, 1 / 60, false); expect(disabled(c[0])).toBe(false); expect(c[0].speed).toBeCloseTo(2.7, 1); });
});
