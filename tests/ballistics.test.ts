import { describe, expect, it } from 'vitest';
import { GRAVITY, MUZZLE_SPEED, SIGHT_HEIGHT, pixelsPerMil, scopeFov, stepShot, trajectory, zeroAngle, type Shot } from '../src/game/ballistics.ts';

describe('ballistics', () => {
  it.each([100, 300, 600, 900])('matches the closed-form parabola without drag at %i m', (r) => {
    for (const a of [0, 0.004]) {
      const t = r / (MUZZLE_SPEED * Math.cos(a)), y = r * Math.tan(a) - 0.5 * GRAVITY * t * t, s = trajectory(r, a, 0);
      expect(s.t).toBeCloseTo(t, 4);
      expect(s.y).toBeCloseTo(y, 2);
    }
  });
  it('matches the closed-form flight time with flat-fire quadratic drag', () => {
    const k = 0.00053, r = 600;
    expect(trajectory(r).t).toBeCloseTo((Math.exp(k * r) - 1) / (k * MUZZLE_SPEED), 2);
  });
  it('drops more and arrives later with drag', () => {
    expect(trajectory(600).y).toBeLessThan(trajectory(600, 0, 0).y);
    expect(trajectory(600).t).toBeGreaterThan(trajectory(600, 0, 0).t);
  });
  it('is zeroed on the crosshair at 600 m', () => {
    const a = zeroAngle();
    expect(trajectory(600, a).y).toBeCloseTo(SIGHT_HEIGHT, 3);
    // Extra drop past the zero: at least the drag-free parabola's, and under twice that.
    const fall = (r: number) => 0.5 * GRAVITY * (r / MUZZLE_SPEED) ** 2, free = fall(700) - (fall(600) * 700) / 600, extra = SIGHT_HEIGHT - trajectory(700, a).y;
    expect(extra).toBeGreaterThan(free);
    expect(extra).toBeLessThan(free * 2);
    expect(trajectory(500, a).y).toBeGreaterThan(SIGHT_HEIGHT);
  });
  it('drifts downwind, and only downwind', () => {
    const s: Shot = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: -MUZZLE_SPEED }, t: 0 };
    while (s.pos.z > -600) stepShot(s, 1 / 240, { x: 2.5, y: 0, z: 0 });
    expect(s.pos.x).toBeGreaterThan(0.05); expect(s.pos.x).toBeLessThan(1);
  });
  it('gives the same result at game and fine time steps', () => {
    expect(trajectory(650, 0, undefined, undefined, 1 / 240).y).toBeCloseTo(trajectory(650, 0, undefined, undefined, 1 / 4000).y, 2);
  });
});

describe('scope reticle', () => {
  it.each([6, 12, 24])('spaces ticks by true milliradians at %ix', (zoom) => {
    const h = 1080, fov = scopeFov(zoom), ppm = pixelsPerMil(fov, h);
    // A 0.62 m target edge at 620 m subtends one milliradian; project it with the camera's own formula.
    const px = ((0.62 / 620) / Math.tan((fov * Math.PI) / 360)) * (h / 2);
    expect(ppm).toBeCloseTo(px, 3);
  });
  it('magnifies in proportion to zoom', () => expect(pixelsPerMil(scopeFov(24), 1080) / pixelsPerMil(scopeFov(6), 1080)).toBeCloseTo(4, 6));
});
