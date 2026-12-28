// What every animal body must fulfil. Used by two test files, so that they run side by side.
import { describe, expect, it } from 'vitest';
import { KINDS, type Species } from '../src/game/animals.ts';
import { FRIGHT } from '../src/game/monkeys.ts';
import type { Kind } from '../src/models/beasts.ts';
import { packBeast } from '../src/models/beastWorker.ts';

const LEGS = ['thigh', 'shin', 'hock', 'foot', 'blade', 'arm', 'fore', 'wrist', 'paw'];
export const check = (kinds: Kind[]) => describe.each(kinds)('%s', (kind) => {
  const m = packBeast(kind), ids = new Map(m.joints.map((j, i) => [j.name, i])), near = m.tiers[0], n = near.pos.length / 3;
  it('has a sound skeleton: every bone hangs from an earlier one, left and right match', () => {
    m.joints.forEach((j, i) => { expect(j.up).toBeLessThan(i); if (j.name.endsWith('L')) { const r = m.joints[ids.get(`${j.name.slice(0, -1)}R`)!]; expect(r.at[0]).toBeCloseTo(-j.at[0]); expect(r.at[1]).toBeCloseTo(j.at[1]); expect(r.at[2]).toBeCloseTo(j.at[2]); } });
    expect(m.joints[0].up).toBe(-1); expect(ids.has('head')).toBe(true); if (['capybara', 'jaguar', 'tapir'].includes(kind)) for (const b of LEGS) for (const s of 'LR') expect(ids.has(b + s)).toBe(true);
  });
  it('has skin with whole weights, unit normals and no broken numbers', () => {
    for (const t of m.tiers) {
      const count = t.pos.length / 3; expect(Math.max(...[0, 1, 2].map((k) => t.idx.reduce((a, v, i) => (i % 3 === k && v > a ? v : a), 0)))).toBeLessThan(count);
      for (let i = 0; i < count; i += 7) { let w = 0; for (let k = 0; k < 4; k++) { w += t.weight[i * 4 + k]; expect(t.joint[i * 4 + k]).toBeLessThan(m.joints.length); } expect(w).toBeCloseTo(1, 2); expect(Math.hypot(t.nor[i * 3], t.nor[i * 3 + 1], t.nor[i * 3 + 2])).toBeCloseTo(1, 1); expect(Number.isFinite(t.pos[i * 3] + t.col[i * 3] + t.pelt[i * 4] + t.flow[i * 4])).toBe(true); }
    }
  });
  it('gets lighter from tier to tier', () => { const [a, b, c] = m.tiers.map((t) => t.idx.length); expect(b).toBeLessThan(a * 0.5); expect(c).toBeLessThan(b * 0.7); expect(a / 3).toBeLessThan(140000); });
  it('fills the shape a bullet is tested against', () => {
    if (kind === 'howler') { expect(FRIGHT.r.head).toBeLessThan(0.2); return; }
    const k = KINDS[kind as Species], close = (y: number, z: number) => { let d = 9; for (let i = 0; i < n; i++) d = Math.min(d, Math.hypot(near.pos[i * 3], near.pos[i * 3 + 1] - y, near.pos[i * 3 + 2] - z)); return d; };
    // The skin lies about as far from the middle as the shape says: a hit is seen to hit.
    for (const [y, z] of [k.body.a, k.body.b]) expect(close(y, z)).toBeLessThan(k.body.r); expect(close(...k.head.at)).toBeLessThan(k.head.r);
  });
  it('stands on the ground', () => { if (kind === 'caiman' || kind === 'howler') return; let low = 9; for (let i = 0; i < n; i++) low = Math.min(low, near.pos[i * 3 + 1]); expect(Math.abs(low)).toBeLessThan(0.012); });
});
