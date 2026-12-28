import { Quaternion, Vector3 } from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../core/math.ts';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const _e = new Quaternion(), X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
/** Rotation from yaw (left positive), pitch (nose down positive) and roll, applied in that order. */
export const rot = (yaw: number, pitch: number, roll = 0) => new Quaternion().setFromAxisAngle(Y, yaw).multiply(_e.setFromAxisAngle(X, pitch)).multiply(new Quaternion().setFromAxisAngle(Z, roll));

/**
 * Whole-body pose in model space: the figure stands at the origin, faces +Z, left side at +X.
 * Limbs are described by where hands and feet go; the rig solves the joints between.
 */
export class Pose {
  hips = V(0, 0.97, 0); hipsQ = new Quaternion(); chestQ = new Quaternion(); headQ = new Quaternion();
  ankle = [V(0.11, 0.085, -0.02), V(-0.11, 0.085, -0.02)]; footQ = [new Quaternion(), new Quaternion()]; knee = [V(0.1, 0, 1), V(-0.1, 0, 1)];
  elbow = [V(0.6, -0.8, -0.3), V(-0.6, -0.8, -0.3)];
  /** Weapon at its pistol grip, barrel along local +Z. */
  gun = V(-0.05, 1.05, 0.25); gunQ = new Quaternion();
  /** 1 = hand on the weapon, 0 = hand at `free`. */
  hold = [1, 1]; free = [V(0.35, 0.95, 0.05), V(-0.35, 0.95, 0.05)]; freeQ = [new Quaternion(), new Quaternion()];

  private vecs() { return [this.hips, ...this.ankle, ...this.knee, ...this.elbow, this.gun, ...this.free]; }
  private quats() { return [this.hipsQ, this.chestQ, this.headQ, ...this.footQ, this.gunQ, ...this.freeQ]; }
  toward(t: Pose, k: number, gunK = k) {
    const a = this.vecs(), b = t.vecs(), c = this.quats(), d = t.quats();
    for (let i = 0; i < a.length; i++) a[i].lerp(b[i], a[i] === this.gun ? gunK : k);
    for (let i = 0; i < c.length; i++) c[i].slerp(d[i], c[i] === this.gunQ ? gunK : k);
    this.hold[0] = lerp(this.hold[0], t.hold[0], k); this.hold[1] = lerp(this.hold[1], t.hold[1], k);
    return this;
  }
  copy(t: Pose) { return this.toward(t, 1); }
}

/** Foot path for one leg. `duty` is the share of the cycle spent on the ground. */
function step(p: Pose, i: number, ph: number, stride: number, lift: number, duty: number, y0 = 0.085) {
  ph -= Math.floor(ph);
  const s = i ? -1 : 1;
  let z: number, y = y0, pitch: number;
  if (ph < duty) { const t = ph / duty; z = lerp(0.42, -0.58, t) * stride; pitch = lerp(-0.18, 0.75, smoothstep(0.45, 1, t)); y += 0.075 * smoothstep(0.55, 1, t); }
  else {
    const t = (ph - duty) / (1 - duty), e = t * t * (3 - 2 * t);
    z = lerp(-0.58, 0.42, e) * stride; pitch = lerp(1.15, -0.2, smoothstep(0.1, 0.95, t)) ;
    y += 0.075 * (1 - t) + lift * Math.sin(Math.PI * Math.min(1, t * 1.12)) ** 1.2 * (1 - 0.35 * t);
  }
  p.ankle[i].set(0.075 * s, y, z - 0.03);
  p.footQ[i].setFromAxisAngle(X, pitch);
}

const carry = (p: Pose, x: number, y: number, z: number, dir: Vector3, roll = 0) => {
  p.gun.set(x, y, z);
  p.gunQ.setFromUnitVectors(Z, dir.normalize()).multiply(new Quaternion().setFromAxisAngle(Z, roll));
};

/** speed 0..1 blends a wary walk into a full sprint. `phase` counts gait cycles. */
export function runPose(p: Pose, phase: number, speed: number): Pose {
  const c = Math.cos(phase * 2 * Math.PI), s2 = Math.cos(phase * 4 * Math.PI + 0.9);
  step(p, 0, phase, lerp(0.72, 1.32, speed), lerp(0.13, 0.4, speed), lerp(0.58, 0.36, speed));
  step(p, 1, phase + 0.5, lerp(0.72, 1.32, speed), lerp(0.13, 0.4, speed), lerp(0.58, 0.36, speed));
  p.hips.set(0.018 * Math.sin(phase * 2 * Math.PI), lerp(0.94, 0.905, speed) + lerp(0.016, 0.034, speed) * s2, 0);
  const lean = lerp(0.07, 0.25, speed);
  p.hipsQ.copy(rot(-0.13 * c * (0.4 + speed), lean * 0.75, 0.035 * c));
  p.chestQ.copy(rot(0.12 * c * (0.4 + speed) - 0.1, lean * 1.35, -0.03 * c));
  p.headQ.copy(rot(0, lean * 0.35, 0));
  p.knee[0].set(0.1, 0.1, 1); p.knee[1].set(-0.1, 0.1, 1);
  p.elbow[0].set(0.8, -0.65, -0.35); p.elbow[1].set(-0.75, -0.55, -0.7);
  carry(p, -0.13 + 0.03 * c, 1.03 + 0.025 * s2, 0.25, V(0.8, 0.42 + 0.05 * c, 0.42), 0.25);
  p.hold[0] = p.hold[1] = 1;
  return p;
}

export function idlePose(p: Pose, t: number): Pose {
  p.hips.set(0.01 * Math.sin(t * 0.7), 0.955, 0);
  p.hipsQ.copy(rot(-0.15, 0.03)); p.chestQ.copy(rot(-0.08, 0.07 + 0.012 * Math.sin(t * 1.7))); p.headQ.copy(rot(0.12 * Math.sin(t * 0.37), 0.02));
  p.ankle[0].set(0.14, 0.085, 0.1); p.ankle[1].set(-0.13, 0.085, -0.13); p.footQ[0].copy(rot(0.2, 0)); p.footQ[1].copy(rot(-0.45, 0));
  p.knee[0].set(0.25, 0, 1); p.knee[1].set(-0.45, 0, 1); p.elbow[0].set(0.8, -0.7, -0.2); p.elbow[1].set(-0.8, -0.6, -0.5);
  carry(p, -0.12, 1.0, 0.24, V(0.72, -0.35, 0.5), 0.2); p.hold[0] = p.hold[1] = 1;
  return p;
}

/** Weapon at the shoulder. crouch 0 = standing, 1 = kneeling. */
export function aimPose(p: Pose, pitch: number, crouch: number, t: number, kick = 0): Pose {
  const h = lerp(0.93, 0.46, crouch), sway = 0.006 * Math.sin(t * 1.9);
  p.hips.set(0, h, -0.03 * crouch - kick * 0.02);
  p.hipsQ.copy(rot(-0.5, 0.05 + 0.06 * crouch)); p.chestQ.copy(rot(-0.42, 0.12 - pitch * 0.5)); p.headQ.copy(rot(-0.04, 0.1 - pitch, -0.12));
  p.ankle[0].set(0.12, 0.085, lerp(0.24, 0.3, crouch)); p.ankle[1].set(lerp(-0.14, -0.16, crouch), lerp(0.085, 0.12, crouch), lerp(-0.24, -0.4, crouch));
  p.footQ[0].copy(rot(0, 0)); p.footQ[1].copy(rot(-0.5, crouch * 1.25));
  p.knee[0].set(0.15, 0.2, 1); p.knee[1].set(-0.35, lerp(0, -0.9, crouch), 1);
  p.elbow[0].set(0.45, -1, 0.1); p.elbow[1].set(-1, -0.45, -0.25);
  const d = V(0, Math.sin(pitch), Math.cos(pitch)), sy = h + 0.465;
  p.gun.set(-0.115, sy + 0.005 + sway + Math.sin(pitch) * 0.25, 0.27 * Math.cos(pitch) - kick * 0.05); p.gunQ.setFromUnitVectors(Z, d); p.hold[0] = p.hold[1] = 1;
  return p;
}

/** Crouched behind something, weapon close. */
export function coverPose(p: Pose, t: number): Pose {
  aimPose(p, 0, 1, t);
  p.hips.y = 0.36; p.chestQ.copy(rot(-0.2, 0.62)); p.headQ.copy(rot(0.3 * Math.sin(t * 0.6), 0.5));
  carry(p, -0.1, 0.72, 0.3, V(0.55, 0.7, 0.2)); return p;
}

/** Flat on the ground, head toward +Z. aimPitch tilts the rifle; breath lifts the chest. */
export function pronePose(p: Pose, aimPitch: number, aimYaw: number, breath: number, crawl = 0, phase = 0, kick = 0): Pose {
  const c = Math.sin(phase * 2 * Math.PI) * crawl;
  p.hips.set(0, 0.135, -0.12);
  p.hipsQ.copy(rot(0.09 + 0.12 * c, 1.56)); p.chestQ.copy(rot(0.05 - 0.1 * c, 1.27 - breath * 0.012)); p.headQ.copy(rot(-0.02, 0.2 - aimPitch, -0.13));
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, k = Math.max(0, s * c);
    p.ankle[i].set((i ? -0.24 : 0.3) - s * k * 0.02, 0.1, -0.98 + k * 0.3 + (i ? 0.04 : 0)); p.footQ[i].copy(rot(s * 0.75, 1.5)); p.knee[i].set(s * (0.6 + k * 2), 0.35, 0.4 * k);
  }
  p.elbow[0].set(0.9, -0.75, -0.2); p.elbow[1].set(-1, -0.65, -0.25);
  const cy = Math.cos(aimYaw), sy = Math.sin(aimYaw), d = V(sy * Math.cos(aimPitch), Math.sin(aimPitch), cy * Math.cos(aimPitch));
  p.gun.set(-0.075, 0.225 + breath * 0.0022, 0.68 - kick * 0.045 + 0.1 * c); p.gunQ.setFromUnitVectors(Z, d); p.hold[0] = p.hold[1] = 1;
  return p;
}

/** Seated. `bench` riders sit on the bed floor with knees up, others on a cab seat. */
export function sitPose(p: Pose, t: number, driver: boolean, seed: number): Pose {
  const j = 0.012 * Math.sin(t * 9 + seed * 5) + 0.008 * Math.sin(t * 14.3 + seed);
  p.hips.set(0, 0.12 + j, 0); p.hipsQ.copy(rot(0, -0.12)); p.chestQ.copy(rot(0, 0.02 + j)); p.headQ.copy(rot(0.35 * Math.sin(t * 0.5 + seed * 3), 0.04 - j * 2));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.ankle[i].set(0.13 * s, driver ? -0.2 : 0.085, driver ? 0.52 : 0.36 + 0.06 * i); p.footQ[i].copy(rot(0.15 * s, driver ? -0.35 : 0)); p.knee[i].set(0.25 * s, 1, 0.5); }
  p.elbow[0].set(0.7, -0.8, -0.1); p.elbow[1].set(-0.7, -0.8, -0.1);
  if (driver) { p.hold[0] = p.hold[1] = 0; for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].set(0.155 * s, 0.5, 0.36); p.freeQ[i].copy(handQuat(i, V(-0.35 * s, 0.2, 0.9), V(0, 0.95, -0.3))); } }
  else carry(p, -0.12, 0.42, 0.2, V(0.12, 0.98, 0.18));
  return p;
}

/** Standing at the mounted gun: hands on the spade grips at `grip`, body behind it. */
export function gunnerPose(p: Pose, grip: Vector3, t: number): Pose {
  p.hips.set(0, 0.9, 0); p.hipsQ.copy(rot(0, 0.1)); p.chestQ.copy(rot(0, 0.26 + 0.01 * Math.sin(t * 2))); p.headQ.copy(rot(0, 0.05));
  p.ankle[0].set(0.19, 0.085, 0.06); p.ankle[1].set(-0.19, 0.085, -0.14); p.footQ[0].copy(rot(0.25, 0)); p.footQ[1].copy(rot(-0.35, 0)); p.knee[0].set(0.25, 0, 1); p.knee[1].set(-0.25, 0, 1);
  p.hold[0] = p.hold[1] = 0; p.elbow[0].set(0.9, -0.5, -0.2); p.elbow[1].set(-0.9, -0.5, -0.2);
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].copy(grip).add(V(0.09 * s, 0, -0.08)); p.freeQ[i].copy(handQuat(i, V(-0.1 * s, 0.1, 1), V(0, 1, 0))); }
  return p;
}

/** Both hands on top of the head, elbows out. `y`, `z`: centre of the skull. */
function handsOnHead(p: Pose, y: number, z: number, t: number, tilt = 0) {
  p.hold[0] = p.hold[1] = 0;
  const j = 0.004 * Math.sin(t * 5.3) + 0.003 * Math.sin(t * 8.1), up = V(0, Math.cos(tilt), Math.sin(tilt)), fwd = V(0, -Math.sin(tilt), Math.cos(tilt));
  for (const i of [0, 1]) {
    const s = i ? -1 : 1;
    p.free[i].set(s * 0.135, y, z).addScaledVector(up, 0.115 + j).addScaledVector(fwd, -0.03);
    p.freeQ[i].copy(handQuat(i, V(-s * 0.95, 0, 0).addScaledVector(up, 0.12).addScaledVector(fwd, -0.25), fwd.clone().negate())); p.elbow[i].copy(V(s, 0, 0).addScaledVector(fwd, 0.35).addScaledVector(up, -0.15));
  }
}
const nervous = (t: number) => 0.22 * Math.sin(t * 0.7) + 0.08 * Math.sin(t * 1.9);

/** Hostage on both knees, hands on head. */
export function kneelPose(p: Pose, t: number): Pose {
  const b = 0.006 * Math.sin(t * 2.6);
  p.hips.set(0, 0.475, -0.02); p.hipsQ.copy(rot(0, 0.03)); p.chestQ.copy(rot(0, 0.09 + b)); p.headQ.copy(rot(nervous(t), 0.16));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.ankle[i].set(0.12 * s, 0.1, -0.41); p.footQ[i].copy(rot(-0.1 * s, 1.25)); p.knee[i].set(0.12 * s, -0.7, 1); }
  handsOnHead(p, 1.175 + b, 0.09, t); return p;
}
/** Hostage held upright in front of a terrorist. */
export function heldPose(p: Pose, t: number): Pose {
  const b = 0.006 * Math.sin(t * 2.9);
  p.hips.set(0.01 * Math.sin(t * 1.1), 0.95, 0); p.hipsQ.copy(rot(0, -0.03)); p.chestQ.copy(rot(0, -0.04 + b)); p.headQ.copy(rot(nervous(t), 0.05));
  p.ankle[0].set(0.12, 0.085, 0.05); p.ankle[1].set(-0.12, 0.085, -0.05); p.footQ[0].copy(rot(0.2, 0)); p.footQ[1].copy(rot(-0.25, 0)); p.knee[0].set(0.15, 0, 1); p.knee[1].set(-0.15, 0, 1);
  // Wrists tied in front, elbows in: nothing of the hostage sticks out past the shoulders.
  p.hold[0] = p.hold[1] = 0; for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].set(0.05 * s, 1.0 + b, 0.27); p.freeQ[i].copy(handQuat(i, V(-0.25 * s, -0.35, 1), V(0, 1, 0.3))); p.elbow[i].set(0.4 * s, -0.8, -0.7); }
  return p;
}
/** Hostage curled up on the ground, arms over the head. */
export function duckPose(p: Pose, t: number): Pose {
  const b = 0.008 * Math.sin(t * 3.4);
  p.hips.set(0, 0.3, -0.2); p.hipsQ.copy(rot(0, 0.95)); p.chestQ.copy(rot(0.04, 1.42 + b)); p.headQ.copy(rot(0.1, 1.75));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.ankle[i].set(0.13 * s, 0.08, -0.33); p.footQ[i].copy(rot(-0.1 * s, 1.35)); p.knee[i].set(0.2 * s, -0.25, 1); }
  handsOnHead(p, 0.24, 0.36, t, 1.6); for (const i of [0, 1]) p.elbow[i].set(i ? -1 : 1, 0, 0.1); return p;
}
/** Hostage walking with hands on head. */
export function marchPose(p: Pose, phase: number, speed: number, t: number): Pose { runPose(p, phase, speed); p.chestQ.copy(rot(0, 0.16)); p.headQ.copy(rot(0, 0.2)); handsOnHead(p, p.hips.y + 0.69, 0.1, t, 0.15); return p; }
/** Hostage in a seat or on the load bed, wrists together in the lap. */
export function boundPose(p: Pose, t: number, seed: number): Pose {
  sitPose(p, t, false, seed); p.hold[0] = p.hold[1] = 0; p.headQ.copy(rot(0.3 * Math.sin(t * 0.4 + seed * 2), 0.28));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].set(0.045 * s, 0.36, 0.3); p.freeQ[i].copy(handQuat(i, V(-0.2 * s, -0.25, 1), V(0, 1, 0.2))); } return p;
}
/** The Broker among the crew: at ease, hands behind the back. */
export function easePose(p: Pose, t: number): Pose {
  idlePose(p, t); p.hold[0] = p.hold[1] = 0; p.chestQ.copy(rot(0.05 * Math.sin(t * 0.4), -0.04)); p.headQ.copy(rot(0.25 * Math.sin(t * 0.31), 0));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].set(0.05 * s, 0.97, -0.2); p.freeQ[i].copy(handQuat(i, V(-0.8 * s, -0.5, 0), V(0, 0, -1))); p.elbow[i].set(0.9 * s, -0.2, -0.6); }
  return p;
}
const _t = new Quaternion();
/** Pistol in the back of the belt, where nobody in front can see it. Call after the pose is set. */
export function tuck(p: Pose): Pose { p.gun.set(-0.05, 0.13, -0.195).applyQuaternion(p.hipsQ).add(p.hips); p.gunQ.copy(p.hipsQ).multiply(_t.setFromUnitVectors(Z, V(0.35, -1, 0.12).normalize())); return p; }
/** The Broker has noticed the scope on him: still on his knees, one hand up, the pistol in the other beside the hip. */
export function drawPose(p: Pose, t: number): Pose {
  kneelPose(p, t); p.hipsQ.copy(rot(-0.12, 0.05)); p.chestQ.copy(rot(-0.16, 0.12)); p.headQ.copy(rot(0.04, 0.02));
  p.hold[1] = 1; p.gun.set(-0.33, 0.66, 0.12); p.gunQ.setFromUnitVectors(Z, V(0.05, -0.35, 0.95).normalize()); p.elbow[1].set(-0.7, -0.2, -1); return p;
}
/** Freed: on their feet, some of them waving toward the ridge. */
export function freedPose(p: Pose, t: number, wave: boolean): Pose {
  idlePose(p, t); p.hold[0] = p.hold[1] = 0; p.chestQ.copy(rot(0, 0.02)); p.headQ.copy(rot(0.06 * Math.sin(t * 0.5), -0.06));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].set(0.27 * s, 0.83, 0.04); p.freeQ[i].copy(handQuat(i, V(0.06 * s, -1, 0.1), V(0, 0, 1))); p.elbow[i].set(0.5 * s, 0, -1); }
  if (wave) { const w = 0.16 * Math.sin(t * 6.5); p.free[1].set(-0.3 + w, 1.88, 0.12); p.freeQ[1].copy(handQuat(1, V(w * 1.5, 1, 0), V(1, 0, 0))); p.elbow[1].set(-1, 0.1, 0.1); }
  return p;
}
/** Terrorist behind a hostage who stands `side` metres to the left and half a step ahead: left hand on the hostage, rifle in the other. */
export function shieldPose(p: Pose, side: number, ahead: number, t: number, kick: number): Pose {
  aimPose(p, 0.066, 0.06, t, kick); p.hipsQ.copy(rot(-0.1, 0.04)); p.chestQ.copy(rot(-0.12, 0.05)); p.headQ.copy(rot(0, 0.04, -0.06)); p.gun.x -= 0.05;
  p.hold[0] = 0; p.free[0].set(side - 0.17, 1.4, ahead - 0.1); p.freeQ[0].copy(handQuat(0, V(0.5, -0.1, 1), V(-0.6, 0.7, 0.3))); p.elbow[0].set(0.7, -0.8, -0.3); return p;
}

/** Slings the weapon across the back, for a man with his hands full. Call last. */
export function sling(p: Pose): Pose {
  p.hold[0] = p.hold[1] = 0; p.gun.set(-0.1, 0.13, -0.19).applyQuaternion(p.chestQ).add(p.hips);
  p.gunQ.copy(basisQuat(V(0.42, 0.9, 0.02).applyQuaternion(p.chestQ), V(0, 0, -1).applyQuaternion(p.chestQ))); return p;
}
/** Eyes on something far off through binoculars. */
export function glassPose(p: Pose, pitch: number, t: number): Pose {
  idlePose(p, t); p.hipsQ.copy(rot(0, 0.02)); p.chestQ.copy(rot(0, 0.03 - pitch * 0.3 + 0.008 * Math.sin(t * 1.7))); p.headQ.copy(rot(0, 0.03 - pitch));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.free[i].set(0.105 * s, p.hips.y + 0.6, 0.1); p.freeQ[i].copy(handQuat(i, V(-0.42 * s, 0.75, 0.5), V(-0.35 * s, 0.35, -0.85))); p.elbow[i].set(0.75 * s, -0.9, 0.15); }
  return sling(p);
}
/** Lets the left arm hang: the pistol needs only one hand. `side`: how far out it hangs. */
export function pistolPose(p: Pose, side = 0.27): Pose {
  p.hold[0] = 0; p.free[0].set(side, p.hips.y - 0.1, 0.06); p.freeQ[0].copy(handQuat(0, V(0.05, -1, 0.15), V(0, 0, 1))); p.elbow[0].set(0.6, 0, -1); return p;
}
/** Pistol arm out straight. */
export function pistolAim(p: Pose, pitch: number, crouch: number, t: number, kick = 0): Pose {
  aimPose(p, pitch, crouch, t); p.gun.set(-0.13, p.hips.y + 0.54 + Math.sin(pitch) * 0.5 + kick * 0.03, 0.55 - kick * 0.05); p.elbow[1].set(-0.7, -0.8, 0); return pistolPose(p, 0.25);
}
/** Officer giving orders: the left arm points and beckons, the pistol hangs in the other hand. */
export function orderPose(p: Pose, t: number): Pose {
  idlePose(p, t); const beat = Math.sin(t * 5.2), way = 0.3 * Math.sin(t * 0.9);
  p.hipsQ.copy(rot(0.05, 0.02)); p.chestQ.copy(rot(0.18 + way * 0.4, 0.02)); p.headQ.copy(rot(0.3 + way, 0.02));
  p.gun.set(-0.27, 0.93, 0.12); p.gunQ.setFromUnitVectors(Z, V(-0.1, -0.85, 0.5).normalize()); p.elbow[1].set(-0.7, -0.3, -1); p.hold[1] = 1;
  p.hold[0] = 0; p.free[0].set(0.56 + way * 0.2, 1.5 + 0.07 * beat, 0.34 - way * 0.2); p.freeQ[0].copy(handQuat(0, V(0.85 + way * 0.4, 0.12 + 0.25 * beat, 0.5), V(0, 1, 0))); p.elbow[0].set(0.6, -1, -0.2); return p;
}
/** Kneeling over a small fire and feeding it pages. */
export function burnPose(p: Pose, t: number): Pose {
  p.hips.set(0, 0.42, -0.08); p.hipsQ.copy(rot(0, 0.2)); p.chestQ.copy(rot(0.08 * Math.sin(t * 0.9), 0.42 + 0.03 * Math.sin(t * 2.1))); p.headQ.copy(rot(0.1 * Math.sin(t * 0.7), 0.62));
  for (const i of [0, 1]) { const s = i ? -1 : 1; p.ankle[i].set(0.13 * s, 0.1, -0.44); p.footQ[i].copy(rot(-0.1 * s, 1.25)); p.knee[i].set(0.14 * s, -0.7, 1); }
  const k = Math.max(0, Math.sin(t * 2.4)); p.elbow[0].set(0.8, -0.5, -0.4); p.elbow[1].set(-0.8, -0.5, -0.4);
  p.free[0].set(0.17, 0.5, 0.36); p.free[1].set(-0.12 + 0.2 * (1 - k), 0.42 + 0.13 * Math.sin(k * Math.PI), 0.38 + 0.06 * k);
  for (const i of [0, 1]) p.freeQ[i].copy(handQuat(i, V(i ? 0.3 : -0.3, -0.55, 0.8), V(0, 0.6, 0.8)));
  return sling(p);
}
/** Seconds between two blows with the rifle butt, and when in that time it lands. */
export const BLOW = { every: 1.5, lands: 0.62 };
/** Standing and beating something on a crate, a little to the left, with the butt of the rifle. */
export function smashPose(p: Pose, t: number): Pose {
  const u = (t % BLOW.every) / BLOW.every, fall = 0.12, k = u < BLOW.lands - fall ? smoothstep(0, 0.45, u) : u < BLOW.lands ? (BLOW.lands - u) / fall : 0;
  idlePose(p, 0); p.hips.set(0, 0.93, 0.02 - 0.05 * k); p.hipsQ.copy(rot(0.1, 0.04)); p.chestQ.copy(rot(0.2, lerp(0.34, -0.06, k))); p.headQ.copy(rot(0.3, 0.3));
  p.gun.set(lerp(0.2, 0.02, k), lerp(1.53, 1.6, k), lerp(0.45, 0.33, k)); p.gunQ.copy(basisQuat(V(-0.12, lerp(0.5, 0.85, k), lerp(-0.85, -0.5, k)), V(1, 0, 0)));
  p.elbow[0].set(0.8, -0.4, 0.1); p.elbow[1].set(-0.9, -0.4, 0); p.hold[0] = p.hold[1] = 1; return p;
}

/** Limp end states. variant picks how the body lands. */
export function deadPose(p: Pose, variant: number): Pose {
  const back = variant % 2 === 0, s = variant % 4 < 2 ? 1 : -1;
  p.hips.set(0, 0.12, back ? -0.35 : 0.35);
  const pitch = back ? -1.5 : 1.52;
  p.hipsQ.copy(rot(0.25 * s, pitch, 0.18 * s)); p.chestQ.copy(rot(-0.15 * s, pitch * 0.98, 0.3 * s)); p.headQ.copy(rot(0.5 * s, pitch * 0.95, 0.5 * s));
  const f = back ? 1 : -1;
  p.ankle[0].set(0.26, 0.09, p.hips.z + f * 0.72); p.ankle[1].set(-0.1, 0.08, p.hips.z + f * 0.84);
  p.footQ[0].copy(rot(0.7, back ? -0.9 : 1.4)); p.footQ[1].copy(rot(-0.6, back ? -0.9 : 1.4));
  p.knee[0].set(0.8, 0.5, 0.2); p.knee[1].set(-0.5, 0.4, 0.1); p.elbow[0].set(1, 0.1, -0.4); p.elbow[1].set(-1, 0.1, 0.2);
  p.hold[0] = 0; p.hold[1] = 0;
  p.free[0].set(0.62, 0.05, p.hips.z - f * 0.5); p.free[1].set(-0.38, 0.05, p.hips.z - f * 0.1 * s);
  p.freeQ[0].copy(handQuat(0, V(0.7, 0, -f * 0.5), V(0.3, 0, 1))); p.freeQ[1].copy(handQuat(1, V(-0.5, 0, f * 0.5), V(0.4, 0, 1)));
  p.gun.set(0.55 * s, 0.04, 0.3); p.gunQ.copy(rot(1.2 * s, 0.02, 1.5));
  return p;
}

const BIND_D = [V(0.6222, -0.7828, 0), V(-0.6222, -0.7828, 0)];
const _x = V(), _y = V(), _z = V();
/** Hand rotation from the finger direction and the axis the hand is wrapped around (thumb end). */
export function handQuat(i: number, d: Vector3, thumb: Vector3): Quaternion {
  return basisQuat(d, thumb).multiply(basisQuat(BIND_D[i], Z).invert());
}
/** Quaternion whose Z axis is d and whose X axis leans toward hint. */
export function basisQuat(d: Vector3, hint: Vector3, out = new Quaternion()): Quaternion {
  _z.copy(d).normalize(); _x.copy(hint).addScaledVector(_z, -hint.dot(_z));
  if (_x.lengthSq() < 1e-6) _x.set(_z.y, _z.z, _z.x).addScaledVector(_z, -(_z.y * _z.x + _z.z * _z.y + _z.x * _z.z));
  _x.normalize(); _y.crossVectors(_z, _x);
  const m = [_x.x, _y.x, _z.x, _x.y, _y.y, _z.y, _x.z, _y.z, _z.z], tr = m[0] + m[4] + m[8];
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return out.set((m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4); }
  if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return out.set(s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s); }
  if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return out.set((m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s); }
  const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return out.set((m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s);
}
export { BIND_D };
void clamp;
