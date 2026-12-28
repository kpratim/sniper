// Fuel drums on the maps without trucks: drawn apart from everything else, so that they can burst.
import { CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial, PlaneGeometry, Quaternion, Vector3, type Texture } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tsl } from '../core/tsl.ts';
import { rng } from '../core/math.ts';
import { BURST, PALLET, ROUND, fly, type Torn } from '../game/drums.ts';
import { segBox } from '../game/hits.ts';
import { inside, type Block } from '../maps/layout.ts';
import type { Site } from '../maps/site.ts';
import type { Surfaces } from '../materials/buildMaterial.ts';
import { Kit } from './kit.ts';
import { drum, pallet, type Barrel } from './looks.ts';

const R = (a: number, b: number) => a + Math.random() * (b - a), UP = new Vector3(0, 1, 0);
const _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(), _u = new Vector3(), _p = new Vector3();

/** Drums that burst together. `x`, `y`, `z` is their middle, `out` a point beside them that the blast spreads from. */
export interface Stack { block: Block; barrels: (Barrel & { at: Vector3 })[]; x: number; y: number; z: number; out: Vector3; power: number; /** Under a roof. */ covered: boolean; gone: boolean; body: Group; /** What is left on the ground: burn mark and charred pallet. */ burn: Group | null }

/** A drum split open at the top and buckled, 1 m high, standing round its middle. */
function tornShape() {
  const g = new CylinderGeometry(ROUND, ROUND, 1, 20, 7, true), p = g.attributes.position, r = rng(31), jag = Array.from({ length: 20 }, () => r()), dent = Array.from({ length: 20 }, () => r());
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.round(((Math.atan2(z, x) / 6.2832) * 20 + 20)) % 20, t = y + 0.5, open = Math.max(0, (t - 0.68) / 0.32), belt = 0.09 * Math.sin(t * 9 + k * 0.7) * dent[k];
    const s = 1 + open * open * (0.05 + 0.4 * jag[k]) - belt - 0.22 * dent[(k + 7) % 20] * Math.sin(t * 3.1); p.setXYZ(i, x * s, y - open * 0.42 * jag[(k + 3) % 20], z * s);
  }
  g.computeVertexNormals(); const floor = new CylinderGeometry(ROUND * 0.98, ROUND * 0.98, 0.02, 20).translate(0, -0.47, 0); return mergeGeometries([g, floor])!;
}

export class Drums {
  readonly root = new Group(); readonly stacks: Stack[] = [];
  private torn: InstancedMesh; private bits: Torn[] = [];

  constructor(barrels: Barrel[], surfaces: Surfaces, noise: Texture, private site: Site) {
    const groups: Barrel[][] = [];
    // All drums of a pallet go up at once; on a shelf, each pair for itself.
    for (const b of barrels) { const last = groups[groups.length - 1]; if (last && last[0].block === b.block && (b.block.look === 'drums' || last.length < 2)) last.push(b); else groups.push([b]); }
    const { texture, uv, vec3, mix, float, positionLocal, smoothstep, length } = tsl;
    const soot = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false }), n = texture(noise, uv().mul(0.7)); soot.colorNode = vec3(0.012, 0.011, 0.01); soot.roughnessNode = float(1); soot.metalnessNode = float(0);
    soot.opacityNode = smoothstep(1, 0.25, length(uv().sub(0.5).mul(2)).add(n.x.sub(0.5).mul(0.9))).mul(0.96); soot.polygonOffset = true; soot.polygonOffsetFactor = -2; soot.polygonOffsetUnits = -4;
    const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (const list of groups) {
      const { block } = list[0], c = Math.cos(block.yaw ?? 0), s = Math.sin(block.yaw ?? 0), k = new Kit().at(block.x, block.y, block.z, block.yaw ?? 0), rack = block.look !== 'drums';
      if (!rack) pallet(k, block.w, block.d);
      const at = list.map((b) => { drum(k, b.x, b.y, b.z, b.h, b.color); return { ...b, at: new Vector3(block.x + b.x * c + b.z * s, block.y + b.y + b.h / 2, block.z - b.x * s + b.z * c) }; });
      const mid = at.reduce((v, b) => v.add(b.at), new Vector3()).divideScalar(at.length), body = k.build(surfaces); this.root.add(body);
      let burn: Group | null = null;
      if (!rack) { pallet(k, block.w, block.d, [0.02, 0.016, 0.013]); burn = k.build(surfaces); const spot = new Mesh(flat, soot); spot.position.set(mid.x, block.y + 0.012, mid.z); spot.rotation.y = mid.x; spot.scale.setScalar(6); spot.renderOrder = 1; spot.receiveShadow = true; burn.add(spot); burn.visible = false; this.root.add(burn); }
      const out = rack ? new Vector3(mid.x, mid.y, block.z + block.d / 2 + 0.25) : new Vector3(mid.x, block.y + 0.8, mid.z);
      this.stacks.push({ block, barrels: at, x: mid.x, y: mid.y, z: mid.z, out, power: rack ? BURST.rack : BURST.pallet, covered: site.map.blocks.some((b) => b.look === 'roof' && inside(b, mid.x, mid.z)), gone: false, body, burn });
    }
    const m = new MeshStandardNodeMaterial({ side: DoubleSide }), spots = texture(noise, positionLocal.xy.mul(3.1).add(positionLocal.z.mul(2.3))); m.colorNode = mix(vec3(0.011, 0.01, 0.0095), vec3(0.05, 0.026, 0.015), smoothstep(0.35, 0.85, spots.x.mul(0.6).add(spots.y.mul(0.4)))); m.roughnessNode = float(0.85); m.metalnessNode = float(0.15);
    this.torn = new InstancedMesh(tornShape(), m, Math.max(1, barrels.length)); this.torn.castShadow = this.torn.receiveShadow = true; this.torn.frustumCulled = false; this.torn.count = 0; this.torn.visible = false; this.root.add(this.torn);
  }

  /** The drums a bullet meets that struck `block` at `p`, flying along `dir`. */
  struck(block: Block, p: Vector3, dir: Vector3): Stack | null {
    const near = this.stacks.filter((s) => s.block === block && !s.gone); if (block.look === 'drums') return near[0] ?? null;
    const a = _p.copy(p).addScaledVector(dir, -0.3), b = _u.copy(p).addScaledVector(dir, 2); let best: Stack | null = null, top = 2;
    for (const s of near) for (const { at, h } of s.barrels) { const r = h * ROUND, t = segBox(a, b, [at.x - r, at.y - h / 2, at.z - r], [at.x + r, at.y + h / 2, at.z + r]); if (t >= 0 && t < top) { top = t; best = s; } }
    return best;
  }
  /** Others close enough to go up as well. */
  beside(s: Stack) { return this.stacks.filter((o) => o !== s && !o.gone && Math.hypot(o.x - s.x, o.y - s.y, o.z - s.z) < BURST.chain); }

  /** Takes the drums away, along with the cover they gave, and throws them about. */
  burst(s: Stack) {
    if (s.gone) return; s.gone = true; s.body.visible = false; if (s.burn) s.burn.visible = true; if (s.block.look === 'drums') this.site.flatten(s.block, PALLET);
    s.barrels.forEach(({ at, h }) => {
      const a = Math.atan2(at.z - s.z, at.x - s.x) + R(-0.7, 0.7), v = R(0.6, 2);
      this.bits.push({ p: { x: at.x, y: at.y + 0.1, z: at.z }, v: { x: Math.cos(a) * v, y: R(3.5, s.covered ? 7.5 : 9.5), z: Math.sin(a) * v + (s.block.look === 'rack' ? 2.4 : 0) }, up: { x: 0, y: 1, z: 0 }, spin: { x: R(-7, 7), y: 0, z: R(-7, 7) }, h, rest: false });
    });
    this.draw();
  }
  private ground = (x: number, z: number, y: number) => (this.site.hard(x, z) === 'water' ? -6 : this.site.height(x, z, y));
  update(dt: number) { if (dt <= 0 || !this.bits.some((b) => !b.rest)) return; const n = Math.ceil(dt * 120); for (const b of this.bits) for (let i = 0; i < n; i++) fly(b, dt / n, this.ground); this.draw(); }
  private draw() {
    this.bits.forEach((b, i) => this.torn.setMatrixAt(i, _m.compose(_p.copy(b.p as Vector3), _q.setFromUnitVectors(UP, _u.copy(b.up as Vector3)), _s.setScalar(b.h))));
    this.torn.count = this.bits.length; this.torn.visible = this.bits.length > 0; this.torn.instanceMatrix.needsUpdate = true;
  }
  /** Everything stands again. */
  reset() { this.bits = []; this.draw(); this.site.mend(); for (const s of this.stacks) { s.gone = false; s.body.visible = true; if (s.burn) s.burn.visible = false; } }
  /** Shows a torn drum and its burn mark at `p`, so that both are ready to draw before play. */
  warm(p: Vector3) { const s = this.stacks.find((o) => o.burn); if (s) s.burn!.visible = true; this.bits = [{ p: { x: p.x, y: p.y, z: p.z }, v: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, spin: { x: 0, y: 0, z: 0 }, h: 1, rest: true }]; this.draw(); }
}
