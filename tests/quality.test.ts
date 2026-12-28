import { describe, expect, it } from 'vitest';
import { LATE, lower, sizing } from '../src/lighting/quality.ts';

const drawn = (q: 'low' | 'high' | 'ultra', map: 'desert' | 'warehouse' | 'ship' | 'jungle', screen: number, step = 0) => { const s = sizing(q, map, screen, step); return s.ratio * s.scale; };

describe('picture size', () => {
  it('uses a 1.5x canvas for High on a Retina screen', () => { for (const m of ['desert', 'warehouse', 'ship', 'jungle'] as const) expect(sizing('high', m, 2).ratio).toBe(1.5); });
  it('draws less detail on Desert, but never less than the old High', () => { expect(drawn('high', 'desert', 2)).toBeLessThan(drawn('high', 'ship', 2)); for (const r of [1, 1.25, 1.5, 2]) expect(drawn('high', 'desert', r)).toBeGreaterThanOrEqual(0.68 - 1e-9); });
  it('treats Jungle like Desert', () => { for (const r of [1, 1.5, 2]) expect(sizing('high', 'jungle', r)).toEqual(sizing('high', 'desert', r)); });
  it('leaves a plain screen as it was', () => { for (const m of ['desert', 'warehouse', 'ship', 'jungle'] as const) expect(sizing('high', m, 1)).toEqual({ ratio: 1, scale: 0.68 }); });
  it('gets smaller with every step given up, and then stops', () => {
    for (const q of ['low', 'high', 'ultra'] as const) for (const m of ['desert', 'warehouse'] as const) {
      let step: number | null = 0, size = drawn(q, m, 2), n = 0;
      while ((step = lower(q, m, 2, step)) !== null) { const next = drawn(q, m, 2, step); expect(next).toBeLessThan(size); size = next; n++; }
      expect(n).toBeGreaterThan(1); expect(n).toBeLessThan(5);
    }
  });
  it('does not call normal Desert speed late', () => expect(LATE).toBeGreaterThan(20));
});
