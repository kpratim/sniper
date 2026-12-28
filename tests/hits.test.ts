import { describe, expect, it } from 'vitest';
import { segBox, segCapsule, truckHits } from '../src/game/hits.ts';

const p = (x: number, y: number, z: number) => ({ x, y, z });
const plain = { cargo: [-1.6, 0.8, 0] as [number, number, number], cabRear: -0.53 };
const side = (x: number, y: number, s = plain as any) => truckHits(p(x, y, 5), p(x, y, -5), s).map((h) => h.zone);

describe('segment tests', () => {
  it('finds the entry point on a capsule', () => expect(segCapsule(p(0, 0, 5), p(0, 0, -5), p(0, -1, 0), p(0, 1, 0), 0.5)).toBeCloseTo(0.45, 6));
  it('misses past the radius and past the end', () => {
    expect(segCapsule(p(0.51, 0, 5), p(0.51, 0, -5), p(0, -1, 0), p(0, 1, 0), 0.5)).toBe(-1);
    expect(segCapsule(p(0, 0, 5), p(0, 0, 1), p(0, -1, 0), p(0, 1, 0), 0.5)).toBe(-1);
  });
  it('handles a segment parallel to the capsule and one starting inside', () => {
    expect(segCapsule(p(0, 5, 0), p(0, -5, 0), p(0, -1, 0), p(0, 1, 0), 0.2)).toBeGreaterThanOrEqual(0);
    expect(segCapsule(p(0, 0, 0), p(0, 0, 1), p(0, -1, 0), p(0, 1, 0), 0.5)).toBe(0);
  });
  it('clips boxes', () => { expect(segBox(p(-2, 0, 0), p(2, 0, 0), [-1, -1, -1], [1, 1, 1])).toBeCloseTo(0.25, 6); expect(segBox(p(-2, 2, 0), p(2, 2, 0), [-1, -1, -1], [1, 1, 1])).toBe(-1); });
});

describe('truck zones', () => {
  it('hits the engine through the front fender', () => expect(side(1.5, 0.9)).toContain('engine'));
  it('hits a tyre first at wheel height', () => expect(side(-1.5, 0.375)[0]).toBe('tyre'));
  it('identifies which wheel', () => expect(truckHits(p(1.45, 0.3, 5), p(1.45, 0.3, 0), plain)[0]).toMatchObject({ zone: 'tyre', wheel: 0 }));
  it('sees glass at window height, nothing above the roof', () => { expect(side(0.1, 1.4)).toEqual(['glass']); expect(side(0.1, 1.9)).toEqual([]); });
  it('finds the fuel drum only on trucks that carry one', () => { expect(side(-2.27, 1.2)).not.toContain('drum'); expect(side(-2.27, 1.2, { ...plain, drum: [-2.27, 1.05, 0.02] })).toContain('drum'); });
  it('finds the fuel tank from the left side', () => expect(side(-0.8, 0.45)).toContain('tank'));
});
