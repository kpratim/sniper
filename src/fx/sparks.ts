import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import { heightAt } from '../world/heightfield.ts';

const { vec3 } = tsl, COUNT = 160, R = (a: number, b: number) => a + Math.random() * (b - a);
const FWD = new Vector3(0, 0, 1), _m = new Matrix4(), _q = new Quaternion(), _a = new Vector3(), _s = new Vector3();
interface Spark { p: Vector3; v: Vector3; age: number; life: number; r: number }

/** Glowing bits of steel thrown off by a bullet: thin streaks as long as the way they travel in one film frame. */
export class Sparks {
  readonly mesh: InstancedMesh; private list: Spark[] = [];
  constructor() {
    const m = new MeshBasicNodeMaterial(); m.colorNode = vec3(9, 3.6, 0.9); m.fog = false;
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), m, COUNT); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  burst(p: Vector3, dir: Vector3, n = 22) {
    for (let i = 0; i < n; i++) { if (this.list.length >= COUNT) this.list.shift(); const s = R(2, 13); this.list.push({ p: p.clone().addScaledVector(dir, -0.03), v: new Vector3(-dir.x * s * R(0.2, 1) + R(-0.6, 0.6) * s, R(-0.25, 0.75) * s, -dir.z * s * R(0.2, 1) + R(-0.4, 0.4) * s), age: 0, life: R(0.08, 0.5), r: R(0.0018, 0.0042) }); }
  }
  reset() { this.list = []; this.mesh.count = 0; this.mesh.visible = false; }
  update(dt: number, scoped: boolean) {
    let n = 0; const w = scoped ? 3.2 : 1;
    this.list = this.list.filter((d) => {
      d.age += dt; if (d.age > d.life) return false;
      d.v.y -= 9.81 * dt; d.v.multiplyScalar(Math.exp(-1.6 * dt)); d.p.addScaledVector(d.v, dt);
      const g = heightAt(d.p.x, d.p.z, d.p.y); if (d.p.y < g) { d.p.y = g; d.v.y = Math.abs(d.v.y) * 0.4; d.v.x *= 0.6; d.v.z *= 0.6; }
      const s = d.v.length(), k = d.r * w * (1 - d.age / d.life) ** 0.5; this.mesh.setMatrixAt(n++, _m.compose(d.p, _q.setFromUnitVectors(FWD, _a.copy(d.v).divideScalar(s || 1)), _s.set(k, k, Math.max(k, s * 0.018)))); return true;
    });
    this.mesh.count = n; this.mesh.visible = n > 0; if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
