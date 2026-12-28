import { describe, expect, it } from 'vitest';
import { Clay, scatter } from '../src/models/sculpt.ts';

const egg = () => new Clay().ball(0, [0, 0.5, 0], [0.2, 0.2, 0.3]).limb(1, [0, 0.5, 0.2], [0, 0.2, 0.4], 0.06, 0.04);
describe('sculpting', () => {
  it('puts every point on the surface, with a normal pointing out', () => { const c = egg(), s = c.skin(0.02); expect(s.pos.length).toBeGreaterThan(900); for (let i = 0; i < s.pos.length; i += 3) { const [x, y, z] = s.pos.slice(i, i + 3), [a, b, d] = s.nor.slice(i, i + 3); expect(Math.abs(c.at(x, y, z))).toBeLessThan(0.004); expect(c.at(x + a * 0.01, y + b * 0.01, z + d * 0.01)).toBeGreaterThan(c.at(x, y, z)); } });
  it('makes a closed skin whose triangles face outward', () => {
    const s = egg().skin(0.02), edges = new Map<string, number>(); let volume = 0; const P = (i: number) => s.pos.slice(i * 3, i * 3 + 3);
    for (let i = 0; i < s.idx.length; i += 3) { const t = s.idx.slice(i, i + 3), [a, b, c] = t.map(P); volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; t.forEach((v, k) => { const w = t[(k + 1) % 3]; edges.set(`${v}_${w}`, (edges.get(`${v}_${w}`) ?? 0) + 1); }); }
    for (const [e] of edges) expect(edges.has(e.split('_').reverse().join('_'))).toBe(true); expect(volume).toBeGreaterThan(0.045); expect(volume).toBeLessThan(0.065);
  });
  it('shares each point between bones that add up to one', () => { const s = egg().skin(0.02), used = new Set<number>(); for (let i = 0; i < s.weight.length; i += 4) { expect(s.weight.slice(i, i + 4).reduce((a, b) => a + b)).toBeCloseTo(1); used.add(s.joint[i]); } expect(used).toEqual(new Set([0, 1])); });
  it('is finer where asked', () => { const n = (f: number) => egg().skin(0.03, f, (_x, _y, z) => 0.2 - z).pos.length; expect(n(0.01)).toBeGreaterThan(n(0.03) * 1.5); });
  it('spreads spots without letting them overlap', () => { let k = 1; const s = scatter(egg().skin(0.02), () => 0.08, () => (k = (k * 16807) % 2147483647) / 2147483647); expect(s.length).toBeGreaterThan(20); for (const a of s) for (const b of s) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThanOrEqual(0.079); });
});
