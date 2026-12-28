import { describe, expect, it } from 'vitest';
import type { Stats } from '../src/game/game.ts';
import { GOALS, LEVELS, accuracy, award, clock, isLevel, noBests, readBests, type Level } from '../src/game/goals.ts';
import { RESCUE, Threat } from '../src/game/threat.ts';

const stats = (s: Partial<Stats> = {}): Stats => ({ time: 200, shots: 20, hits: 14, heads: 0, longest: 600, saved: 6, quiet: 0, clue: null, search: null, wounds: 2, stopped: 0, sniped: 1, monkeys: 0, animals: 0, lamps: 0, ...s });
const met = (map: keyof typeof GOALS, s: Partial<Stats>) => GOALS[map].filter((g) => g.met(stats(s))).map((g) => g.id);

describe('levels', () => {
  it('keep the numbers of Normal as they were', () => expect(LEVELS.normal).toMatchObject({ aim: 1, harm: 1, eye: true, through: true }));
  it('make Easy softer without hiding anything', () => { expect(LEVELS.easy.aim).toBeLessThan(1); expect(LEVELS.easy.harm).toBeLessThan(1); expect(LEVELS.easy.eye && LEVELS.easy.through).toBe(true); });
  it('take away two aids on Hard and leave enemy fire alone', () => expect(LEVELS.hard).toMatchObject({ aim: 1, harm: 1, eye: false, through: false }));
  it('scale the chance to be hit', () => { const t = new Threat(); t.focus = RESCUE.cap; const full = t.hitChance(false, 0); t.aim = LEVELS.easy.aim; expect(t.hitChance(false, 0)).toBeCloseTo(full * LEVELS.easy.aim); });
  it('are recognised by name only', () => expect(['easy', 'hard', 'Hard', '', null, 'toString', 1].map(isLevel)).toEqual([true, true, false, false, false, false, false]));
});

describe('goals', () => {
  it('are four different ones on each map', () => { for (const g of Object.values(GOALS)) { expect(g.length).toBe(4); expect(new Set(g.map((x) => x.id)).size).toBe(4); } });
  it('are not met by an ordinary win', () => { for (const m of ['desert', 'warehouse', 'ship', 'jungle'] as const) expect(met(m, {})).toEqual([]); });
  it('on the Desert', () => { expect(met('desert', { clue: 'saved' })).toEqual(['clue']); expect(met('desert', { clue: 'lost', hits: 16 })).toEqual(['sharp']); expect(met('desert', { time: 179.9, wounds: 0 })).toEqual(['fast', 'unhurt']); expect(met('desert', { time: 180 })).toEqual([]); });
  it('in the Warehouse', () => { expect(met('warehouse', { quiet: 4, stopped: 1 })).toEqual(['witness']); expect(met('warehouse', { quiet: 5, clue: 'saved', wounds: 0 })).toEqual(['quiet', 'clue', 'unhurt']); });
  it('on the Ship', () => { expect(met('ship', { quiet: 7, search: 20, sniped: 0, hits: 20 })).toEqual(['quiet', 'broker', 'marksman', 'sharp']); expect(met('ship', { search: 20.1 })).toEqual([]); expect(met('ship', { search: 0 })).toEqual(['broker']); });
  it('in the Jungle', () => { expect(met('jungle', { quiet: 6, monkeys: 5, sniped: 0, wounds: 0 })).toEqual(['quiet', 'monkeys', 'marksman', 'unhurt']); expect(met('jungle', { quiet: 5, monkeys: 4 })).toEqual([]); });
  it('judge accuracy by the number the results show', () => { expect(accuracy(stats({ shots: 0, hits: 0 }))).toBe(0); expect(accuracy(stats({ shots: 5, hits: 7 }))).toBe(100); expect(accuracy(stats({ shots: 93, hits: 74 }))).toBe(80); expect(met('desert', { shots: 93, hits: 74 })).toEqual(['sharp']); });
});

describe('best results', () => {
  const win = (all = noBests(), level: Level = 'normal', s: Partial<Stats> = {}) => award(all, 'desert', level, stats(s));
  it('start with the first win, which is no record yet', () => { const r = win(); expect(r.bests.desert).toEqual({ level: 'normal', time: 200, goals: [] }); expect(r.award.record).toBe(false); expect(r.bests.ship.level).toBeNull(); });
  it('keep the faster time on the same level', () => { const a = win().bests; expect(win(a, 'normal', { time: 150 })).toMatchObject({ bests: { desert: { time: 150 } }, award: { record: true } }); expect(win(a, 'normal', { time: 250 })).toMatchObject({ bests: { desert: { time: 200 } }, award: { record: false } }); });
  it('put a harder level before a faster time', () => { const a = win().bests; expect(win(a, 'hard', { time: 400 }).bests.desert).toMatchObject({ level: 'hard', time: 400 }); expect(win(a, 'easy', { time: 60 }).bests.desert).toMatchObject({ level: 'normal', time: 200 }); });
  it('collect goals over several wins', () => { const a = win(undefined, 'normal', { clue: 'saved' }), b = win(a.bests, 'easy', { clue: 'saved', wounds: 0 }); expect(a.award.fresh).toEqual(['clue']); expect(b.award).toMatchObject({ met: ['clue', 'unhurt'], fresh: ['unhurt'] }); expect(win(b.bests).bests.desert.goals).toEqual(['clue', 'unhurt']); });
  it('do not change what they were given', () => { const a = noBests(); win(a, 'hard', { clue: 'saved' }); expect(a).toEqual(noBests()); });
  it('survive being stored', () => { const a = win(undefined, 'hard', { clue: 'saved' }).bests; expect(readBests(JSON.stringify(a))).toEqual(a); });
  it('are empty when nothing sensible is stored', () => { for (const s of [null, '', 'x', '7', 'null', '{"desert":3}', '{"desert":{"level":"god","time":1}}', '{"desert":{"level":"hard","time":-1,"goals":["clue"]}}']) expect(readBests(s)).toEqual(noBests()); expect(readBests('{"desert":{"level":"easy","time":9,"goals":["clue","nonsense","clue"]}}').desert.goals).toEqual(['clue']); });
  it('are shown as minutes and seconds', () => expect([0, 59.9, 60, 185].map(clock)).toEqual(['0:00', '0:59', '1:00', '3:05']));
});
