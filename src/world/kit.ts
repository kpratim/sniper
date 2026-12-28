// Puts together everything people built out of simple parts, and merges it into one mesh per surface.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DataTexture, Euler, Group, LinearFilter, Matrix4, Mesh, Quaternion, RGBAFormat, SphereGeometry, Vector3 } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Surfaces } from '../materials/buildMaterial.ts';
import { inside, type Block } from '../maps/layout.ts';

export type RGB = [number, number, number];
export type Mat = keyof Surfaces;
const _q = new Quaternion(), _p = new Vector3(), _s = new Vector3(1, 1, 1), _a = new Vector3(), _b = new Vector3(), UP = new Vector3(0, 1, 0);

export class Kit {
  private parts = new Map<Mat, BufferGeometry[]>(); private frame = new Matrix4();

  /** Following parts are placed relative to this point and turn. */
  at(x = 0, y = 0, z = 0, yaw = 0) { this.frame.makeRotationY(yaw).setPosition(x, y, z); return this; }
  /** Adds any shape. `uv` must be in metres; `dim` is the size of the face it lies on. */
  add(mat: Mat, g: BufferGeometry, color: RGB, m?: Matrix4, dim?: [number, number]) {
    const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(color, i * 3); g.setAttribute('color', new BufferAttribute(c, 3));
    if (!g.attributes.dim) { const d = new Float32Array(n * 2); for (let i = 0; i < n; i++) d.set(dim ?? [100, 100], i * 2); g.setAttribute('dim', new BufferAttribute(d, 2)); }
    if (m) g.applyMatrix4(m); g.applyMatrix4(this.frame); const list = this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)!; list.push(g); return this;
  }
  private place(x: number, y: number, z: number, turn?: [number, number, number]) { return new Matrix4().compose(_p.set(x, y, z), turn ? _q.setFromEuler(new Euler(...turn)) : _q.identity(), _s); }

  /** Box standing at `y`, with its middle at `x`, `z`. */
  box(mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, color: RGB, turn?: [number, number, number]) {
    const g = new BoxGeometry(w, h, d), uv = g.attributes.uv, dim = new Float32Array(48), faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    faces.forEach(([a, b], f) => { for (let i = f * 4; i < f * 4 + 4; i++) { uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); dim.set([a, b], i * 2); } }); g.setAttribute('dim', new BufferAttribute(dim, 2));
    return this.add(mat, g, color, this.place(x, y + h / 2, z, turn));
  }
  /** Round bar or drum standing at `y`; `axis` lays it along x or z, with `y` then its middle. */
  rod(mat: Mat, x: number, y: number, z: number, r: number, h: number, color: RGB, o: { axis?: 'x' | 'y' | 'z'; seg?: number; top?: number } = {}) {
    const g = new CylinderGeometry(o.top ?? r, r, h, o.seg ?? 14), uv = g.attributes.uv, side = 6.283 * r; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * side, uv.getY(i) * h);
    const axis = o.axis ?? 'y'; return this.add(mat, g, color, this.place(x, axis === 'y' ? y + h / 2 : y, z, axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : undefined), [side, h]);
  }
  /** Straight bar between two points. */
  bar(mat: Mat, a: RGB, b: RGB, r: number, color: RGB, seg = 5) {
    _a.set(...a); _b.set(...b).sub(_a); const l = _b.length(), g = new CylinderGeometry(r, r, l, seg, 1, true), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6.283 * r, uv.getY(i) * l + 1);
    return this.add(mat, g, color, new Matrix4().compose(_p.copy(_a).addScaledVector(_b, 0.5), _q.setFromUnitVectors(UP, _b.divideScalar(l)), _s));
  }
  ball(mat: Mat, x: number, y: number, z: number, r: RGB, color: RGB, o: { turn?: number; square?: number; seg?: number } = {}) {
    const seg = o.seg ?? 10, g = new SphereGeometry(1, seg, Math.ceil(seg * 0.7)), p = g.attributes.position, k = o.square ?? 1; g.deleteAttribute('uv'); const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const f = (v: number) => Math.sign(v) * Math.abs(v) ** k; p.setXYZ(i, f(p.getX(i)) * r[0], f(p.getY(i)) * r[1], f(p.getZ(i)) * r[2]); uv.set([p.getX(i) + 50, p.getY(i) + 50], i * 2); }
    g.setAttribute('uv', new BufferAttribute(uv, 2)); g.computeVertexNormals(); return this.add(mat, g, color, this.place(x, y, z, [0, o.turn ?? 0, 0]));
  }
  /** Outline drawn in the x-y plane, pulled out along z. */
  prism(mat: Mat, x: number, y: number, z: number, outline: [number, number][], length: number, color: RGB, yaw = 0) {
    const pos: number[] = [], uv: number[] = [], n = outline.length, h = length / 2; let u = 0;
    outline.forEach(([ax, ay], i) => { const [bx, by] = outline[(i + 1) % n], l = Math.hypot(bx - ax, by - ay); pos.push(ax, ay, h, ax, ay, -h, bx, by, -h, ax, ay, h, bx, by, -h, bx, by, h); uv.push(0, u, length, u, length, u + l, 0, u, length, u + l, 0, u + l); u += l; });
    for (const s of [1, -1]) for (let i = 1; i < n - 1; i++) { const t = s > 0 ? [0, i + 1, i] : [0, i, i + 1]; for (const k of t) { pos.push(outline[k][0], outline[k][1], h * s); uv.push(outline[k][0] + 5, outline[k][1]); } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i)); return this.add(mat, g, color, this.place(x, y, z, [0, yaw, 0]));
  }
  /** Posts with `rails` bars between them, along a line of points. `gap` leaves out some stretches. */
  railing(points: RGB[], color: RGB, o: { h?: number; rails?: number; step?: number; r?: number } = {}) {
    const { h = 1.05, rails = 3, step = 1.6, r = 0.022 } = o;
    for (let i = 0; i < points.length - 1; i++) { const a = points[i], b = points[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / step)), at = (t: number, y: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t]; for (let k = 0; k <= n; k++) if (k < n || i === points.length - 2) this.bar('paint', at(k / n, 0), at(k / n, h), r * 1.2, color, 4); for (let k = 1; k <= rails; k++) this.bar('paint', at(0, (h * k) / rails), at(1, (h * k) / rails), r, color, 4); }
    return this;
  }
  build(s: Surfaces, shadow = true): Group {
    const root = new Group(); for (const [mat, list] of this.parts) { const mesh = new Mesh(mergeGeometries(list), s[mat]); list.forEach((g) => g.dispose()); mesh.castShadow = shadow && mat !== 'lamp'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; root.add(mesh); }
    this.parts.clear(); return root;
  }
}

/** Shade that things cast on the floor right around them, looked up by the floor material. */
export function contactMap(blocks: Block[], level: (x: number, z: number) => number, [x0, z0, w, d]: [number, number, number, number], nx = 512, nz = 256): DataTexture {
  const data = new Uint8Array(nx * nz * 4).fill(255), shade = new Float32Array(nx * nz).fill(1);
  for (const b of blocks) {
    const reach = Math.min(2.4, 0.5 + b.h * 0.5), R = Math.hypot(b.w, b.d) / 2 + reach, c = Math.cos(b.yaw ?? 0), n = Math.sin(b.yaw ?? 0);
    for (let j = Math.max(0, Math.floor(((b.z - R - z0) / d) * nz)); j < Math.min(nz, ((b.z + R - z0) / d) * nz); j++) for (let i = Math.max(0, Math.floor(((b.x - R - x0) / w) * nx)); i < Math.min(nx, ((b.x + R - x0) / w) * nx); i++) {
      const x = x0 + ((i + 0.5) / nx) * w, z = z0 + ((j + 0.5) / nz) * d; if (b.y > level(x, z) + 0.4 || b.y + b.h < level(x, z) + 0.05) continue;
      const dx = x - b.x, dz = z - b.z, out = Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - b.w / 2), Math.max(0, Math.abs(dx * n + dz * c) - b.d / 2)); shade[j * nx + i] *= inside(b, x, z) ? 0.3 : 1 - 0.62 * Math.exp((-out / reach) * 3.2);
    }
  }
  shade.forEach((v, i) => data.fill(Math.round(v * 255), i * 4, i * 4 + 3)); const t = new DataTexture(data, nx, nz, RGBAFormat); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t;
}
