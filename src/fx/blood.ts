import { DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardNodeMaterial, PlaneGeometry, Quaternion, Vector3, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import { heightAt } from '../world/heightfield.ts';
import { surfaceAt } from '../world/terrain.ts';
import type { Particles } from './particles.ts';

const { attribute, texture, positionGeometry, positionLocal, cameraPosition, vec2, vec3, vec4, float, mix, smoothstep, normalize, length, clamp } = tsl;
const R = (a: number, b: number) => a + Math.random() * (b - a);
/** How much blood there is: 1 is restrained, 1.7 heavy. Scales spray, drips, soaked cloth and pools. */
export const AMOUNT = 1.7;
export const DROPS = 420, MARKS = 800;
const UP = new Vector3(0, 1, 0), FWD = new Vector3(0, 0, 1);
const _m = new Matrix4(), _q = new Quaternion(), _p = new Quaternion(), _s = new Vector3(), _a = new Vector3(), _b = new Vector3();

/** Someone who bleeds. */
export interface Bleeder {
  /** Where the wound is now, in world space. */ woundAt: (out: Vector3) => Vector3;
  /** Down for good, so that blood gathers under the body. */ readonly down: boolean;
}
interface Drop { p: Vector3; v: Vector3; r: number; age: number }
interface Mark { /** Height it was made at, to tell the top of a box from the floor beside it. */ y: number; x: number; z: number; yaw: number; w: number; l: number; seed: number; alpha: number; crater: boolean; dirty: boolean }
interface Flow { who: Bleeder; t: number; life: number; next: number; rate: number; size: number; pool: Mark | null; poolT: number }

/** Blood and the marks bullets leave in the sand. Drops fly and fall as liquid does; each one that lands leaves a stain. */
export class Blood {
  readonly root = new Group();
  private drops: Drop[] = []; private marks: Mark[] = []; private flows: Flow[] = []; private next = 0;
  private dropMesh: InstancedMesh; private markMesh: InstancedMesh; private look: InstancedBufferAttribute;

  constructor(private particles: Particles, noise: Texture) {
    const wet = new MeshStandardNodeMaterial(); wet.colorNode = vec3(0.062, 0.0022, 0.0018); wet.roughnessNode = float(0.5); wet.metalnessNode = float(0);
    this.dropMesh = new InstancedMesh(new IcosahedronGeometry(1, 1), wet, DROPS);
    const g = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.look = new InstancedBufferAttribute(new Float32Array(MARKS * 4), 4); this.look.setUsage(DynamicDrawUsage); g.setAttribute('look', this.look);
    this.markMesh = new InstancedMesh(g, this.stain(noise), MARKS); this.markMesh.receiveShadow = true; this.markMesh.renderOrder = 1;
    for (const m of [this.dropMesh, this.markMesh]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(DynamicDrawUsage); this.root.add(m); }
  }

  private stain(noise: Texture) {
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
    // look: seed, strength, 1 for a crater, size in metres
    const L = attribute('look', 'vec4'), p = positionGeometry.xz, uv = p.mul(L.w).add(vec2(L.x.mul(17.3), L.x.mul(9.1)));
    const broad = texture(noise, uv.mul(1.1)), grain = texture(noise, uv.mul(7));
    const lobes = texture(noise, normalize(p.add(1e-4)).mul(0.16).add(L.x.mul(3.7)));
    const r: N = length(p).add(lobes.x.sub(0.5).mul(0.85)).add(broad.y.sub(0.5).mul(0.35)).add(0.1);
    const edge = smoothstep(0.94, 0.8, r), deep = smoothstep(0.85, 0.3, r), crater = L.z;
    // Sand drinks the thin rim: grains show through there. The middle stays thick, dark and wet.
    const blood = mix(vec3(0.095, 0.014, 0.008), vec3(0.03, 0.0016, 0.0013), deep), sand = mix(vec3(0.3, 0.2, 0.115), vec3(0.075, 0.05, 0.031), deep);
    m.colorNode = mix(blood, sand, crater).mul(grain.x.mul(0.5).add(0.75));
    m.roughnessNode = mix(mix(float(0.8), float(0.24), deep), float(1), crater); m.metalnessNode = float(0);
    m.opacityNode = clamp(edge.mul(mix(mix(smoothstep(0.32, 0.62, grain.y), float(1), smoothstep(0.02, 0.35, deep)), deep.mul(0.95), crater)).mul(L.y), 0, 0.97);
    // Drawn a touch nearer than the ground, more so far away, where the drawn terrain is coarser.
    const to = cameraPosition.sub(positionLocal); m.positionNode = positionLocal.add(to.mul(0.0011)).add(normalize(to).mul(L.w.mul(0.035)));
    (m as any).mrtNode = tsl.mrt({ velocity: vec4(0, 0, 0, 0) });
    return m;
  }

  reset() { this.drops = []; this.marks = []; this.flows = []; this.next = 0; this.dropMesh.count = this.markMesh.count = 0; }

  private mark(k: Omit<Mark, 'dirty' | 'seed'>): Mark {
    const m = { ...k, seed: Math.random(), dirty: true };
    if (this.marks.length < MARKS) this.marks.push(m);
    else { // The oldest small stain makes room; pools stay.
      const pools = new Set(this.flows.map((f) => f.pool)), keep = (k: Mark) => pools.has(k) || (!k.crater && k.w > 0.15); for (let i = 0; i < MARKS && keep(this.marks[this.next]); i++) this.next = (this.next + 1) % MARKS;
      this.marks[this.next] = m; this.next = (this.next + 1) % MARKS;
    }
    return m;
  }
  private fling(p: Vector3, v: Vector3, r: number) { if (this.drops.length >= DROPS) this.drops.shift(); this.drops.push({ p: p.clone(), v, r, age: 0 }); }

  /** A bullet through flesh: a little comes back toward the shooter, most leaves with the bullet. */
  strike(p: Vector3, dir: Vector3, power: number) {
    const P = this.particles, out = _a.copy(p).addScaledVector(dir, 0.24).clone();
    const mist = (at: Vector3, n: number, along: number, size: number, alpha: number) => {
      for (let i = 0; i < n; i++) { const s = along * R(0.25, 1), w = Math.abs(along) * 0.2; P.add({ x: at.x, y: at.y, z: at.z, vx: dir.x * s + R(-w, w), vy: dir.y * s + R(-w, w * 1.2), vz: dir.z * s + R(-w, w), life: R(0.22, 0.75), size: size * R(0.5, 1), grow: R(0.35, 0.85) * power, alpha: alpha * R(0.6, 1), r: 0.36, g: 0.02, b: 0.012, drag: 5.5, rise: -0.5, windage: 0.5, fadeIn: 0.01, spin: 1, far: 2.6 }); }
    };
    mist(p, Math.round(5 * AMOUNT), -2.1, 0.06, 0.55); mist(out, Math.round(13 * power * AMOUNT), 6.5, 0.095, 0.7);
    // The finest part hangs in the air for a moment and drifts off.
    for (let i = 0; i < Math.round(6 * power * AMOUNT); i++) P.add({ x: p.x + R(-0.1, 0.1), y: p.y + R(-0.05, 0.15), z: p.z + dir.z * R(0, 0.3), vx: R(-0.9, 0.9), vy: R(0, 0.9), vz: dir.z * R(0, 1.5), life: R(0.7, 1.3), size: R(0.05, 0.09), grow: R(0.2, 0.4), alpha: 0.38, r: 0.42, g: 0.03, b: 0.018, drag: 3.5, rise: -0.12, windage: 0.35, fadeIn: 0.01, spin: 1, far: 3 });
    const spray = (at: Vector3, n: number, lo: number, hi: number, cone: number) => { for (let i = 0; i < n; i++) { const s = R(lo, hi); this.fling(at, new Vector3(dir.x * s + R(-cone, cone), dir.y * s + R(-cone, cone) + 0.5, dir.z * s + R(-cone, cone)), 0.0035 + 0.0115 * Math.random() ** 2.2); } };
    spray(p, Math.round(9 * power * AMOUNT), -2.8, -0.6, 0.8); spray(out, Math.round(44 * power * AMOUNT), 1.2, 8, 1.4);
  }

  /** Lets a wound run. A deadly one also fills a pool once the body is down. */
  bleed(who: Bleeder, deadly: boolean, size = 1) { this.flows.push({ who, t: 0, life: deadly ? 9 : 16, next: 0.12, rate: (deadly ? 26 : 6) * AMOUNT, size, pool: null, poolT: 0 }); }

  /** Torn-up sand where a bullet went in. */
  crater(p: Vector3, dir: Vector3) { this.mark({ y: p.y, x: p.x + dir.x * 0.1, z: p.z + dir.z * 0.1, yaw: Math.atan2(dir.x, dir.z), w: R(0.09, 0.13), l: R(0.24, 0.38), alpha: 1, crater: true }); }

  private land(d: Drop) {
    const v = Math.hypot(d.v.x, d.v.z), w = d.r * R(2.8, 5);
    this.mark({ y: d.p.y, x: d.p.x, z: d.p.z, yaw: Math.atan2(d.v.x, d.v.z), w, l: w * (1 + Math.min(v * 0.35, 1.8)), alpha: 0.9, crater: false });
  }

  update(dt: number, eye: Vector3) {
    this.flows = this.flows.filter((f) => {
      f.t += dt; f.next -= dt; const at = f.who.woundAt(_a), left = 1 - f.t / f.life, ground = heightAt(at.x, at.z, at.y);
      while (f.next <= 0 && left > 0) { // Comes in beats, weaker each time.
        const beat = 0.35 + 0.65 * Math.max(0, Math.sin(f.t * 7.5)) ** 2; f.next += 1 / (f.rate * beat * left * left + 0.6);
        this.fling(at, new Vector3(R(-0.35, 0.35), R(-0.3, 0.35) * left, R(-0.35, 0.35)), R(0.003, 0.0085) * f.size);
      }
      if (f.who.down && !f.pool && at.y - ground < 0.42) f.pool = this.mark({ y: at.y, x: at.x + R(-0.05, 0.05), z: at.z + R(-0.05, 0.05), yaw: R(0, 6.28), w: 0.02, l: 0.02, alpha: 0.96, crater: false });
      if (f.pool) {
        f.poolT += dt; const k = 1 - Math.exp(-f.poolT / 5.5), r = 0.5 * AMOUNT * f.size * k + 0.05; f.pool.w = r; f.pool.l = r * (1.12 + 0.3 * f.pool.seed); f.pool.dirty = true;
        // Follows a body that is still sliding to rest.
        if (f.poolT < 1.2) { f.pool.x += (at.x - f.pool.x) * Math.min(1, dt * 6); f.pool.z += (at.z - f.pool.z) * Math.min(1, dt * 6); }
      }
      return f.t < f.life || (!!f.pool && f.poolT < 24);
    });

    let n = 0;
    this.drops = this.drops.filter((d) => {
      d.age += dt; d.v.y -= 9.81 * dt; d.v.multiplyScalar(Math.exp(-0.7 * dt)); d.p.addScaledVector(d.v, dt);
      if (d.p.y <= heightAt(d.p.x, d.p.z, d.p.y)) { this.land(d); return false; }
      if (d.age > 4) return false;
      // From the ridge a drop is far below one pixel, so it is drawn larger; up close it keeps its true size and shape.
      const s = d.v.length(), far = Math.min(1, Math.max(0, (d.p.distanceTo(eye) - 12) / 150)), swell = 0.62 + far, long = 0.05 + far * 0.4; this.dropMesh.setMatrixAt(n++, _m.compose(d.p, _q.setFromUnitVectors(FWD, _b.copy(d.v).divideScalar(s || 1)), _s.set(d.r * swell, d.r * swell, d.r * swell * (1 + s * long)))); return true;
    });
    this.dropMesh.count = n; this.dropMesh.visible = n > 0; if (n) this.dropMesh.instanceMatrix.needsUpdate = true;

    let changed = false;
    this.marks.forEach((k, i) => {
      if (!k.dirty) return; k.dirty = false; changed = true;
      const e = Math.max(0.1, k.w * 0.7), at = (x: number, z: number) => surfaceAt(x, z, k.y), step = (d: number) => (Math.abs(d) < 2 * e ? d : 0), dx = step(at(k.x - e, k.z) - at(k.x + e, k.z)), dz = step(at(k.x, k.z - e) - at(k.x, k.z + e));
      _q.setFromUnitVectors(UP, _a.set(dx, 2 * e, dz).normalize()).multiply(_p.setFromAxisAngle(UP, k.yaw));
      this.markMesh.setMatrixAt(i, _m.compose(_b.set(k.x, at(k.x, k.z) + 0.006, k.z), _q, _s.set(k.w, 1, k.l))); this.look.setXYZW(i, k.seed, k.alpha, k.crater ? 1 : 0, Math.max(k.w, k.l));
    });
    this.markMesh.count = this.marks.length; this.markMesh.visible = this.marks.length > 0;
    if (changed) { this.markMesh.instanceMatrix.needsUpdate = true; this.look.needsUpdate = true; }
  }
}
