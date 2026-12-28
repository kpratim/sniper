import { describe, expect, it } from 'vitest';
import { blastDamage, bulletHurts } from '../src/game/harm.ts';
import { Mission, TERRORISTS, type Facts } from '../src/game/mission.ts';

const facts = (f: Partial<Facts> = {}): Facts => ({ alive: TERRORISTS, convoyInSight: true, stopped: true, truckEscaped: false, playerDead: false, hostageLost: null, ...f });
const rescue = () => { const m = new Mission(); m.update(0.1, facts()); m.update(0.1, facts()); expect(m.act).toBe('rescue'); return m; };

describe('bullets', () => {
  it('hurt a hostage in the open and any terrorist', () => { expect(bulletHurts(true, false)).toBe(true); expect(bulletHurts(false, false)).toBe(true); expect(bulletHurts(false, true)).toBe(true); });
  it('spare a hostage once they have gone through a terrorist', () => expect(bulletHurts(true, true)).toBe(false));
});

describe('blasts', () => {
  it('kill a hostage close by and reach nobody past their radius', () => { expect(blastDamage(2, 6.5, true)).toBeGreaterThan(100); expect(blastDamage(6.5, 6.5, true)).toBe(0); expect(blastDamage(9, 6.5, true)).toBe(0); });
  it('harm hostages more than terrorists at the same distance', () => expect(blastDamage(4, 6.5, true)).toBeGreaterThan(blastDamage(4, 6.5, false)));
});

describe('what a harmed hostage means', () => {
  for (const how of ['hostage', 'blast'] as const) {
    it(`loses the mission at once: ${how}`, () => { const m = rescue(); m.update(0.1, facts({ hostageLost: how })); expect(m.act).toBe('lost'); expect(m.reason).toBe(how); });
    it(`loses even if the last terrorist fell to the same shot: ${how}`, () => { const m = rescue(); m.update(0.1, facts({ alive: 0, hostageLost: how })); expect(m.act).toBe('lost'); });
  }
  it('wins only when all 14 terrorists are down', () => { const m = rescue(); m.update(0.1, facts({ alive: 1 })); expect(m.act).toBe('rescue'); m.update(0.1, facts({ alive: 0 })); expect(m.act).toBe('won'); });
});
