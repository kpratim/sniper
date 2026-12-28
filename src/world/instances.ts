import { Frustum, InstancedMesh, Matrix4, Object3D, Quaternion, Sphere, Vector3, type BufferGeometry, type Material, type PerspectiveCamera } from 'three/webgpu';

export interface LodSub { geometry: BufferGeometry; material: Material; castShadow?: boolean }
export interface LodLevel { subs: LodSub[]; /** used while the projected height in pixels is at least this */ minPixels: number }

const _m = new Matrix4(), _f = new Frustum(), _s = new Sphere(), _v = new Vector3(), _q = new Quaternion(), _up = new Vector3(0, 1, 0), _p = new Vector3(), _sc = new Vector3();

/** Static instances sorted into LOD buckets by on-screen size, so zooming the scope raises detail. */
export class LodInstances extends Object3D {
  private matrices: Float32Array;
  private centres: Float32Array; // x, y, z, radius
  private placed = 0;
  private meshes: InstancedMesh[][];
  private counts: number[];
  private levels: LodLevel[];
  private capacity: number;

  constructor(levels: LodLevel[], capacity: number, readonly height: number, private shadowRange = 160) {
    super();
    this.levels = levels;
    this.capacity = capacity;
    this.matrices = new Float32Array(capacity * 16);
    this.centres = new Float32Array(capacity * 4);
    this.counts = levels.map(() => 0);
    this.meshes = levels.map((l) => l.subs.map((s, i) => {
      const m = new InstancedMesh(s.geometry, s.material, capacity);
      if (i > 0) m.instanceMatrix = (l as any)._shared;
      else (l as any)._shared = m.instanceMatrix;
      m.frustumCulled = false;
      m.castShadow = s.castShadow ?? true;
      m.receiveShadow = true;
      m.count = 0;
      this.add(m);
      return m;
    }));
  }

  place(x: number, y: number, z: number, scale: number | [number, number, number], yaw: number, tilt?: Quaternion) {
    if (this.placed >= this.capacity) return;
    _q.setFromAxisAngle(_up, yaw);
    if (tilt) _q.premultiply(tilt);
    const s = typeof scale === 'number' ? _sc.set(scale, scale, scale) : _sc.set(...scale);
    _m.compose(_p.set(x, y, z), _q, s);
    this.matrices.set(_m.elements, this.placed * 16);
    const h = this.height * Math.max(s.x, s.y, s.z);
    this.centres.set([x, y + (this.height * s.y) / 2, z, h * 0.75], this.placed * 4);
    this.placed++;
  }

  /** pixelScale = viewport height / (2 tan(fov/2)). */
  update(camera: PerspectiveCamera, pixelScale: number) {
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.counts.fill(0);
    const c = this.centres;
    for (let i = 0; i < this.placed; i++) {
      const o = i * 4;
      _s.center.set(c[o], c[o + 1], c[o + 2]);
      _s.radius = c[o + 3];
      const d = _v.copy(_s.center).sub(camera.position).length();
      // Off-screen casters near the camera still throw long shadows into view.
      if (!_f.intersectsSphere(_s)) { _s.radius = c[o + 3] * 5 + (d < this.shadowRange ? 12 : 0); if (!_f.intersectsSphere(_s)) continue; }
      const px = (c[o + 3] / 0.75) * pixelScale / Math.max(d, 0.1);
      let l = 0;
      while (l < this.levels.length && px < this.levels[l].minPixels) l++;
      if (l === this.levels.length) continue;
      const a = this.meshes[l][0].instanceMatrix.array as Float32Array;
      a.set(this.matrices.subarray(i * 16, i * 16 + 16), this.counts[l]++ * 16);
    }
    this.meshes.forEach((subs, l) => subs.forEach((m, i) => {
      m.count = this.counts[l];
      m.visible = m.count > 0;
      if (i === 0 && m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; }
    }));
  }
}
