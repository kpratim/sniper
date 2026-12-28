import { BufferGeometry, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { KillCam, SKIP_AFTER, hidden, pace, pickView, type Stage } from '../src/game/killcam.ts';
import { Ragdoll, type Solid } from '../src/game/ragdoll.ts';
import { Pose, idlePose } from '../src/models/pose.ts';
import { Rig } from '../src/models/rig.ts';

const truck = (x: number, z: number, yaw = Math.PI): Solid => ({ x, y: 0, z, yaw, lo: [-2.75, 0.2, -0.9], hi: [2.45, 1.85, 0.9] });
const stage = (o: Partial<Stage> = {}): Stage => {
  const focus = new Vector3(0, 1.35, 0), land = new Vector3(0, 0.15, -1.2);
  return { focus, land, marks: [[0, new Vector3(0, 1.68, 0), 5], [0, focus, 5], [1, land, 5]], facing: 0, near: 2.6, far: 3.7, heights: [0.6, 1.15, 1.8, 2.5], boxes: [], balls: [], people: [], fires: [], sun: new Vector3(-0.9, 0.25, 0.4), ground: () => 0, ...o };
};
const clear = (s: Stage, v: ReturnType<typeof pickView>) => s.marks.every(([k, m]) => !hidden(s, k ? v.to : v.from, m));

describe('kill camera view', () => {
  it('sees the victim and the landing place on open ground', () => { const s = stage(); expect(clear(s, pickView(s))).toBe(true); });
  it.each([[0.6, 2.9], [1.5, 3.4], [2.5, 2.9], [3.1, 1.7], [5.1, 3.4]])('is not blocked by a truck beside him, turned by %s', (yaw, z) => { const s = stage({ boxes: [truck(0.4, z, yaw)] }); expect(clear(s, pickView(s))).toBe(true); });
  it('goes to the far side when the truck hides the fall from the ridge', () => { const s = stage({ boxes: [truck(0, 1.7)], facing: 0 }), v = pickView(s); expect(clear(s, v)).toBe(true); expect(v.to.z).toBeLessThan(1); });
  it('stays above rising ground', () => { const ground = (x: number) => Math.max(0, x) * 0.5, s = stage({ ground }), v = pickView(s); for (const p of [v.from, v.to]) expect(p.y).toBeGreaterThan(ground(p.x) + 0.3); });
  it('stays out of rocks and off other men', () => { const s = stage({ balls: [{ x: -2.4, y: 0.5, z: 1, r: 1.2 }], people: [new Vector3(2, 1.3, 1.5)] }), v = pickView(s); for (const p of [v.from, v.to]) { expect(p.distanceTo(new Vector3(-2.4, 0.5, 1))).toBeGreaterThan(1.5); expect(p.distanceTo(s.people[0])).toBeGreaterThan(1.1); } });
  it('keeps clear of a fireball', () => { const fire = new Vector3(3, 1, 0), s = stage({ near: 10, far: 5.5, fires: [fire] }); expect(pickView(s).from.distanceTo(fire)).toBeGreaterThan(9); });
});

describe('kill camera clock', () => {
  const cut = () => ({ view: { from: new Vector3(0, 1, 3), to: new Vector3(0, 1, 4) }, length: 3.2, blast: false, star: {}, ride: false, follow: (o: Vector3) => o.set(0, 0.1, 0) });
  it('runs slower than life and never backwards', () => { for (const blast of [false, true]) for (let t = 0; t <= 4; t += 0.1) { const p = pace(t, 4, blast); expect(p).toBeGreaterThan(0.05); expect(p).toBeLessThanOrEqual(0.85); } });
  it.each([30, 60, 144])('ends on time at %s frames per second', (fps) => { const c = new KillCam(); c.start(cut()); let t = 0; while (c.active && t < 10) { c.step(1 / fps); t += 1 / fps; } expect(t).toBeCloseTo(3.2, 1); expect(c.sim).toBeGreaterThan(1.2); });
  it('ignores a click straight after the shot, then lets the player skip', () => {
    const c = new KillCam(); c.start(cut()); c.step(0.3); c.skip(); c.step(0.3); expect(c.active).toBe(true);
    c.step(SKIP_AFTER); c.skip(); c.step(0.2); expect(c.active).toBe(false);
  });
  it('reports the landing once', () => { const c = new KillCam(); c.start(cut()); expect([c.track(0.1, () => 0), c.track(0.1, () => 0)]).toEqual([true, false]); });
});

describe('ragdoll during the kill camera', () => {
  const make = (solids?: () => Solid[], y = 0) => { const rig = new Rig([new BufferGeometry()], new MeshBasicMaterial(), { right: new Vector3(0, -0.045, -0.02), left: new Vector3(0, 0.04, 0.29) }); rig.position.set(0, y, 0); idlePose(rig.pose as Pose, 0); rig.solve(); const d = new Ragdoll(() => 0, solids); d.start(rig, new Vector3(), { v: new Vector3(0, 0, -4), at: new Vector3(0, y + 1.35, 0) }); return d; };
  it('looking ahead changes nothing and finds the landing place', () => {
    const a = make(), b = make(), [soon, down] = a.foresee([0, 1.3]); expect(down.hips.y).toBeLessThan(soon.hips.y - 0.5);
    for (let i = 0; i < 78; i++) { a.update(1 / 60); b.update(1 / 60); }
    a.p.forEach((v, i) => expect(v.distanceTo(b.p[i])).toBe(0)); expect(a.p[1].distanceTo(down.hips)).toBeLessThan(0.25);
  });
  it('goes back with the truck it lies on when the truck is put back', () => {
    const bed = { x: 0, y: 0, z: 0, yaw: 0, lo: [-2.7, 0.45, -0.85], hi: [2.35, 1.08, 0.85], floor: 0.66 } as unknown as Solid, d = make(() => [{ ...bed }], 0.66);
    for (let i = 0; i < 60; i++) { bed.x -= 0.05; d.update(1 / 60); }
    const before = d.p[1].x; bed.x += 3; d.resync(); expect(d.p[1].x - before).toBeCloseTo(3, 1);
  });
});
