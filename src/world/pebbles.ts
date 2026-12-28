import { Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, Vector3, type Texture } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import { fbm, noise2 } from '../core/math.ts';
import { staticVelocity } from '../lighting/atmosphere.ts';
import { heightAt } from './heightfield.ts';

const CELL = 0.17, R = 13, MAX = 17000;
const hash = (x: number, z: number, k: number) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Loose stones around the player, generated on a fixed grid so they stay put as the field moves. */
export class Pebbles {
  readonly mesh = new Group();
  private large: InstancedMesh; private small: InstancedMesh;
  private cx = Infinity;
  private cz = Infinity;

  constructor(noise: Texture) {
    const v = new Vector3();
    const stone = (detail: number) => {
    const g = new IcosahedronGeometry(1, detail), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.32 * noise2(v.x * 1.7 + 3, v.y * 1.7 + v.z * 2.1); p.setXYZ(i, v.x * n, v.y * n * 0.5, v.z * n * 0.85); }
    g.computeVertexNormals(); return g;
    };
    const m = new MeshStandardNodeMaterial({ roughness: 0.95 });
    const { vec3, mix, texture, positionWorld, positionGeometry, hash: rnd, instanceIndex, floor, mrt, smoothstep } = tsl;
    void instanceIndex; void rnd;
    const id = texture(noise, floor(positionWorld.xz.mul(4)).mul(0.137));
    const col = mix(vec3(0.1, 0.068, 0.046), vec3(0.3, 0.205, 0.135), id.x);
    m.colorNode = mix(col, vec3(0.46, 0.38, 0.3), smoothstep(0.78, 0.84, id.y)).mul(positionGeometry.y.mul(0.35).add(0.85));
    (m as any).mrtNode = mrt({ velocity: staticVelocity });
    // Only stones big enough to throw a readable shadow pay for one.
    this.large = new InstancedMesh(stone(1), m, 4000); this.small = new InstancedMesh(stone(0), m, MAX);
    this.large.castShadow = true;
    for (const q of [this.large, this.small]) { q.frustumCulled = false; q.receiveShadow = true; this.mesh.add(q); }
  }

  update(x: number, z: number) {
    if (Math.hypot(x - this.cx, z - this.cz) < 2.2) return;
    this.cx = x; this.cz = z;
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), s = new Vector3(), p = new Vector3();
    let n = 0, b = 0;
    const i0 = Math.floor((x - R) / CELL), j0 = Math.floor((z - R) / CELL), k = Math.ceil((2 * R) / CELL);
    for (let j = j0; j < j0 + k; j++) for (let i = i0; i < i0 + k; i++) {
      if (n >= MAX) break;
      const px = (i + hash(i, j, 1)) * CELL, pz = (j + hash(i, j, 2)) * CELL, d = Math.hypot(px - x, pz - z);
      if (d > R || hash(i, j, 3) > 0.72 + fbm(px * 0.4, pz * 0.4, 2) * 0.7) continue;
      const size = (0.009 + hash(i, j, 4) ** 4 * 0.05) * Math.min(1, (R - d) / 3);
      q.setFromAxisAngle(up, hash(i, j, 5) * 6.283);
      m.compose(p.set(px, heightAt(px, pz) + size * 0.15, pz), q, s.set(size * (0.8 + hash(i, j, 6) * 0.6), size, size));
      if (size > 0.021 && b < 4000) m.toArray(this.large.instanceMatrix.array as Float32Array, b++ * 16);
      else m.toArray(this.small.instanceMatrix.array as Float32Array, n++ * 16);
    }
    this.large.count = b; this.small.count = n;
    this.large.instanceMatrix.needsUpdate = this.small.instanceMatrix.needsUpdate = true;
  }
}
