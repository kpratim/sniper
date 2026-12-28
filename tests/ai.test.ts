import { describe, expect, it } from 'vitest';
import { RESCUE, Threat } from '../src/game/threat.ts';

describe('threat', () => {
  const stay = (act: any, s: number, t = new Threat()) => { for (let i = 0; i < s * 20; i++) t.update(0.05, act, 0); return t; };
  it('stays low until the trucks have stopped', () => expect(stay('convoy', 60).focus).toBeLessThan(0.05));
  it('grows while Wren stays put, up to a cap', () => { expect(stay('rescue', 10).focus).toBeLessThan(stay('rescue', 20).focus); expect(stay('rescue', 600).focus).toBeCloseTo(RESCUE.cap); });
  it('drops when Wren runs', () => { const t = stay('rescue', 120); for (let i = 0; i < 100; i++) t.update(0.05, 'rescue', 6); expect(t.focus).toBeLessThan(0.05); });
  it('makes a running or prone target harder to hit', () => { const t = stay('rescue', 60); expect(t.hitChance(false, 6)).toBeLessThan(t.hitChance(false, 0)); expect(t.hitChance(true, 0)).toBeLessThan(t.hitChance(false, 0)); });
});
