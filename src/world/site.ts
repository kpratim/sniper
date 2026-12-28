import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Matrix4, Mesh, TubeGeometry, Vector3, type BufferGeometry, type Texture } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets } from '../core/assets.ts';
import { rng } from '../core/math.ts';
import { mudMaterial, wireMaterial, woodMaterial } from '../materials/propMaterial.ts';
import { MAP_SCANS, loadScans } from '../materials/scans.ts';
import { heightAt, roadZ } from './heightfield.ts';
import { RUIN_X } from './line.ts';

/** Radius of the power lines, in metres. */ const WIRE = 0.014;

export { RUIN_X, STOP_LINE_X } from './line.ts';

/** The ruin and the power line that follows the road. */
export async function buildSite(assets: Assets, noise: Texture): Promise<Group> {
  const root = new Group();
  const [ruin, plaster, scans] = await Promise.all([assets.baked('ruin'), assets.texture('clay_plaster'), loadScans(assets, MAP_SCANS.desert)]);
  const r = new Mesh(ruin.get('ruin')!.lods[0], mudMaterial(plaster, noise));
  const rz = roadZ(RUIN_X) - 15;
  r.position.set(RUIN_X, heightAt(RUIN_X, rz) - 0.12, rz);
  r.rotation.y = 0.07;
  r.castShadow = r.receiveShadow = true;
  root.add(r);

  const rand = rng(77), wood: BufferGeometry[] = [], wire: BufferGeometry[] = [], tops: Vector3[][] = [];
  for (let i = 0, x = -262; x <= 280; i++, x += 47) {
    const z = roadZ(x) - 8.5 + rand() * 0.8, y = heightAt(x, z), h = 7.4 + rand() * 0.5;
    const m = new Matrix4().makeRotationZ((rand() - 0.5) * 0.1).premultiply(new Matrix4().makeRotationX((rand() - 0.5) * 0.06)).setPosition(x, y - 0.4, z);
    const pole = new CylinderGeometry(0.085, 0.14, h, 9, 4); pole.translate(0, h / 2, 0);
    const arm = new BoxGeometry(0.1, 0.12, 1.9); arm.translate(0, h - 0.5, 0);
    wood.push(pole.applyMatrix4(m), arm.applyMatrix4(m));
    const top: Vector3[] = [];
    for (const dz of [-0.85, 0, 0.85]) {
      const ins = new CylinderGeometry(0.035, 0.05, 0.16, 7); ins.translate(0, h - 0.36, dz); wood.push(ins.applyMatrix4(m));
      top.push(new Vector3(0, h - 0.27, dz).applyMatrix4(m));
    }
    tops.push(top);
  }
  for (let i = 0; i < tops.length - 1; i++) for (let k = 0; k < 3; k++) {
    if (i === 3 && k === 1) continue; // one line is down
    const a = tops[i][k], b = tops[i + 1][k], sag = 1.1 + rand() * 0.5;
    const pts = Array.from({ length: 13 }, (_, j) => { const t = j / 12; return new Vector3().lerpVectors(a, b, t).add(new Vector3(0, -4 * sag * t * (1 - t), 0)); });
    wire.push(new TubeGeometry(new CatmullRomCurve3(pts), 24, WIRE, 4));
  }
  const poles = new Mesh(mergeGeometries(wood), woodMaterial(noise, [0.17, 0.115, 0.075], scans.planks));
  poles.castShadow = poles.receiveShadow = true;
  root.add(poles, new Mesh(mergeGeometries(wire), wireMaterial([0.03, 0.028, 0.026], WIRE)));
  return root;
}
