import { BufferGeometry, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { J, Ragdoll, type Shove, type Solid } from '../src/game/ragdoll.ts';
import { Pose, aimPose, coverPose, idlePose, runPose } from '../src/models/pose.ts';
import { Rig } from '../src/models/rig.ts';

const grip = { right: new Vector3(0, -0.045, -0.02), left: new Vector3(0, 0.04, 0.29) };
const poses: Record<string, (p: Pose) => void> = { idle: (p) => void idlePose(p, 0), run: (p) => void runPose(p, 0.3, 1), aim: (p) => void aimPose(p, 0, 0, 0), kneel: (p) => void aimPose(p, 0, 1, 0), cover: (p) => void coverPose(p, 0) };
function fall(pose: string, shove: Shove | null, o: { ground?: (x: number, z: number) => number; solids?: () => Solid[]; at?: Vector3; speed?: Vector3; yaw?: number } = {}) {
  const ground = o.ground ?? (() => 0), rig = new Rig([new BufferGeometry()], new MeshBasicMaterial(), grip);
  rig.position.copy(o.at ?? new Vector3(3, ground(3, -5), -5)); rig.rotation.set(0, o.yaw ?? 0.7, 0); poses[pose](rig.pose); rig.solve();
  const doll = new Ragdoll(ground, o.solids); doll.start(rig, o.speed ?? new Vector3(), shove);
  let t = 0; const run = (until: number) => { for (; t < until && !doll.asleep; t += 1 / 60) { doll.update(1 / 60); doll.apply(rig, 1 / 60); } return t; };
  return { rig, doll, run, ground };
}
const shot = (y = 1.35, limp = 0.15): Shove => ({ v: new Vector3(0, 0, -4.2), at: new Vector3(3, y, -5), limp });
const blast: Shove = { v: new Vector3(5, 5, -2), limp: 0.7 };

describe('ragdoll', () => {
  it('starts exactly where the living pose left off', () => {
    const { rig, doll } = fall('aim', null), before = rig.bones.map((b) => b.getWorldPosition(new Vector3()));
    rig.position.set(3, 0, -5); rig.rotation.set(0, 0.7, 0); rig.solve(); rig.updateMatrixWorld(true); rig.bones.forEach((b, i) => b.getWorldPosition(before[i]));
    doll.start(rig, new Vector3(), null); doll.apply(rig, 0); rig.updateMatrixWorld(true);
    rig.bones.forEach((b, i) => expect(b.getWorldPosition(new Vector3()).distanceTo(before[i]), b.name).toBeLessThan(0.06));
  });
  it.each(Object.keys(poses).flatMap((p) => [[p, 'chest'], [p, 'head'], [p, 'blast']]))('%s, hit by %s: ends lying down, at rest, in one piece', (pose, how) => {
    const { rig, doll, run } = fall(pose, how === 'blast' ? blast : how === 'head' ? shot(1.68, 1) : shot());
    const t = run(8);
    expect(doll.asleep).toBe(true); expect(t).toBeLessThan(7.5);
    for (const i of [J.waist, J.hip, J.sh, J.head]) { expect(doll.p[i].y).toBeLessThan(0.62); expect(doll.p[i].y).toBeGreaterThan(0.02); }
    expect(doll.p[J.sh].distanceTo(doll.p[J.elbow])).toBeCloseTo(0.289, 1); expect(doll.p[J.hip].distanceTo(doll.p[J.knee])).toBeCloseTo(0.425, 1);
    for (const b of rig.bones) for (const v of [...b.position.toArray(), ...b.quaternion.toArray()]) expect(Number.isFinite(v)).toBe(true);
  });
  it('drops without the legs swinging over the head', () => {
    for (const pose of ['idle', 'aim', 'cover']) for (let k = 0; k < 12; k++) {
      const { doll, run } = fall(pose, { v: new Vector3(0, -0.13, -2.2), at: new Vector3(3, 0.95 + (k % 5) * 0.12, -5), limp: 0.4 }, { yaw: k * 0.52 });
      for (let t = 0; t < 6 && !doll.asleep; t += 1 / 30) { run(t); expect(Math.min(doll.p[J.ankle].y, doll.p[J.ankle + 1].y) - Math.max(doll.p[J.hip].y, 0.25), `${pose} ${k}`).toBeLessThan(0.35); }
    }
  });
  it('is thrown the way the bullet travels', () => { const { doll, run } = fall('idle', shot()); run(8); expect(doll.p[J.head].z).toBeLessThan(-5.2); });
  it('keeps a runner moving forward', () => { const { doll, run } = fall('run', shot(1.68, 1), { speed: new Vector3(4.6, 0, 0), yaw: Math.PI / 2 }); run(8); expect(doll.p[J.waist].x).toBeGreaterThan(3.8); });
  it('stays on sloping ground', () => { const ground = (x: number) => x * 0.3, { doll, run } = fall('idle', shot(2.2), { ground }); run(8); for (const p of doll.p) expect(p.y).toBeGreaterThan(ground(p.x)); });
  const box: Solid = { x: 0, y: 0, z: 0, yaw: 0.4, lo: [-2.7, 0.45, -0.85], hi: [2.35, 1.08, 0.85], floor: 0.66 };
  it('rides on a moving truck and never rests on the place it left', () => {
    let x = 0; const track = (): Solid[] => [{ ...box, yaw: 0, x }], { doll, rig } = fall('idle', shot(2, 0.15), { solids: track, at: new Vector3(-1.4, 0.66, 0), speed: new Vector3(-8, 0, 0), yaw: 0 });
    for (let t = 0; t < 12; t += 1 / 60) { if (t < 5) x -= 8 / 60; doll.update(1 / 60); doll.apply(rig, 1 / 60); }
    expect(doll.asleep).toBe(true); const inBed = doll.p[J.waist].x > x - 2.8 && doll.p[J.waist].x < x + 2.4 && Math.abs(doll.p[J.waist].z) < 0.95;
    expect(doll.p[J.waist].y).toBeLessThan(inBed ? 1.3 : 0.4);
  });
  it('does not sink into a truck it falls against', () => {
    const { doll, run } = fall('idle', { v: new Vector3(0, 0, -5), limp: 0.5 }, { solids: () => [{ ...box }], at: new Vector3(0, 0, 1.6) }); run(8);
    for (const p of doll.p.slice(0, 6)) { const c = Math.cos(box.yaw), n = Math.sin(box.yaw), x = p.x * c - p.z * n, z = p.x * n + p.z * c; expect(p.y > 0.5 && p.y < 1.02 && Math.abs(x) < 2.2 && Math.abs(z) < 0.8).toBe(false); }
  });
  it('lets a gunner drop onto the load bed or over its side', () => { const { doll, run } = fall('idle', shot(2, 0.15), { solids: () => [{ ...box }], at: new Vector3(-1.4, 0.66, 0) }); run(8); expect(doll.asleep).toBe(true); for (const p of doll.p.slice(0, 6)) expect(p.y).toBeLessThan(1.5); });
});
