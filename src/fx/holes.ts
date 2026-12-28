import { Mesh, MeshStandardNodeMaterial, PlaneGeometry, Quaternion, Raycaster, Vector3, type Group, type Texture } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';

const { texture, uv, float, vec2, vec3, mix, smoothstep, length, positionLocal, normalLocal } = tsl;
const COUNT = 48, FWD = new Vector3(0, 0, 1);
const ray = new Raycaster(), _d = new Vector3(), _q = new Quaternion(), _w = new Quaternion();

/** Bullet holes in sheet metal: a dark hole, bent bare steel round it, and flaked paint. They move with the truck they are in. */
export class Holes {
  private pool: Mesh[] = []; private next = 0;
  constructor(noise: Texture) {
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false }), p = uv().sub(0.5).mul(2), r = length(p).add(texture(noise, uv().mul(0.35)).x.sub(0.5).mul(1.1));
    const hole = smoothstep(0.31, 0.26, r.mul(0.35).add(length(p).mul(0.65))), steel = smoothstep(0.52, 0.42, r);
    m.colorNode = mix(mix(vec3(0.09, 0.05, 0.03), vec3(0.2, 0.185, 0.17), steel), vec3(0.004), hole);
    m.metalnessNode = steel.mul(hole.oneMinus()).mul(0.85); m.roughnessNode = mix(float(0.85), float(0.35), steel); m.opacityNode = smoothstep(0.98, 0.8, r).mul(mix(float(0.75), float(1), steel));
    m.positionNode = positionLocal.add(normalLocal.mul(0.004)); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    void vec2;
    const g = new PlaneGeometry(1, 1);
    for (let i = 0; i < COUNT; i++) { const h = new Mesh(g, m); h.renderOrder = 1; h.receiveShadow = true; this.pool.push(h); }
  }
  /** Finds where the bullet meets the drawn metal. Returns false if it goes through a gap. */
  add(chassis: Group, skins: Mesh[], p: Vector3, dir: Vector3): boolean {
    chassis.updateWorldMatrix(true, true);
    ray.set(_d.copy(p).addScaledVector(dir, -1.2), dir); ray.far = 3;
    const hit = ray.intersectObjects(skins, false)[0]; if (!hit?.face) return false;
    const h = this.pool[this.next]; this.next = (this.next + 1) % COUNT;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld); if (n.dot(dir) > 0) n.negate();
    chassis.add(h); h.position.copy(chassis.worldToLocal(hit.point.clone())); chassis.getWorldQuaternion(_w);
    h.quaternion.copy(_w.invert()).multiply(_q.setFromUnitVectors(FWD, n)); h.rotateZ(Math.random() * 6.28); h.scale.setScalar(0.045 + Math.random() * 0.02); return true;
  }
  /** A hole in something that never moves. `n` points out of its face. */
  mark(root: Group, p: Vector3, n: Vector3) { const h = this.pool[this.next]; this.next = (this.next + 1) % COUNT; root.add(h); h.position.copy(p); h.quaternion.setFromUnitVectors(FWD, n); h.rotateZ(Math.random() * 6.28); h.scale.setScalar(0.05 + Math.random() * 0.03); }
  reset() { for (const h of this.pool) h.removeFromParent(); this.next = 0; }
}
