// The laser under Wren's rifle: its housing, and the beam as seen from outside the scope. The dot in the scope is drawn by the interface.
import { AdditiveBlending, BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Quaternion, Vector3, type PerspectiveCamera } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import { atmos } from '../lighting/atmosphere.ts';

/** Where the beam leaves the rifle, in the rifle's own frame, and how far it can be seen. */
const FROM = new Vector3(0.034, 0.052, 0.5), LONG = 90, UP = new Vector3(0, 1, 0), _a = new Vector3(), _b = new Vector3(), _q = new Quaternion();
export class Laser {
  readonly beam: Mesh;
  constructor(private gun: Group) {
    const box = new MeshStandardNodeMaterial(); box.colorNode = tsl.vec3(0.02, 0.021, 0.02); box.roughnessNode = tsl.float(0.55); const b = new Mesh(new BoxGeometry(0.034, 0.03, 0.095), box); b.position.copy(FROM); b.position.z -= 0.05; b.castShadow = true; gun.add(b);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), { vec3, uv, smoothstep, sin, positionWorld, vec4 } = tsl, along = uv().y;
    // Mist drifting through the beam makes it glow in patches.
    const mist = sin(positionWorld.z.mul(0.9).add(atmos.uTime.mul(0.7))).mul(sin(positionWorld.z.mul(0.37).sub(atmos.uTime.mul(0.4)))).mul(0.3).add(0.75); m.colorNode = vec3(6, 0.02, 0.03).mul(mist).mul(smoothstep(1, 0.05, along).mul(0.85).add(0.06)); m.fog = false; (m as any).mrtNode = tsl.mrt({ velocity: vec4(0, 0, 0, 0) });
    this.beam = new Mesh(new CylinderGeometry(1, 1, 1, 6, 24, true).translate(0, 0.5, 0), m); this.beam.frustumCulled = false; this.beam.renderOrder = 7; this.beam.visible = false;
  }
  /** `on`: the rifle is pointed ahead. */
  update(on: boolean, camera: PerspectiveCamera) {
    this.beam.visible = on && camera.near < 10; if (!this.beam.visible) return; this.gun.updateWorldMatrix(true, false); this.gun.localToWorld(_a.copy(FROM)); this.gun.localToWorld(_b.copy(FROM).setZ(FROM.z + 1)).sub(_a).normalize();
    const w = Math.max(0.0016, 1.1 * ((2 * Math.tan((camera.fov * Math.PI) / 360)) / 1080) * 4); this.beam.position.copy(_a); this.beam.quaternion.copy(_q.setFromUnitVectors(UP, _b)); this.beam.scale.set(w, LONG, w);
  }
}
