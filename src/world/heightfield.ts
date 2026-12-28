// Analytic terrain. One pure function drives the mesh, object placement, movement and bullet impacts.
import { clamp, fbm, lerp, noise2, smoothstep } from '../core/math.ts';

export const RIDGE_HEIGHT = 40;
const APRON = 68, APRON_SLOPE = 0.085;
export const ROAD_HALF_WIDTH = 3.6;
export const roadZ = (x: number) => -620 + 5 * Math.sin(x * 0.006 + 0.4);

/** Asymmetric dune profile: long windward slope, short steep lee face. */
function dune(x: number, z: number, wave: number, seed: number): number {
  const warp = fbm(x / (wave * 2.3) + seed, z / (wave * 2.3) - seed, 2) * 0.9;
  const t = x * 0.35 / wave + z * 0.94 / wave + warp;
  const f = t - Math.floor(t);
  const p = f < 0.74 ? f / 0.74 : (1 - f) / 0.26;
  const s = p * p * (3 - 2 * p);
  const patch = smoothstep(-0.25, 0.45, fbm(x / (wave * 1.7) - seed * 2, z / (wave * 1.2) + seed, 2));
  return s * patch;
}

/** Ground of a map that is not the desert. */
export interface Ground { height: (x: number, z: number, y?: number) => number; bed: (x: number, z: number) => number }
let other: Ground | null = null;
/** Call once, before anything is built. */
export const setGround = (g: Ground | null) => { other = g; };
/** Highest place to stand on. With `y`, the highest one that is not above it, for things that fall past a ledge. */
export const heightAt = (x: number, z: number, y?: number): number => (other ? other.height(x, z, y) : desertAt(x, z));
/** Ground that a falling body lies on, without the solid things standing on it. */
export const bedAt = (x: number, z: number): number => (other ? other.bed(x, z) : desertAt(x, z));
export const inDesert = () => !other;

function desertAt(x: number, z: number): number {
  // Ridge: a long apron that tilts toward the road, so a prone shooter can see over it, then a concave fall.
  const d = Math.max(0, -z + 5 * noise2(x * 0.018, 3.1));
  const t = clamp((d - APRON) / 250);
  const top = RIDGE_HEIGHT - APRON * APRON_SLOPE;
  const ridge = d < APRON ? RIDGE_HEIGHT - d * APRON_SLOPE : top * (1 - t) ** 2.3;
  const near = smoothstep(-270, -80, z);
  const bumps = smoothstep(-2, 12, z) + smoothstep(-70, -110, z);
  let h = ridge + near * (fbm(x * 0.024 + 5, z * 0.024, 3) * (0.55 + bumps * 1.1) + fbm(x * 0.16, z * 0.16 + 4, 2) * 0.16);
  h += clamp(z / 60) * 2.5;

  // Basin
  const basin = smoothstep(-120, -300, z);
  h += basin * (fbm(x * 0.006 + 1, z * 0.006, 3) * 3.2 + fbm(x * 0.045, z * 0.045 + 8, 2) * 0.35);
  h += basin * dune(x, z, 24, 3.7) * 1.15;

  // Dune sea beyond the road
  const far = smoothstep(-690, -1100, z);
  if (far > 0) h += far * (dune(x, z, 210, 1.3) * 17 + dune(x, z, 80, 7.9) * 5 * smoothstep(-2700, -1700, z) + fbm(x * 0.0016, z * 0.0016, 3) * 16);

  // Level road bed
  const rd = Math.abs(z - roadZ(x));
  if (rd < 34) {
    const bed = roadBed(x);
    h = lerp(bed, h, smoothstep(ROAD_HALF_WIDTH + 1.2, 30, rd));
  }
  // Flatten everything past the play area so distant tiles stay cheap and calm.
  const dist = Math.hypot(x, z + 600);
  return dist > 3200 ? lerp(h, 2, smoothstep(3200, 5200, dist)) : h;
}

export const roadBed = (x: number) => 0.6 + 1.2 * noise2(x * 0.004, 7.7);

export function normalAt(x: number, z: number, e = 0.4): [number, number, number] {
  const dx = heightAt(x - e, z) - heightAt(x + e, z), dz = heightAt(x, z - e) - heightAt(x, z + e);
  const l = Math.hypot(dx, 2 * e, dz);
  return [dx / l, (2 * e) / l, dz / l];
}
