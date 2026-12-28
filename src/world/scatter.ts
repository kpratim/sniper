import { Group, Quaternion, Vector3, type PerspectiveCamera, type Texture, type WebGPURenderer } from 'three/webgpu';
import type { Assets, ModelPart } from '../core/assets.ts';
import { fbm, lerp, rng, smoothstep, type Rng } from '../core/math.ts';
import { plantMaterial, scanMaterial } from '../materials/scanMaterial.ts';
import { heightAt, normalAt, roadZ } from './heightfield.ts';
import { bakeCard } from './impostor.ts';
import { LodInstances, type LodLevel } from './instances.ts';

type V3 = [number, number, number];
const SANDSTONE: V3 = [0.3, 0.188, 0.108];
const ROCKS = ['boulder_01', 'namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_05', 'namaqualand_boulders_01', 'namaqualand_cliff_02'];
const PLANTS: Record<string, { tint: V3; amount: number }> = {
  shrub_02: { tint: [0.095, 0.068, 0.036], amount: 0.9 },
  shrub_03: { tint: [0.125, 0.085, 0.045], amount: 0.85 },
  shrub_04: { tint: [0.085, 0.064, 0.036], amount: 0.9 },
  didelta_spinosa: { tint: [0.074, 0.064, 0.034], amount: 0.9 },
  grass_medium_01: { tint: [0.15, 0.105, 0.055], amount: 0.95 },
};

/** Rocks are also solid: movement and bullets test against these spheres. */
export interface Blocker { x: number; y: number; z: number; r: number }

export class Scatter {
  readonly root = new Group();
  readonly blockers: Blocker[] = [];
  /** Placed large rocks, for resting others on top of them. */ private placed: { x: number; z: number; y: number; h: number; r: number }[] = [];
  /** Bushes between Wren and the road that could hide a kneeling man: place, half the width, and top. */ private screens: { x: number; z: number; r: number; top: number }[] = [];
  private sets = new Map<string, LodInstances>();
  private near = new Map<string, LodInstances>();
  private all: LodInstances[] = [];
  private lastKey = '';

  async build(assets: Assets, renderer: WebGPURenderer, noise: Texture, density: number) {
    const loaded = await Promise.all([...ROCKS, 'namaqualand_rocks_01', 'namaqualand_stones_01', ...Object.keys(PLANTS)].map(async (id) => [id, await assets.model(id)] as const));
    const parts = new Map<string, ModelPart[]>(loaded);
    const tex = (n: string) => assets.tex.get(n)!;

    const register = (key: string, part: ModelPart, levels: LodLevel[], cap: number) => {
      const g = part.lods[0][0].geometry; g.computeBoundingBox();
      const s = new LodInstances(levels, cap, g.boundingBox!.max.y), b = g.boundingBox!;
      (s as any).foot = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
      this.sets.set(key, s); this.all.push(s); this.root.add(s);
      return s;
    };
    for (const id of [...ROCKS, 'namaqualand_rocks_01', 'namaqualand_stones_01']) {
      const small = /rocks_01|stones/.test(id);
      for (const [i, p] of parts.get(id)!.entries()) {
        const mat = scanMaterial(tex(p.lods[0][0].tex), { tint: small ? [0.2, 0.132, 0.085] : SANDSTONE, tintAmount: small ? 0.95 : 0.85, mute: small ? 0.4 : 0.12, dust: small ? 0.2 : 0.4, noise });
        const px = small ? [26, 1.6] : [230, 60, 3];
        register(`${id}/${i}`, p, p.lods.map((l, k) => ({ minPixels: px[k], subs: l.map((s) => ({ geometry: s.geometry, material: mat, castShadow: !small || k === 0 })) })), small ? 5200 : 700);
      }
    }
    for (const id of Object.keys(PLANTS)) {
      const { tint, amount } = PLANTS[id];
      for (const [i, p] of parts.get(id)!.entries()) {
        const mats = new Map(p.lods[0].map((s) => [s.tex, plantMaterial(tex(s.tex), tint, amount)]));
        const mesh = (l: number) => p.lods[l].map((s) => ({ geometry: s.geometry, material: mats.get(s.tex)! }));
        if (id.startsWith('grass')) {
          register(`${id}/${i}`, p, [{ minPixels: 90, subs: mesh(0) }, { minPixels: 7, subs: mesh(1) }], 2600);
          continue;
        }
        const card = bakeCard(renderer, p.lods[0], tex, tint, amount);
        register(`${id}/${i}`, p, [
          { minPixels: 190, subs: mesh(0) }, { minPixels: 24, subs: mesh(1) }, { minPixels: 3, subs: [{ ...card, castShadow: true }] },
        ], 2600);
      }
    }
    this.layout(rng(4242), density);
  }

  private keys(prefix: string) { return [...this.sets.keys()].filter((k) => k.startsWith(prefix)); }

  rock(id: string, x: number, z: number, scale: number | V3, yaw: number, sink = 0.15, tilt = 0, lift = 0, solid = true) {
    const s = this.sets.get(`${id}/0`) ?? this.sets.get(id)!;
    const h = (s as any).height as number, sy = typeof scale === 'number' ? scale : scale[1], sx = typeof scale === 'number' ? scale : Math.max(scale[0], scale[2]);
    const ground = heightAt(x, z) - h * sy * sink;
    let y = ground;
    if (lift > 0) {
      // Raised rocks must sit on something: use the surface under the middle and four points around it.
      const q = (s as any).foot * sx * 0.45;
      let sum = 0;
      for (const [ox, oz] of [[0, 0], [q, 0], [-q, 0], [0, q], [0, -q]]) sum += this.top(x + ox, z + oz);
      y = Math.max(ground, Math.min(ground + lift, sum / 5 - h * sy * 0.3));
    }
    s.place(x, y, z, scale, yaw, tilt ? new Quaternion().setFromAxisAngle(new Vector3(Math.cos(yaw * 3), 0, Math.sin(yaw * 3)), tilt) : undefined);
    if (solid) this.placed.push({ x, z, y, h: h * sy, r: (s as any).foot * sx });
    if (solid) this.blockers.push({ x, y: y + (h * sy) / 2, z, r: Math.min(h * sy, sx * 1.6) * 0.55 });
  }

  /** Height of the highest rock or ground at a point; each rock counts as half an ellipsoid. */
  private top(x: number, z: number) {
    let y = heightAt(x, z);
    for (const p of this.placed) { const d = ((p.x - x) ** 2 + (p.z - z) ** 2) / (p.r * p.r); if (d < 1) y = Math.max(y, p.y + p.h * Math.sqrt(1 - d)); }
    return y;
  }

  private layout(r: Rng, density: number) {
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    const boulders = ['boulder_01', 'namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_05'];
    const pile = (cx: number, cz: number, rx: number, rz: number, n: number, s0: number, s1: number) => {
      const rocks: { lift: number; put: () => void }[] = [];
      for (let i = 0; i < n; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()), x = cx + Math.cos(a) * d * rx, z = cz + Math.sin(a) * d * rz, s = lerp(s0, s1, r() ** 1.6) * (1.15 - d * 0.55);
        const lift = (1 - d * d) * s1 * 1.05 * r();
        const id = pick(boulders), size: V3 = [s * (0.9 + r() * 0.5), s * (0.65 + r() * 0.35), s * (0.9 + r() * 0.4)], yaw = r() * 6.283, tilt = (r() - 0.5) * 0.5;
        rocks.push({ lift, put: () => this.rock(id, x, z, size, yaw, 0.22, tilt, lift) });
      }
      // Low rocks first, so each later one has something to rest on.
      rocks.sort((p, q) => p.lift - q.lift).forEach((k) => k.put());
    };
    // Landmarks framing the first position
    pile(-46, -62, 17, 10, 95, 0.8, 3.0);
    pile(-15, -22, 6, 2.6, 16, 0.5, 1.5);
    pile(33, -44, 12, 6, 48, 0.7, 2.4);
    pile(-27, -36, 7, 3.5, 26, 0.6, 1.9);
    pile(52, -88, 16, 8, 34, 0.8, 2.6);
    pile(20, -112, 13, 6, 26, 0.7, 2.2);
    this.rock('namaqualand_cliff_02', 17, -30, [0.42, 0.34, 0.5], 0.3, 0.45);
    this.rock('namaqualand_cliff_02', 23, -26, [0.36, 0.3, 0.5], 2.9, 0.5);
    this.rock('namaqualand_cliff_02', -24, -27, [0.34, 0.3, 0.45], 0.1, 0.5);
    // Backlit outcrops along the run
    pile(-46, -14, 6, 4, 24, 0.7, 2.3);
    pile(-66, -19, 8, 4, 22, 0.6, 1.9);
    pile(-120, -30, 16, 9, 46, 0.8, 2.8);
    // Low wall of boulders that covers the second position
    for (let i = 0; i < 26; i++) { const x = -101 + i * 1.25 + r() * 0.8; if (Math.abs(x + 88) < 1.3) continue; const s = 0.55 + r() * 0.75; this.rock(pick(boulders), x, -15.6 + Math.sin(i * 0.9) * 0.9 + r(), [s * 1.25, s * 0.85, s], r() * 6.283, 0.16, (r() - 0.5) * 0.4); }
    for (let i = 0; i < 10; i++) this.rock(pick(boulders), -98 + i * 2 + r(), -16.2, 0.5 + r() * 0.45, r() * 6.283, 0, 0.3, 0.55 + r() * 0.35);

    const clear = (x: number, z: number, m: number) => Math.hypot(x, z + 6) < m || Math.hypot(x + 88, z + 11) < m;
    // Ridge vegetation and stones
    const ridgePlants = [...this.keys('shrub_03'), ...this.keys('shrub_03'), ...this.keys('grass'), ...this.keys('shrub_04'), ...this.keys('shrub_02')];
    for (let i = 0; i < 1500 * density; i++) {
      const x = lerp(-190, 120, r()), z = lerp(-190, 45, r());
      if (clear(x, z, 2.1) || fbm(x * 0.07, z * 0.07, 2) < -0.35 + r() * 0.3) continue;
      const k = pick(ridgePlants);
      const s = k.startsWith('shrub_02') ? 0.25 + r() * 0.4 : k.startsWith('grass') ? 1.2 + r() * 1.6 : k.startsWith('shrub_04') ? 1.6 + r() * 1.8 : 0.9 + r() * 1.2;
      this.plant(k, x, z, s, r);
    }
    // Tufts and low bushes that dress the ground near both positions
    for (let i = 0; i < 1100 * density; i++) {
      const x = lerp(-125, 40, r()), z = lerp(-60, 24, r());
      if (clear(x, z, 2.4) || fbm(x * 0.09 + 7, z * 0.09, 2) + r() * 0.7 < 0.22) continue;
      const k = pick(ridgePlants);
      const s = k.startsWith('shrub_02') ? 0.3 + r() * 0.35 : k.startsWith('grass') ? 1.3 + r() * 1.3 : k.startsWith('shrub_04') ? 1.9 + r() * 1.6 : 1.2 + r() * 1.2;
      if (k.startsWith('grass')) {
        const n = 4 + Math.floor(r() * 6), w = 0.07 + n * 0.022;
        for (let j = 0; j < n; j++) this.plant(pick(this.keys('grass')), x + (r() - 0.5) * 2 * w, z + (r() - 0.5) * 2 * w, s * (0.7 + r() * 0.5), r);
      } else {
        this.plant(k, x, z, s, r);
        if (r() < 0.6) this.plant(k, x + (r() - 0.5) * 0.25, z + (r() - 0.5) * 0.25, s * 0.85, r);
      }
    }
    const stones = [...this.keys('namaqualand_rocks_01'), ...this.keys('namaqualand_stones_01')];
    for (let i = 0; i < 15000 * density; i++) {
      const x = lerp(-125, 40, r()), z = lerp(-48, 26, r());
      if (fbm(x * 0.15, z * 0.15, 2) + r() * 0.9 < 0.25) continue;
      const s = 0.16 + r() ** 4 * 1.25;
      this.rock(pick(stones), x, z, s * (0.8 + r() * 0.5), r() * 6.283, 0.3, 0, 0, false);
    }
    for (let i = 0; i < 260; i++) {
      const x = lerp(-180, 110, r()), z = lerp(-170, 30, r());
      if (clear(x, z, 4)) continue;
      this.rock(pick(['namaqualand_boulders_01/0', 'namaqualand_boulders_01/1']), x, z, 0.4 + r() ** 3 * 1.6, r() * 6.283, 0.25, 0, 0, false);
    }

    // Basin and dunes, as seen through the scope
    const far = [...this.keys('shrub_02'), ...this.keys('shrub_02'), ...this.keys('shrub_03'), ...this.keys('shrub_04'), ...this.keys('didelta')];
    for (let i = 0; i < 7200 * density; i++) {
      const x = lerp(-520, 520, r()), z = lerp(-1250, -200, r() ** 0.8);
      if (Math.abs(z - roadZ(x)) < 6.5) continue;
      if (fbm(x * 0.012 + 9, z * 0.012, 3) + r() * 0.55 < 0.16) continue;
      const k = pick(far);
      const s = k.startsWith('shrub_02') ? 0.7 + r() * 1.1 : k.startsWith('didelta') ? 0.9 + r() * 0.9 : k.startsWith('shrub_04') ? 5 + r() * 5 : 3.4 + r() * 3.6;
      // Two overlapping plants read as one dense bush at scope distance.
      this.plant(k, x, z, s, r);
      if (r() < 0.75) this.plant(k, x + (r() - 0.5) * 0.5, z + (r() - 0.5) * 0.4, s * (0.7 + r() * 0.3), r);
    }
    for (let i = 0; i < 9000 * density; i++) {
      const x = lerp(-330, 330, r()), z = lerp(-760, -500, r());
      const road = Math.abs(z - roadZ(x));
      if (road < 3.2 || (road > 9 && r() < 0.35)) continue;
      this.rock(pick(stones), x, z, 0.8 + r() ** 5 * 5.5, r() * 6.283, 0.3, 0, 0, false);
    }
    for (let i = 0; i < 420; i++) {
      const x = lerp(-450, 450, r()), z = lerp(-1050, -260, r());
      if (Math.abs(z - roadZ(x)) < 8) continue;
      this.rock(pick(['namaqualand_boulders_01/0', 'namaqualand_boulders_01/1', 'boulder_01/0', 'namaqualand_boulder_05/0']), x, z, 0.35 + r() ** 3 * 1.1, r() * 6.283, 0.3, 0, 0, false);
    }
    void smoothstep;
  }

  private plant(k: string, x: number, z: number, s: number, r: Rng) {
    // Far plants use a baked front view, so they keep a fixed heading.
    const [nx, , nz] = normalAt(x, z), set = this.sets.get(k)!;
    if (z < -540 && z > roadZ(x)) this.screens.push({ x, z, r: (set as any).foot * s, top: heightAt(x, z) + set.height * s });
    const yaw = z < -200 ? 0 : r() * 6.283;
    set.place(x, heightAt(x, z) - 0.03 * s, z, [s * (0.9 + r() * 0.3) * (z < -200 && r() < 0.5 ? -1 : 1), s * (0.8 + r() * 0.4), s], yaw, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(nx * 0.4, 1, nz * 0.4).normalize()));
  }

  /** Metres of clear view beside the nearest bush that stands between two points, less than 0 if one is in the way. */
  gap(a: Vector3, b: Vector3): number {
    let best = 9;
    for (const s of this.screens) { const k = (s.z - a.z) / (b.z - a.z); if (k <= 0 || k >= 1 || a.y + (b.y - a.y) * k > s.top) continue; best = Math.min(best, Math.abs(a.x + (b.x - a.x) * k - s.x) - s.r); }
    return best;
  }

  update(camera: PerspectiveCamera, pixelScale: number) {
    const p = camera.position, q = camera.quaternion;
    const key = [p.x, p.y, p.z].map((v) => v.toFixed(2)).join() + [q.x, q.y, q.z, q.w].map((v) => v.toFixed(5)).join() + pixelScale.toFixed(0);
    if (key === this.lastKey) return;
    this.lastKey = key;
    for (const s of this.all) s.update(camera, pixelScale);
    void this.near;
  }
}
