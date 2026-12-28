import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix4, RepeatWrapping, RGBAFormat, Vector3 } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';

const { uniform, vec2, vec4, float, Fn, mix, exp, max, smoothstep, positionWorld, cameraPosition, clamp, abs, output, texture, atan } = tsl;

/** Sun and haze state shared by every material, the sky and the post chain. */
export const atmos = {
  sunDir: new Vector3(),
  uSunDir: uniform(new Vector3(0, 1, 0)),
  uSunColor: uniform(new Color(1, 0.8, 0.58)),
  /** Strength of the photographed sky, and of the photographed hall. */ uSky: uniform(1), uHall: uniform(1),
  /** Colour below the horizon, which lights things from beneath. */ uGround: uniform(new Color(0.62, 0.45, 0.29)),
  /** A roofed hall that is open toward +Z: two corners, and how dark it gets at the back (1 = no hall). */ uRoomLo: uniform(new Vector3(0, 0, 0)), uRoomHi: uniform(new Vector3(0, 0, 0)), uRoomDark: uniform(1),
  /** Strength of sun or moon compared with a full sun, for leaves and smoke. */ uDay: uniform(1),
  /** Night vision, 0 to 1: warm bodies stand out a little through it. */ uWarm: uniform(0),
  uFogDensity: uniform(0.000062),
  uCurVP: uniform(new Matrix4()),
  uPrevVP: uniform(new Matrix4()),
  uTime: uniform(0),
};

/** azimuth measured from -X (left of the firing line) toward +Z (behind the shooter). */
export function setSun(elevationDeg: number, azimuthDeg: number) {
  const e = (elevationDeg * Math.PI) / 180, a = (azimuthDeg * Math.PI) / 180;
  atmos.sunDir.set(-Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
  atmos.uSunDir.value.copy(atmos.sunDir);
}

/** Colour of the air along the horizon, all the way round. */
const RING = 32, ring = new DataTexture(new Uint16Array(RING * 4).fill(DataUtils.toHalfFloat(0.7)), RING, 1, RGBAFormat, HalfFloatType);
ring.wrapS = RepeatWrapping; ring.magFilter = ring.minFilter = LinearFilter; ring.needsUpdate = true;
export function setHaze(colours: number[][]) { colours.forEach((c, i) => c.forEach((v, k) => { (ring.image.data as Uint16Array)[i * 4 + k] = DataUtils.toHalfFloat(v); })); ring.needsUpdate = true; }

/** Haze for a view direction, taken from the photographed horizon there, so that far ground melts into the sky behind it. */
export const hazeColor: N = Fn(([dir]: N[]) => texture(ring, vec2(atan(dir.z, dir.x).div(6.283185).add(0.5), 0.5)).level(0).rgb.mul(atmos.uSky));

export const fogNode: N = Fn(() => {
  const rel = positionWorld.sub(cameraPosition).toVar();
  const dist = rel.length().toVar();
  const dir = rel.div(max(dist, 0.001)).toVar();
  // Exponential height fog integrated along the ray (falloff height ~140 m).
  const k = float(1 / 140);
  const dy = rel.y.mul(k);
  const base = exp(cameraPosition.y.mul(k).negate());
  const integral = abs(dy).lessThan(0.001).select(float(1), float(1).sub(exp(dy.negate())).div(dy));
  const od = atmos.uFogDensity.mul(dist).mul(base).mul(clamp(integral, 0, 8)).mul(1.9);
  const f = float(1).sub(exp(od.negate())).mul(smoothstep(0, 60, dist));
  return vec4(mix(output.rgb, hazeColor(dir), f), output.a);
})();

/** 0 outdoors, 1 deep inside the hall. */
export const indoors: N = Fn(() => {
  const p = positionWorld, a = atmos.uRoomLo, b = atmos.uRoomHi, within = smoothstep(a.x.sub(0.2), a.x.add(0.2), p.x).mul(smoothstep(b.x.add(0.2), b.x.sub(0.2), p.x)).mul(smoothstep(b.y.add(0.3), b.y.sub(0.1), p.y)).mul(smoothstep(a.z.sub(0.2), a.z.add(0.2), p.z));
  return within.mul(smoothstep(b.z.add(1.5), b.z.sub(15), p.z));
})();
/** How much of the surrounding light reaches a place: less inside the hall. */
export const skylight: N = mix(float(1), atmos.uRoomDark, indoors);

/** Motion vector for geometry that never moves: camera motion only. */
export const staticVelocity: N = Fn(() => {
  const c = atmos.uCurVP.mul(vec4(positionWorld, 1)), p = atmos.uPrevVP.mul(vec4(positionWorld, 1));
  return c.xy.div(c.w).sub(p.xy.div(p.w));
})();
