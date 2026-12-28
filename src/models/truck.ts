import { Box3, Group, Mesh, Vector3, type BufferGeometry, type Material, type PerspectiveCamera, type Texture } from 'three/webgpu';
import type { Assets, PackedTex } from '../core/assets.ts';
import { loadScans } from '../materials/scans.ts';
import { glassMaterial, paintUniforms, truckMaterial, type PaintUniforms } from '../materials/truckMaterial.ts';

export type TruckId = 'hauler' | 'gunner' | 'relic' | 'courier' | 'scout';
type Baked = Map<string, { lods: BufferGeometry[]; extras: any }>;
export const FRONT_AXLE = 1.45, REAR_AXLE = -1.5, WHEEL_R = 0.375, TRACK = 0.72;
/** Seats and hard points in the truck's frame: +X forward, +Z left. */
export const TRUCK_SPEC: Record<TruckId, { crew: boolean; hub: boolean; rust: number; dust: number; seats: [number, number, number][]; bed: [number, number, number][]; gun?: [number, number, number]; drum?: [number, number, number]; cargo: [number, number, number] }> = {
  hauler: { crew: false, hub: false, rust: 0.47, dust: 0.95, seats: [[0.02, 0.72, 0.36], [0.02, 0.72, -0.36]], bed: [], cargo: [-1.63, 0.8, 0] },
  gunner: { crew: false, hub: false, rust: 0.52, dust: 0.85, seats: [[0.02, 0.72, 0.36], [0.02, 0.72, -0.36]], bed: [[-2.15, 0.66, 0.0]], gun: [-1.27, 1.52, 0], cargo: [-2.2, 0.8, 0] },
  relic: { crew: false, hub: true, rust: 0.6, dust: 0.75, seats: [[0.02, 0.72, 0.36], [0.02, 0.72, -0.36]], bed: [[-0.95, 1.05, 0.28]], cargo: [-1.25, 0.8, 0] },
  courier: { crew: true, hub: false, rust: 0.53, dust: 0.85, seats: [[0.2, 0.72, 0.36], [0.2, 0.72, -0.36], [-0.6, 0.72, 0.3], [-0.6, 0.72, -0.3]], bed: [], cargo: [-1.8, 0.95, -0.3] },
  scout: { crew: true, hub: false, rust: 0.55, dust: 0.8, seats: [[0.2, 0.72, 0.36], [0.2, 0.72, -0.36], [-0.6, 0.72, 0.3], [-0.6, 0.72, -0.3]], bed: [], drum: [-2.27, 1.05, 0.02], cargo: [-1.55, 0.8, -0.4] },
};

export class TruckKit {
  private bodies = new Map<string, Baked>();
  parts!: Baked;
  /** Scanned paint for the bodywork. */ scan!: PackedTex;
  async load(assets: Assets) {
    const ids = Object.keys(TRUCK_SPEC); this.scan = (await loadScans(assets, ['paint'])).paint;
    const [parts, ...b] = await Promise.all([assets.baked('truck_parts'), ...ids.map((i) => assets.baked(`truck_${i}`))]);
    this.parts = parts; ids.forEach((id, i) => this.bodies.set(id, b[i]));
  }
  body(id: string) { return this.bodies.get(id)!; }
}

class Lod extends Group {
  constructor(geos: BufferGeometry[], mat: Material, shadow = true) { super(); for (const g of geos) { const m = new Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; this.add(m); } this.level = 0; }
  set level(l: number) { this.children.forEach((c, i) => (c.visible = i === Math.min(l, this.children.length - 1))); }
}

/** One convoy pickup: sprung body, steering wheels, hinged doors, optional mounted gun. */
export class Truck extends Group {
  readonly spec: (typeof TRUCK_SPEC)[TruckId];
  readonly chassis = new Group();
  readonly paint: PaintUniforms;
  readonly doors: Group[] = [];
  readonly wheels: { steer: Group; spin: Group; y0: number; flat: number }[] = [];
  readonly gunYaw?: Group;
  readonly gunPitch?: Group;
  readonly muzzle = new Vector3(1.5, 0, 0);
  private lods: Lod[] = [];
  /** Sheet metal a bullet can mark: body and doors. */ readonly skins: Mesh[] = [];
  private glass: Mesh;
  readonly bounds = new Box3(new Vector3(-2.75, 0.2, -0.9), new Vector3(2.45, 1.72, 0.9));

  constructor(kit: TruckKit, readonly kind: TruckId, noise: Texture, seed: number) {
    super();
    const s = (this.spec = TRUCK_SPEC[kind]), b = kit.body(kind);
    this.paint = paintUniforms(seed, s.rust, s.dust);
    const mat = truckMaterial(noise, this.paint, kit.scan);
    const wheelMat = truckMaterial(noise, this.paint, kit.scan, 'wheel');
    const lod = (g: BufferGeometry[], parent: Group, material: Material = mat) => { const l = new Lod(g, material); this.lods.push(l); parent.add(l); return l; };
    this.add(this.chassis);
    const skin = (l: Lod) => this.skins.push(l.children[Math.min(1, l.children.length - 1)] as Mesh);
    skin(lod(b.get('body')!.lods, this.chassis));
    this.glass = new Mesh(b.get('glass')!.lods[0], glassMaterial(noise, this.paint));
    this.glass.renderOrder = 2;
    this.chassis.add(this.glass);
    const door = b.get('door')!, h = door.extras.hinge as [number, number, number];
    for (const side of [1, -1]) {
      const hinge = new Group(); hinge.position.set(h[0], h[1], h[2] * side); hinge.scale.z = side;
      skin(lod(door.lods, hinge)); this.chassis.add(hinge); this.doors.push(hinge);
    }
    const wheel = kit.parts.get(s.hub ? 'wheel_hub' : 'wheel')!;
    for (const x of [FRONT_AXLE, REAR_AXLE]) for (const side of [1, -1]) {
      const steer = new Group(), spin = new Group(), l = lod(wheel.lods, spin, wheelMat);
      steer.position.set(x, WHEEL_R, TRACK * side); l.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      steer.add(spin); this.add(steer); this.wheels.push({ steer, spin, y0: WHEEL_R, flat: 0 });
    }
    if (s.gun) {
      this.gunYaw = new Group(); this.gunPitch = new Group();
      this.gunYaw.position.set(...s.gun); this.gunYaw.add(this.gunPitch); this.chassis.add(this.gunYaw);
      lod(kit.parts.get('gun')!.lods, this.gunPitch, truckMaterial(noise, this.paint, kit.scan, 'gun'));
    }
  }

  /** Door opening 0..1 (index 0 left, 1 right). */
  setDoor(i: number, open: number) { this.doors[i].rotation.y = (i ? -1 : 1) * open * 1.15; }

  roll(distance: number, steer: number, bob: number, pitch: number, lean: number) {
    for (const [i, w] of this.wheels.entries()) {
      w.spin.rotation.z -= distance / WHEEL_R;
      if (i < 2) w.steer.rotation.y = steer;
      w.steer.position.y = w.y0 - w.flat * 0.1;
    }
    const f = (this.wheels[0].flat + this.wheels[1].flat - this.wheels[2].flat - this.wheels[3].flat) * 0.017, r = (this.wheels[0].flat + this.wheels[2].flat - this.wheels[1].flat - this.wheels[3].flat) * 0.03;
    this.chassis.position.y = bob - this.wheels.reduce((a, w) => a + w.flat, 0) * 0.022;
    this.chassis.rotation.set(lean + r, 0, pitch - f);
  }

  reset() { this.paint.burnt.value = 0; this.glass.visible = true; for (const w of this.wheels) w.flat = 0; this.setDoor(0, 0); this.setDoor(1, 0); if (this.gunYaw) this.gunYaw.rotation.y = 0; }

  burn(amount: number) { this.paint.burnt.value = amount; if (amount > 0.5) this.glass.visible = false; }

  updateLod(camera: PerspectiveCamera, pixelScale: number) {
    const px = (1.7 * pixelScale) / Math.max(this.position.distanceTo(camera.position), 1);
    const l = px > 95 ? 0 : px > 26 ? 1 : 2;
    for (const x of this.lods) x.level = l;
  }
}
