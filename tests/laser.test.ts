import { describe, expect, it } from 'vitest';
import { LASER, MUZZLE_SPEED, SIGHT_HEIGHT, launchAngle, stepShot, zeroAngle, type Shot } from '../src/game/ballistics.ts';

/** Height of the bullet over the sight line after `range` metres, when it is fired for `aimed` metres while looking `pitch` up. */
function off(range: number, aimed: number, pitch: number) {
  const a = launchAngle(aimed, pitch), s: Shot = { pos: { x: 0, y: -SIGHT_HEIGHT, z: 0 }, vel: { x: MUZZLE_SPEED * Math.cos(a), y: MUZZLE_SPEED * Math.sin(a), z: 0 }, t: 0 }; let p = { ...s.pos };
  while (s.pos.x < range) { p = { ...s.pos }; stepShot(s, 1 / 960, { x: 0, y: 0, z: 0 }); }
  const k = (range - p.x) / (s.pos.x - p.x); return p.y + (s.pos.y - p.y) * k - range * Math.tan(pitch);
}

describe('the laser', () => {
  it('puts the bullet on the dot at every distance and angle on the map', () => { for (const r of [575, 600, 625, 650]) for (const deg of [-5, -3.7, -2, 0, 3]) expect(Math.abs(off(r, r, (deg * Math.PI) / 180)), `${r} m, ${deg}°`).toBeLessThan(0.02); });
  it('agrees with the fixed sight at its own distance', () => expect(launchAngle(600, 0)).toBeCloseTo(zeroAngle(600), 5));
  it('never lifts the bullet far over a man when the dot rests on the hills behind him', () => { const p = (-3.6 * Math.PI) / 180; expect(off(605, 1500, p)).toBeCloseTo(off(605, LASER, p), 6); expect(off(605, 1500, p)).toBeLessThan(0.75); });
});
