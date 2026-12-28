import { describe, expect, it } from 'vitest';
import { gale, hall, howlers, insects, outdoors, pump, sea, train } from '../src/audio/places.ts';

const RATE = 16000, rms = (d: Float32Array, a = 0, b = d.length) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
const at = (d: Float32Array, t: number, w = 0.05) => rms(d, Math.round(t * RATE), Math.round((t + w) * RATE));

describe('sounds of each place', () => {
  for (const [name, make] of [['sea', sea], ['wind', gale]] as const) {
    const s = make(RATE);
    it(`${name} has no bad samples and never clips`, () => { for (const d of s) { expect(d.every((v) => Number.isFinite(v) && Math.abs(v) < 1.5)).toBe(true); expect(rms(d)).toBeGreaterThan(0.02); } });
    it(`${name} loops without a click`, () => { for (const d of s) { let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step); } });
    it(`${name} rises and falls`, () => { const d = s[0], half = RATE / 2, l: number[] = []; for (let i = 0; i + half <= d.length; i += half) l.push(rms(d, i, i + half)); expect(Math.max(...l) / Math.min(...l)).toBeGreaterThan(1.8); });
  }
  for (const [name, make] of [['train', train], ['pump', pump], ['howling', howlers]] as const) {
    const s = make(RATE);
    it(`${name} has no bad samples and never clips`, () => { for (const d of s) { expect(d.every((v) => Number.isFinite(v) && Math.abs(v) < 1.5)).toBe(true); expect(rms(d)).toBeGreaterThan(0.04); } });
    it(`${name} loops without a click`, () => { for (const d of s) { let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step); } });
    it(`${name} has a beat`, () => { const d = s[0], w = RATE * 0.04, l: number[] = []; for (let i = 0; i + w <= d.length; i += w) l.push(rms(d, i, i + w)); l.sort((a, b) => a - b); expect(l[Math.floor(l.length * 0.9)] / l[Math.floor(l.length * 0.1)]).toBeGreaterThan(1.5); });
  }
  it('the night insects loop without a click and stay behind everything else', () => { for (const d of insects(RATE)) { let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1])); expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(step); expect(d.every((v) => Number.isFinite(v) && Math.abs(v) < 0.6)).toBe(true); expect(rms(d)).toBeGreaterThan(0.004); expect(rms(d)).toBeLessThan(0.08); } });
  it('the howling is far louder than the insects', () => expect(rms(howlers(RATE)[0])).toBeGreaterThan(rms(insects(RATE)[0]) * 3));
  it('leaves give no hard echo', () => { const [d] = outdoors('jungle', RATE); expect(at(d, 2.2, 0.5) / at(d, 0.05)).toBeLessThan(0.2); });
  it('the hall echoes for well over a second and fades out', () => { const [d] = hall(RATE); expect(at(d, 1.2) / at(d, 0.1)).toBeGreaterThan(0.01); expect(at(d, 2.7) / at(d, 0.1)).toBeLessThan(0.01); });
  it('the open sea sends almost no echo back, the town does', () => { const late = (m: 'ship' | 'warehouse' | 'desert') => { const [d] = outdoors(m, RATE); return at(d, 0.3, 1) / rms(d, 0, RATE); }; expect(late('ship')).toBeLessThan(0.12); expect(late('warehouse')).toBeGreaterThan(0.4); expect(late('desert')).toBeGreaterThan(0.4); });
});
