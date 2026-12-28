// The night sky over the jungle: moon, stars and thin cloud, worked out instead of photographed.
import { tsl, type N } from '../core/tsl.ts';
import { atmos } from './atmosphere.ts';

const { vec2, vec3, float, Fn, If, mix, smoothstep, pow, max, dot, floor, fract, sin, length, mx_fractal_noise_float } = tsl;
const TOP = [0.0022, 0.0042, 0.0105], MID = [0.0075, 0.0135, 0.027], LOW = [0.0165, 0.026, 0.039];

/** Colours of the air along the horizon, for `setHaze`: a little brighter under the moon. */
export function nightHaze(steps = 32): number[][] {
  const moon = Math.atan2(atmos.sunDir.z, atmos.sunDir.x);
  return Array.from({ length: steps }, (_, i) => { const a = ((i + 0.5) / steps - 0.5) * 2 * Math.PI, k = 1 + 0.7 * Math.max(0, Math.cos(a - moon)) ** 3; return LOW.map((v) => v * k); });
}

/** Light arriving from a direction above the horizon. With `blur`, only the broad glow: moon and stars would sparkle in reflections. */
export const nightSky = (d: N, blur: N): N => Fn(() => {
  const y = max(d.y, 0).toVar(), toMoon = max(dot(d, atmos.uSunDir), 0).toVar();
  const col = mix(vec3(...LOW), vec3(...MID), smoothstep(0, 0.2, y)).toVar(); col.assign(mix(col, vec3(...TOP), smoothstep(0.12, 0.85, y)));
  col.addAssign(vec3(0.42, 0.55, 0.8).mul(pow(toMoon, 5).mul(0.012).add(pow(toMoon, 60).mul(0.03))));
  If(blur.lessThan(0.5), () => {
    const p = d.xz.div(y.add(0.22)).toVar(), cloud = smoothstep(0.02, 0.62, mx_fractal_noise_float(vec3(p.mul(1.15).add(atmos.uTime.mul(0.004)), 3.1), 4)).mul(smoothstep(0.02, 0.2, y)).toVar();
    // Stars sit in the cells of a grid laid over the dome; few cells have a bright one.
    for (const [grid, share] of [[70, 0.86], [150, 0.82]]) {
      const q = d.xz.div(y.add(1)).mul(grid).toVar(), id = floor(q).toVar(), h = fract(sin(vec3(dot(id, vec2(12.99, 78.23)), dot(id, vec2(39.35, 11.14)), dot(id, vec2(73.16, 52.24)))).mul(43758.55)).toVar();
      const far = length(fract(q).sub(h.xy.mul(0.7).add(0.15))), bright = smoothstep(share, 1, h.z).toVar(), blink = sin(atmos.uTime.mul(h.x.mul(2).add(1.6)).add(h.y.mul(40))).mul(0.18).add(0.82);
      col.addAssign(mix(vec3(0.72, 0.82, 1), vec3(1, 0.84, 0.66), h.x).mul(smoothstep(0.13, 0, far)).mul(bright.mul(bright).mul(0.75)).mul(blink).mul(cloud.mul(0.95).oneMinus()).mul(smoothstep(0.02, 0.16, y)));
    }
    col.assign(mix(col, vec3(0.017, 0.024, 0.037).mul(pow(toMoon, 8).mul(5).add(0.8)), cloud.mul(0.72)));
    // Moon: four times its real size, with darker seas.
    const across = d.sub(atmos.uSunDir), seas = mx_fractal_noise_float(across.mul(90), 3).mul(0.5).add(0.5);
    col.addAssign(vec3(1, 0.97, 0.88).mul(smoothstep(0.9997, 0.99976, toMoon)).mul(mix(float(0.75), float(1.7), smoothstep(0.25, 0.75, seas))).mul(cloud.mul(0.6).oneMinus()));
  });
  return col;
})();
