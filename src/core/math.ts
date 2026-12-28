export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach toward a target. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));

export type Rng = () => number;
export function rng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = new Uint8Array(512);
const G = new Float32Array(512);
{
  const r = rng(1337);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) { P[i] = p[i & 255]; G[i] = (P[i] / 255) * 2 - 1; }
}
/** Value noise in [-1, 1] with quintic interpolation. */
export function noise2(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const X = xi & 255, Y = yi & 255, a = P[X] + Y, b = P[X + 1] + Y;
  const g00 = G[P[a & 511] & 511], g10 = G[P[b & 511] & 511], g01 = G[P[(a + 1) & 511] & 511], g11 = G[P[(b + 1) & 511] & 511];
  return lerp(lerp(g00, g10, u), lerp(g01, g11, u), v);
}
export function fbm(x: number, y: number, oct = 4): number {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; a *= 0.5; const t = x * 1.6 + y * 1.2; y = -x * 1.2 + y * 1.6; x = t + 17.3; }
  return s / n;
}
