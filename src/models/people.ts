import { Group, Mesh, MeshBasicNodeMaterial, Scene, Vector3, type BufferGeometry, type Material, type SkinnedMesh, type Texture } from 'three/webgpu';
import type { Assets } from '../core/assets.ts';
import { clothMaterial, ghillieMaterial, lensMaterial, weaponMaterial } from '../materials/clothMaterial.ts';
import { loadScans } from '../materials/scans.ts';
import type { Role } from '../game/roles.ts';
import { BONE, BONES } from './skeleton.ts';
import { Rig, type GripSpec } from './rig.ts';

export const RIFLE_GRIP: GripSpec = { right: new Vector3(0, -0.045, -0.012), left: new Vector3(0, 0.022, 0.24) };
const AK_GRIP: GripSpec = { right: new Vector3(0, -0.045, -0.02), left: new Vector3(0, 0.04, 0.29) };
/** Eye point behind the scope, in rifle space. */
export const EYE = new Vector3(0, 0.155, -0.155);
export const EYEPIECE = new Vector3(0, 0.155, -0.075);

/** Loads people and weapons once and hands out instances. A GLB with the same joints, in the same order and rest pose, can replace any body here. */
export class PeopleKit {
  private fighters: BufferGeometry[][] = []; private hostages: BufferGeometry[][] = [];
  /** Plain copies of the hostages, drawn on their own to find their outline. */ readonly marks = new Scene();
  private wren!: { body: BufferGeometry[]; strips: BufferGeometry };
  private guns!: Map<string, { lods: BufferGeometry[] }>;
  private weaponMat!: Material;
  private fighterMats: [Material, Material][] = []; private hostageMats: [Material, Material][] = []; private brokerMat!: [Material, Material]; private markMat = new MeshBasicNodeMaterial({ color: 0xffffff });

  private twill!: Texture;

  constructor(private noise: Texture) {}

  async load(assets: Assets) {
    const [twill, { paint }] = await Promise.all([assets.normals('denim_fabric_03'), loadScans(assets, ['paint'])]); this.twill = twill;
    const [w, guns, ha, hb, ...f] = await Promise.all(['wren', 'weapons', 'hostage_a', 'hostage_b', 'fighter_a', 'fighter_b', 'fighter_c', 'fighter_d'].map((n) => assets.baked(n)));
    this.wren = { body: w.get('body')!.lods, strips: w.get('strips')!.lods[0] };
    this.guns = guns; this.fighters = f.map((m) => m.get('body')!.lods);
    this.hostages = [ha, hb].map((m) => m.get('body')!.lods);
    this.weaponMat = weaponMaterial(this.noise, paint);
    const dye = (wounds: boolean) => (t: number[]): [Material, Material] => [clothMaterial(this.noise, { hero: true, twill, wounds, tint: new Vector3(...t) }), clothMaterial(this.noise, { wounds, tint: new Vector3(...t) })];
    this.fighterMats = [[1, 1, 1], [0.8, 0.86, 0.95], [1.2, 1.08, 0.9]].map(dye(true)); this.hostageMats = [[1, 1, 1], [1.12, 0.98, 0.8], [0.82, 0.95, 0.9]].map(dye(false)); this.brokerMat = dye(true)([1.12, 0.98, 0.8]);
  }

  makeWren() {
    const rig = new Rig(this.wren.body, clothMaterial(this.noise, { hero: true, close: true, twill: this.twill }), RIFLE_GRIP);
    const strips = ghillieMaterial(this.noise);
    rig.extra.push(rig.skin(this.wren.strips, strips));
    const gun = new Group();
    for (const n of ['rifle', 'scope']) { const m = new Mesh(this.guns.get(n)!.lods[0], this.weaponMat); m.castShadow = m.receiveShadow = true; gun.add(m); }
    gun.add(new Mesh(this.guns.get('lens')!.lods[0], lensMaterial()));
    rig.add(gun);
    return { rig, gun, strips };
  }

  /** One of the things made by scripts/bake-people.mjs. The last level of detail, unless told otherwise. */
  prop(name: 'ak' | 'rifle' | 'scope' | 'glasses' | 'pistol' | 'bag' | 'belt' | 'book' | 'radio', lod = 9) { const l = this.guns.get(name)!.lods, m = new Mesh(l[Math.min(lod, l.length - 1)], this.weaponMat); m.castShadow = true; return m; }

  /** `role` decides what he carries, which is how Wren can tell him from the others. */
  makeFighter(i: number, role: Role | null = null) {
    const long = role === 'marksman', rig = new Rig(this.fighters[i % this.fighters.length], this.fighterMats[(i * 7 + (i >> 2)) % 3], long ? RIFLE_GRIP : AK_GRIP);
    const gun = new Group(); let glasses: Mesh | null = null;
    if (long) gun.add(this.prop('rifle'), this.prop('scope')); else gun.add(this.prop(role === 'officer' ? 'pistol' : 'ak', 0));
    rig.add(gun);
    if (role === 'spotter') { glasses = this.prop('glasses'); rig.add(glasses); }
    // The bag hangs from the hips and its strap lies on the chest, both modelled in place on the standing figure.
    if (role === 'clerk') for (const [n, b] of [['bag', BONE.hips], ['belt', BONE.chest]] as const) { const m = this.prop(n), [x, y, z] = BONES[b].at; m.position.set(-x, -y, -z); rig.bones[b].add(m); }
    return { rig, gun, glasses };
  }

  /** The Broker: a man in the clothes of the crew, with a pistol instead of a green outline. */
  makeBroker() {
    const rig = new Rig(this.hostages[0], this.brokerMat, AK_GRIP), gun = new Group(); gun.add(this.prop('pistol', 0)); rig.add(gun);
    return { rig, gun, glasses: null };
  }

  makeHostage(i: number) {
    const lods = this.hostages[i % 2], rig = new Rig(lods, this.hostageMats[(i >> 1) % 3], AK_GRIP), gun = new Group();
    rig.add(gun);
    const mark = rig.skin(lods[1], this.markMat); mark.castShadow = mark.receiveShadow = false; mark.matrixAutoUpdate = mark.matrixWorldAutoUpdate = false; mark.userData.rig = rig; this.marks.add(mark);
    return { rig, gun, mark };
  }
  /** Moves the plain copies to where the hostages are now. Call right before drawing. */
  syncMarks() { for (const m of this.marks.children as SkinnedMesh[]) if (m.visible) { const rig = m.userData.rig as Rig; rig.updateWorldMatrix(true, true); m.matrixWorld.copy(rig.matrixWorld); m.bindMatrixInverse.copy(m.matrixWorld).invert(); } }
}
