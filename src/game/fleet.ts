import { Matrix4, Vector3, type PerspectiveCamera, type Scene, type Texture } from 'three/webgpu';
import type { Effects, Emitter } from '../fx/effects.ts';
import { damp } from '../core/math.ts';
import { Truck, type TruckId, type TruckKit } from '../models/truck.ts';
import { heightAt, roadBed, roadZ } from '../world/heightfield.ts';
import { MIN_GAP, disabled, newConvoy, stepConvoy, type Car } from './convoyModel.ts';
import { FUSE } from './harm.ts';
import type { Solid } from './ragdoll.ts';
import { truckHits, type TruckHit, type TruckShape } from './hits.ts';

const ORDER: TruckId[] = ['hauler', 'gunner', 'relic', 'courier', 'scout'];
const _m = new Matrix4(), _a = new Vector3(), _b = new Vector3();
export interface Vehicle { truck: Truck; shape: TruckShape; cargo: number; tank: number; hop: number; hopV: number; roll: number; steer: number; dust: number; smoke: number; doorT: number; doors: [number, number]; burnt: number; fire: Emitter | null }

/** The five trucks: connects driving logic, damage and visuals. */
export class Fleet {
  cars: Car[] = [];
  readonly v: Vehicle[];
  onExplode: (i: number, x: number, y: number, z: number, power: number) => void = () => {};

  /** Without a `kit` there are no trucks, for maps that have none. */
  constructor(scene: Scene, kit: TruckKit | null, noise: Texture, private fx: Effects) {
    this.v = (kit ? ORDER : []).map((id, i) => {
      const truck = new Truck(kit!, id, noise, i + 1), s = truck.spec; scene.add(truck);
      return { truck, shape: { drum: s.drum, cargo: s.cargo, cabRear: s.crew ? -1.0 : -0.42 }, cargo: 0, tank: 0, hop: 0, hopV: 0, roll: 0, steer: 0, dust: 0, smoke: 0, doorT: 0, doors: [0, 0] as [number, number], burnt: 0, fire: null };
    });
    this.reset();
  }
  reset(lead?: number) {
    this.cars = newConvoy(this.v.length, lead);
    this.v.forEach((v, i) => {
      Object.assign(v, { cargo: 0, tank: 0, hop: 0, hopV: 0, roll: 0, steer: 0, dust: 0, smoke: 0, doorT: 0, doors: [0, 0], burnt: 0, fire: null });
      v.truck.reset();
      this.place(i, 0);
    });
  }
  get lead() { return this.cars.reduce((m, c) => (disabled(c) || c.halted ? m : Math.min(m, c.x)), Infinity); }

  private place(i: number, dt: number) {
    const c = this.cars[i], v = this.v[i], t = v.truck, m = (roadZ(c.x + 0.5) - roadZ(c.x - 0.5));
    t.position.set(c.x, roadBed(c.x) + 0.02 + v.hop, roadZ(c.x)); t.rotation.set(0, Math.atan2(m, -1), 0);
    const s = Math.min(1, c.speed / 8), w = performance.now() * 0.001 + i * 7.3;
    t.roll(c.speed * dt, v.steer, 0.012 * s * Math.sin(c.x * 3.1) + 0.02 * s * Math.sin(c.x * 0.9 + i), 0.008 * s * Math.sin(c.x * 1.7 + 1) , v.roll + 0.011 * s * Math.sin(c.x * 1.1 + i * 2) + 0.0008 * Math.sin(w * 60) * (s > 0.02 ? 1 : 0));
  }

  update(dt: number, stop: boolean, cam: PerspectiveCamera, pixelScale: number) {
    const before = this.cars.map((c) => c.speed);
    stepConvoy(this.cars, dt, stop);
    this.v.forEach((v, i) => {
      const c = this.cars[i], t = v.truck;
      this.bounce(v, dt);
      if (c.driverDead && !c.wrecked) v.steer = damp(v.steer, 0.35, 2, dt);
      this.place(i, dt);
      this.wear(i, dt);
      // Rear wheels throw a long trail; hard braking throws more.
      v.dust -= dt * (c.speed / 8);
      const brake = before[i] - c.speed > 3 * dt;
      if (c.speed > 0.8 && v.dust <= 0) { v.dust = brake ? 0.045 : 0.085; for (const z of [-0.75, 0.75]) this.fx.kick(c.x + 1.8, t.position.z + z, brake ? 0.75 : 0.55, -c.speed * 0.35, 0.6, brake ? 0.42 : 0.3, 5.5); }
      v.smoke -= dt;
      if (c.engine > 0 && !c.wrecked && v.smoke <= 0) { v.smoke = 0.12; _a.set(1.7, 1.15, 0); t.chassis.localToWorld(_a); this.fx.steam(_a.x, _a.y, _a.z, c.engine > 1 ? 1 : 0.35); }
      t.updateLod(cam, pixelScale);
    });
  }

  private bounce(v: Vehicle, dt: number) { v.hopV -= 9.81 * dt; v.hop += v.hopV * dt; if (v.hop < 0) { if (v.hopV < -2) this.fx.dustRing(v.truck.position.x, v.truck.position.z, 3, 12); v.hop = 0; v.hopV = 0; } }
  private wear(i: number, dt: number) {
    const c = this.cars[i], v = this.v[i], t = v.truck;
    if (c.wrecked) { v.burnt = Math.min(1, v.burnt + dt * 2.5); t.burn(v.burnt); if (v.fire) v.fire.x = t.position.x + 0.3; }
    for (const w of t.wheels) if (w.flat > 0 && w.flat < 1) w.flat = Math.min(1, w.flat + dt * 1.6);
    if (c.halted) { v.doorT += dt; for (const k of [0, 1] as const) { v.doors[k] = damp(v.doors[k], v.doorT > 0.25 + k * 0.4 ? (k ? 0.8 : 0.95) : 0, 5, dt); t.setDoor(k, v.doors[k]); } }
  }

  /** Kill camera: draws the trucks `ahead` seconds past the frozen moment. Where they really are does not change. */
  show(dt: number, ahead: number, cam: PerspectiveCamera, pixelScale: number) {
    this.v.forEach((v, i) => { const c = this.cars[i], x = c.x; this.bounce(v, dt); c.x = x - c.speed * ahead; this.place(i, dt); c.x = x; this.wear(i, dt); v.truck.updateLod(cam, pixelScale); });
  }
  unshow() { this.v.forEach((_, i) => this.place(i, 0)); }
  /** Everything of nearby trucks that blocks a camera's sight. */
  hulls(x: number, z: number, r: number): Solid[] {
    return this.v.filter((v) => Math.hypot(v.truck.position.x - x, v.truck.position.z - z) < r).flatMap((v) => {
      const { x, y, z } = v.truck.position, yaw = v.truck.rotation.y, rear = v.shape.cabRear, box = (lo: Solid['lo'], hi: Solid['hi']): Solid => ({ x, y, z, yaw, lo, hi });
      return [box([-2.75, 0.2, -0.9], [2.45, 1.1, 0.9]), box([rear, 1.1, -0.8], [0.7, 1.85, 0.8]), ...[0, 1].filter((k) => v.doors[k] > 0.3).map((k) => (k ? box([-0.1, 0.5, -1.75], [0.75, 1.75, -0.9]) : box([-0.1, 0.5, 0.9], [0.75, 1.75, 1.75]))), ...(v.truck.kind === 'hauler' ? [box([-2.7, 1.1, -0.88], [rear, 2.15, 0.88])] : [])];
    });
  }

  /** Zones crossed by a world-space segment on one truck. */
  test(i: number, p: Vector3, q: Vector3): TruckHit[] {
    const t = this.v[i].truck, c = t.position;
    if (Math.abs((p.z + q.z) / 2 - c.z) > 6 || Math.abs((p.x + q.x) / 2 - c.x) > 7) return [];
    t.chassis.updateWorldMatrix(true, false);
    _m.copy(t.chassis.matrixWorld).invert();
    return truckHits(_a.copy(p).applyMatrix4(_m), _b.copy(q).applyMatrix4(_m), this.v[i].shape);
  }
  hit(i: number, h: TruckHit) {
    const c = this.cars[i], v = this.v[i];
    if (c.wrecked) return;
    if (h.zone === 'engine') c.engine++;
    else if (h.zone === 'tyre') { const w = v.truck.wheels[h.wheel!]; if (!w.flat) { w.flat = 0.01; c.flats++; } }
    else if (h.zone === 'drum') this.explode(i, 1.25);
    else if (h.zone === 'tank') { if (++v.tank >= FUSE) this.explode(i); }
    else if (h.zone === 'cargo') { if (++v.cargo >= FUSE) this.explode(i, 1.5); }
  }
  explode(i: number, power = 1) {
    const c = this.cars[i], v = this.v[i], t = v.truck;
    if (c.wrecked) return;
    c.wrecked = true; c.engine = 3; v.hopV = 4.2; v.hop = 0.01; v.roll = (Math.random() - 0.5) * 0.12; t.wheels.forEach((w) => (w.flat = Math.max(w.flat, 0.3)));
    v.fire = this.fx.explosion(t.position.x, t.position.y + 0.8, t.position.z, power);
    this.onExplode(i, t.position.x, t.position.y, t.position.z, power);
  }
  /** Trucks near a point, as boxes a falling body meets: body with its load bed, and cab. The result reads their places live. */
  solids(x: number, z: number): () => Solid[] {
    const near = this.v.filter((v) => Math.hypot(v.truck.position.x - x, v.truck.position.z - z) < 8);
    return () => near.flatMap((v) => {
      const { x, y, z } = v.truck.position, yaw = v.truck.rotation.y, w = 0.85, rear = v.shape.cabRear;
      return [{ x, y, z, yaw, lo: [-2.7, 0.45, -w], hi: [2.35, 1.08, w], floor: 0.66 }, { x, y, z, yaw, lo: [rear, 1.08, -w * 0.92], hi: [0.62, 1.75, w * 0.92] }] as Solid[];
    });
  }
  /** Ground level beside a truck, in road terms: dx along the road (positive = toward the tail), dz toward the ridge. */
  beside(i: number, dx: number, dz: number, out: Vector3) { const x = this.cars[i].x + dx, z = roadZ(this.cars[i].x) + dz; return out.set(x, heightAt(x, z), z); }
}
void MIN_GAP;
