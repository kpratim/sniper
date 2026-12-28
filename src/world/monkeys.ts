// How the howler monkeys sit, hang, leap and fall. Each follows its `Monkey`.
import { Group, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three/webgpu';
import { lerp } from '../core/math.ts';
import { type Monkey, type Troop } from '../game/monkeys.ts';
import { Puppet, type Zoo } from '../models/puppet.ts';
import { tierOf } from './animals.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), _m = new Matrix4(), ZERO = V(), _q = new Quaternion(), X = V(1, 0, 0);
interface Limb { top: number; mid: number; end: number }
export class MonkeyView {
  warming = false; readonly root = new Group(); private all: Puppet[]; private limbs: { arm: Limb; leg: Limb }[];
  constructor(private troop: Troop, zoo: Zoo) {
    this.all = troop.all.map(() => { const p = new Puppet(zoo.howler, 1.4); p.root.matrixAutoUpdate = false; this.root.add(p.root); return p; }); const p = this.all[0]; this.limbs = ['L', 'R'].map((s) => ({ arm: { top: p.id(`arm${s}`), mid: p.id(`fore${s}`), end: p.id(`hand${s}`) }, leg: { top: p.id(`thigh${s}`), mid: p.id(`shin${s}`), end: p.id(`foot${s}`) } })); this.update(0);
  }
  warm(on: boolean) { this.warming = on; for (const p of this.all) p.show(on ? -1 : 2); }

  /** Two bones to `to`, bending toward `way`. The hand or foot turns with the lower bone, and by `wrist` more. */
  private limb(p: Puppet, l: Limb, to: Vector3, way: Vector3, wrist: number) {
    const { P, Q, J } = p, a = J[l.top].distanceTo(J[l.mid]), b = J[l.mid].distanceTo(J[l.end]), u = to.clone().sub(P[l.top]), D = Math.min(u.length(), (a + b) * 0.995); u.normalize(); const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(Math.max(0, a * a - x * x)), w = way.clone().addScaledVector(u, -way.dot(u)).normalize();
    P[l.mid].copy(P[l.top]).addScaledVector(u, x).addScaledVector(w, h); P[l.end].copy(P[l.top]).addScaledVector(u, D); Q[l.top].setFromUnitVectors(J[l.mid].clone().sub(J[l.top]).normalize(), P[l.mid].clone().sub(P[l.top]).normalize()); Q[l.mid].setFromUnitVectors(J[l.end].clone().sub(J[l.mid]).normalize(), P[l.end].clone().sub(P[l.mid]).normalize()); Q[l.end].copy(Q[l.mid]).multiply(_q.setFromAxisAngle(X, wrist));
  }
  private pose(m: Monkey, t: number) {
    const p = this.all[m.id], i = m.id, sway = Math.sin(t * 1.1 + i * 2.1), limp = m.mood === 'fall' || m.mood === 'dead' ? 1 : 0, leap = m.mood === 'leap' ? Math.sin(Math.PI * Math.min(1, m.t / m.span)) : 0, h = m.hang * (1 - leap), sit = (1 - m.hang) * (1 - leap) * (1 - limp), howl = Math.max(0, Math.sin(t * 0.7 + i * 1.7)) ** 3 * (1 - limp), look = limp ? 0.5 : Math.sin(t * 0.43 + i * 3.3) * 0.7;
    p.root.matrix.makeRotationY(m.yaw).setPosition(m.p.x, m.p.y, m.p.z).multiply(_m.makeRotationX(m.turn)).multiply(_m.makeScale(m.size, m.size, m.size)); p.root.matrixWorldNeedsUpdate = true;
    const bend = sit * 0.2 + leap * 0.15; p.turn('hips', 0); p.turn('spine', bend + 0.012 * sway); p.turn('torso', bend * 0.8 - howl * 0.1, look * 0.12); p.turn('collar', bend * 0.2 - howl * 0.25 + limp * 0.3, look * 0.25); p.turn('head', -bend * 1.6 - howl * 0.4 + limp * 0.35 + 0.05, look * 0.6, look * 0.08); p.turn('jaw', howl * 0.42 + limp * 0.15);
    for (let k = 0; k < 8; k++) p.turn(`tail${k}`, k ? -lerp(0.16, 0.36, h) * (limp ? 0.2 : 1) - 0.03 * sway : lerp(-0.75, 0.25, h) + leap * 0.5, 0.05 * Math.sin(t * 0.8 + k * 0.5 + i)); p.spine(ZERO);
    for (const [k, s] of [1, -1].entries()) {
      const L = this.limbs[k], grip = m.hang > 0.5 ? V(0.03, 1.0 / m.size, 0) : V(s * 0.14, -0.2, 0.22), rest = V(s * 0.13, -0.17 + 0.008 * sway, 0.2), up = s > 0 ? grip : V(-0.2, -0.02 + 0.05 * sway, 0.1), fly = V(s * 0.17, 0.62, 0.5), loose = V(s * (0.36 + 0.08 * Math.sin(t * 7 + s) * (m.mood === 'fall' ? 1 : 0)), 0.42 + 0.1 * Math.sin(t * 6 + i) * (m.mood === 'fall' ? 1 : 0), 0.16);
      this.limb(p, L.arm, limp ? loose : rest.lerp(up, h).lerp(fly, leap), V(s * 0.7, -0.3, -0.7), sit * -0.9 - (h > 0.5 && s > 0 ? 0.5 : 0));
      const foot = limp ? V(s * 0.2, -0.4 + 0.06 * Math.sin(t * 8 + s) * (m.mood === 'fall' ? 1 : 0), 0.1) : V(s * 0.12, -0.18, 0.11).lerp(V(s * 0.12, -0.4 - 0.05 * sway * s, 0.14), h).lerp(V(s * 0.12, -0.3, -0.42), leap); this.limb(p, L.leg, foot, V(s * 0.45, 0.4, 1), sit * 0.75 + leap * 0.8 + h * 0.5);
    }
    p.write(); const at = p.id('head'), f = V(0, 0.52, 0.12).sub(p.J[at]).applyQuaternion(p.Q[at]).add(p.P[at]).applyMatrix4(p.root.matrix); m.face = { x: f.x, y: f.y, z: f.z };
  }
  update(t: number, cam?: PerspectiveCamera) { for (const m of this.troop.all) { if (cam && !this.warming) this.all[m.id].show(tierOf(cam, m.p)); this.pose(m, t); } }
}
