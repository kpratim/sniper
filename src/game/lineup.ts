// Development only: stands four fighters and Wren in a row so their models can be judged up close.
import { Vector3, type Scene } from 'three/webgpu';
import { Pose, burnPose, glassPose, orderPose, pistolAim, smashPose, aimPose, coverPose, deadPose, duckPose, freedPose, heldPose, idlePose, kneelPose, marchPose, runPose, shieldPose } from '../models/pose.ts';
import { heightAt } from '../world/heightfield.ts';
import type { Game } from './game.ts';
import { SHIELD } from './hostile.ts';
import { Ragdoll } from './ragdoll.ts';
import type { Role } from './roles.ts';

export const LINEUP = { x: 1.5, z: 12 };
const POSES: Record<string, (p: Pose, i: number) => void> = {
  idle: (p, i) => void idlePose(p, i * 1.7), aim: (p) => void aimPose(p, 0.03, 0, 0), kneel: (p) => void aimPose(p, 0.03, 1, 0),
  run: (p, i) => void runPose(p, 0.1 + i * 0.23, 1), cover: (p, i) => void coverPose(p, i), shield: (p, i) => void shieldPose(p, SHIELD.side, SHIELD.back, i, 0), dead: (p, i) => void deadPose(p, i),
};
const HOSTAGE_POSES: typeof POSES = { hands: (p, i) => void kneelPose(p, i), held: (p, i) => void heldPose(p, i), duck: (p, i) => void duckPose(p, i), march: (p, i) => void marchPose(p, 0.1 + i * 0.23, 0.1, i), freed: (p, i) => void freedPose(p, i, i % 2 === 0) };

/** Lets the four fall as if shot from the front (or blown up) and stops after `seconds`. */
export function falls(scene: Scene, game: Game, seconds: number, how: 'chest' | 'head' | 'leg' | 'blast' = 'chest', pose = 'idle') {
  lineup(scene, game, pose);
  for (let i = 0; i < 4; i++) {
    const { rig, gun } = game.hostiles[i], doll = new Ragdoll(heightAt), at = new Vector3(rig.position.x + 0.05, rig.position.y + { chest: 1.35, head: 1.68, leg: 0.55, blast: 0 }[how], rig.position.z);
    doll.start(rig, new Vector3(0, 0, pose === 'run' ? 4.6 : 0), how === 'blast' ? { v: new Vector3((i - 1.5) * 2, 4.5, -3), limp: 0.7 } : { v: new Vector3(0, 0, how === 'leg' ? -3 : -4.2), at, limp: how === 'head' ? 1 : 0.15 });
    for (let t = 0; t < seconds && !doll.asleep; t += 1 / 60) { doll.update(1 / 60); doll.apply(rig, 1 / 60); doll.weapon(gun.position, gun.quaternion, 1 / 60); }
  }
}

export function lineup(scene: Scene, game: Game, pose = 'idle', turn = 0) {
  const place = (rig: any, gun: any, i: number) => {
    const x = LINEUP.x + (i - 1.5) * (pose === 'dead' ? 1.9 : 0.95), z = LINEUP.z;
    scene.add(rig); rig.visible = true; rig.position.set(x, heightAt(x, z), z); rig.rotation.set(0, turn, 0); rig.setLod(0);
    const p = new Pose(); (POSES[pose] ?? HOSTAGE_POSES[pose] ?? POSES.idle)(p, i); rig.pose.copy(p); rig.solve(); gun.visible = pose in POSES; gun.position.copy(p.gun); gun.quaternion.copy(p.gunQ);
  };
  // `roles`: the four men who matter at rest. `roles2`: the same men at work.
  if (pose === 'roles' || pose === 'roles2') {
    const busy = pose === 'roles2', act: Partial<Record<Role, (p: Pose) => void>> = { spotter: (p) => void (busy ? idlePose(p, 1) : glassPose(p, 0, 1)), officer: (p) => void (busy ? pistolAim(p, 0.03, 0, 1) : orderPose(p, 1)), marksman: (p) => void (busy ? aimPose(p, 0.03, 0, 1) : idlePose(p, 1)), clerk: (p) => void (busy ? (game.site ? smashPose(p, (globalThis as any).swing ?? 0.6) : burnPose(p, 1)) : idlePose(p, 1)) };
    (['spotter', 'officer', 'marksman', 'clerk'] as Role[]).forEach((r, i) => { const h = game.hostiles.find((k) => k.role === r); if (!h) return; place(h.rig, h.gun, i); h.pose(act[r]!, r === 'spotter' && !busy); h.gun.visible = true; });
    return new Vector3(LINEUP.x, heightAt(LINEUP.x, LINEUP.z), LINEUP.z);
  }
  if (pose === 'shield') { // two terrorists, each behind a hostage
    for (const i of [0, 1]) { const h = game.hostages[i], t = game.hostiles[i]; place(h.rig, h.gun, i * 2); h.rig.pose.copy(heldPose(new Pose(), i)); h.rig.solve(); h.gun.visible = false; place(t.rig, t.gun, i * 2); const p = shieldPose(new Pose(), SHIELD.side, SHIELD.back, i, 0); t.rig.pose.copy(p); t.rig.solve(); t.gun.position.copy(p.gun); t.gun.quaternion.copy(p.gunQ); t.rig.position.x -= SHIELD.side; t.rig.position.z -= SHIELD.back; }
    return new Vector3(LINEUP.x, heightAt(LINEUP.x, LINEUP.z), LINEUP.z);
  }
  const who = pose in HOSTAGE_POSES ? game.hostages : game.hostiles;
  for (let i = 0; i < 4; i++) place(who[i].rig, who[i].gun, i);
  return new Vector3(LINEUP.x, heightAt(LINEUP.x, LINEUP.z), LINEUP.z);
}
