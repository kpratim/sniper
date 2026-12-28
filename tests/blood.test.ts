import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, Raycaster, Texture, Vector3 } from 'three/webgpu';
import { Blood, DROPS, MARKS } from '../src/fx/blood.ts';
import { heightAt } from '../src/world/heightfield.ts';
import { buildTerrain, surfaceAt } from '../src/world/terrain.ts';

const make = () => { const puffs: any[] = []; return { puffs, blood: new Blood({ add: (p: any) => puffs.push(p) } as any, new Texture()) as any }; };
const eye = new Vector3(0, 40, -6), ground = heightAt(40, -612), hit = new Vector3(40, ground + 1.3, -612), dir = new Vector3(0, -0.06, -1).normalize();
const run = (b: any, s: number) => { for (let i = 0; i < s * 60; i++) b.update(1 / 60, eye); };

describe('drawn ground', () => {
  it('is the triangle mesh itself, close to the smooth height', () => {
    const group = buildTerrain(new MeshBasicMaterial()), ray = new Raycaster(); group.updateMatrixWorld(true);
    for (let i = 0; i < 40; i++) {
      const x = -300 + i * 14.3, z = -680 + (i * 37.7) % 115; ray.set(new Vector3(x, 100, z), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(group)[0]; expect(hit.point.y).toBeCloseTo(surfaceAt(x, z), 2); expect(Math.abs(surfaceAt(x, z) - heightAt(x, z))).toBeLessThan(0.25);
    }
  });
});

describe('blood', () => {
  it('leaves mostly along the way the bullet goes', () => {
    const { blood } = make(); blood.strike(hit, dir, 1);
    const on = blood.drops.filter((d: any) => d.v.z < 0).length; expect(on).toBeGreaterThan(blood.drops.length * 0.7);
  });
  it('falls and stains the ground', () => { const { blood } = make(); blood.strike(hit, dir, 1); run(blood, 3); expect(blood.drops.length).toBe(0); expect(blood.marks.length).toBeGreaterThan(20); });
  it('pools under the dead, and not under the living', () => {
    for (const down of [true, false]) {
      const { blood } = make(); blood.bleed({ woundAt: (o: Vector3) => o.set(40, ground + 0.2, -612), down }, true); run(blood, 1); const f = blood.flows[0];
      if (!down) { expect(f.pool).toBeNull(); continue; }
      const early = f.pool.w; run(blood, 10); expect(f.pool.w).toBeGreaterThan(early * 2); expect(f.pool.w).toBeLessThan(1);
    }
  });
  it('keeps every pool while later hits add stains', () => {
    const { blood } = make(); for (let i = 0; i < 14; i++) blood.bleed({ woundAt: (o: Vector3) => o.set(20 + i * 4, heightAt(20 + i * 4, -612) + 0.2, -612), down: true }, true);
    run(blood, 30); expect(blood.flows.length).toBe(0); for (let i = 0; i < 40; i++) { blood.strike(hit, dir, 1.25); run(blood, 0.5); }
    expect(blood.marks.length).toBe(MARKS); expect(blood.marks.filter((k: any) => k.w > 0.5).length).toBe(14);
  });
  it('never grows without limit, and is gone after a restart', () => {
    const { blood } = make(); for (let i = 0; i < 40; i++) { blood.strike(hit, dir, 1.25); run(blood, 0.2); }
    run(blood, 3); expect(blood.marks.length).toBeLessThanOrEqual(MARKS); expect(blood.drops.length).toBeLessThanOrEqual(DROPS);
    blood.reset(); run(blood, 0.1); expect(blood.marks.length + blood.drops.length + blood.flows.length).toBe(0); expect(blood.markMesh.count).toBe(0);
  });
});
