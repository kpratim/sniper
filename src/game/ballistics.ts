// Pure ballistics: no rendering imports, so tests can check it against closed-form results.
export interface P3 { x: number; y: number; z: number }

export const MUZZLE_SPEED = 850;
export const GRAVITY = 9.81;
/** Quadratic drag per metre, tuned so 600 m takes about 0.83 s. */
export const DRAG = 0.00053;
export const ZERO_RANGE = 600;
/** Scope axis above the bore. */
export const SIGHT_HEIGHT = 0.08;

export interface Shot { pos: P3; vel: P3; t: number }

/** Semi-implicit midpoint step with drag against the moving air. */
export function stepShot(s: Shot, dt: number, wind: P3, drag = DRAG, g = GRAVITY) {
  const acc = (v: P3): P3 => {
    const rx = v.x - wind.x, ry = v.y - wind.y, rz = v.z - wind.z, k = drag * Math.hypot(rx, ry, rz);
    return { x: -k * rx, y: -k * ry - g, z: -k * rz };
  };
  const v = s.vel, a = acc(v), m = { x: v.x + a.x * dt * 0.5, y: v.y + a.y * dt * 0.5, z: v.z + a.z * dt * 0.5 }, b = acc(m);
  s.pos.x += m.x * dt; s.pos.y += m.y * dt; s.pos.z += m.z * dt;
  v.x += b.x * dt; v.y += b.y * dt; v.z += b.z * dt;
  s.t += dt;
}

const CALM: P3 = { x: 0, y: 0, z: 0 };
/** Height relative to the bore line and flight time at a horizontal range, for a launch angle in radians. */
export function trajectory(range: number, angle = 0, drag = DRAG, v0 = MUZZLE_SPEED, dt = 1 / 960) {
  const s: Shot = { pos: { x: 0, y: 0, z: 0 }, vel: { x: v0 * Math.cos(angle), y: v0 * Math.sin(angle), z: 0 }, t: 0 };
  let px = 0, py = 0;
  while (s.pos.x < range && s.t < 8) { px = s.pos.x; py = s.pos.y; stepShot(s, dt, CALM, drag); }
  const f = (range - px) / (s.pos.x - px || 1);
  return { y: py + (s.pos.y - py) * f, t: s.t - dt * (1 - f), speed: Math.hypot(s.vel.x, s.vel.y) };
}

/** Bore elevation over the sight line that puts the bullet on the crosshair at the zero range. */
export function zeroAngle(range = ZERO_RANGE): number {
  let a = 0;
  for (let i = 0; i < 6; i++) a += (SIGHT_HEIGHT - trajectory(range, a).y) / range;
  return a;
}

/** The laser measures up to this many metres: a little past the camp, so that aiming over a man's shoulder at the far hills does not lift the bullet into somebody else. */
export const LASER = 670;
/** Angle to fire at so that the bullet crosses the sight line at `range` metres, while looking `pitch` up or down. */
export function launchAngle(range: number, pitch: number): number {
  const r = Math.min(range, LASER), want = SIGHT_HEIGHT + r * Math.tan(pitch); let a = pitch;
  for (let i = 0; i < 6; i++) a += (want - trajectory(r, a, DRAG, MUZZLE_SPEED, 1 / 480).y) / r;
  return a;
}

export const BASE_FOV = 50;
/** Vertical field of view, degrees, at a scope magnification. */
export const scopeFov = (zoom: number) => (2 * Math.atan(Math.tan((BASE_FOV * Math.PI) / 360) / zoom) * 180) / Math.PI;
/** Screen pixels covered by one milliradian at the centre of the view. */
export const pixelsPerMil = (fovDeg: number, height: number) => (height / 2 / Math.tan((fovDeg * Math.PI) / 360)) * Math.tan(0.001);
