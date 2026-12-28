// Raymarches 16 smoke puffs into one lit atlas.
// R = sunlight from upper left behind the viewer, G = skylight from above, B = light passing through from behind, A = opacity.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { noise3 } from './lib/geo.mjs';

const N = 4, S = 192, STEPS = 40;
function frame(f) {
  const seed = f * 13.7, out = new Uint8Array(S * S * 4), G = 56, vol = new Float32Array(G ** 3);
  const fbm = (x, y, z) => { let a = 0.5, s = 0; for (let i = 0; i < 5; i++) { s += a * (1 - 2 * Math.abs(noise3(x, y, z))); a *= 0.52; x = x * 2.03 + 5; y = y * 2.03 + 3; z = z * 2.03 + 9; } return s; };
  for (let k = 0; k < G; k++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i / (G - 1)) * 2 - 1, y = (j / (G - 1)) * 2 - 1, z = (k / (G - 1)) * 2 - 1;
    const n = fbm(x * 1.9 + seed, y * 1.9 + seed * 0.7, z * 1.9), r = Math.hypot(x, y, z);
    vol[(k * G + j) * G + i] = Math.max(0, Math.min(1, (0.62 - r + n * 0.42) * 3.6));
  }
  const at = (x, y, z) => { const a = ((x + 1) / 2) * (G - 1), b = ((y + 1) / 2) * (G - 1), c = ((z + 1) / 2) * (G - 1); if (a < 0 || b < 0 || c < 0 || a >= G - 1 || b >= G - 1 || c >= G - 1) return 0; const i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, q = (K, J) => { const o = (K * G + J) * G + i; return vol[o] * (1 - u) + vol[o + 1] * u; }; return (q(k, j) * (1 - v) + q(k, j + 1) * v) * (1 - w) + (q(k + 1, j) * (1 - v) + q(k + 1, j + 1) * v) * w; };
  const occ = (x, y, z, d, sig) => { let s = 0; for (let i = 1; i <= 7; i++) s += at(x + d[0] * i * 0.13, y + d[1] * i * 0.13, z + d[2] * i * 0.13); return Math.exp(-s * 0.13 * sig); };
  const norm = (v) => { const l = Math.hypot(...v); return v.map((q) => q / l); };
  const sun = norm([-0.75, 0.42, 0.5]), up = norm([0.05, 1, 0.25]), back = norm([-0.12, 0.2, -1]);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = ((i + 0.5) / S) * 2 - 1, y = 1 - ((j + 0.5) / S) * 2; let T = 1, a = 0, b = 0, c = 0;
    for (let k = 0; k < STEPS && T > 0.01; k++) {
      const z = 1 - ((k + 0.5) / STEPS) * 2, d = at(x, y, z); if (d < 0.004) continue;
      const o = Math.exp(-d * (2 / STEPS) * 7.5), w = T * (1 - o); T *= o;
      a += w * occ(x, y, z, sun, 4.2); b += w * occ(x, y, z, up, 2.6); c += w * occ(x, y, z, back, 3.2);
    }
    const A = 1 - T, q = (j * S + i) * 4, s = A > 1e-3 ? 1 / A : 0, edge = Math.min(1, (1 - Math.max(Math.abs(x), Math.abs(y))) * 9);
    out.set([a * s, b * s, c * s, A * edge].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), q);
  }
  return out;
}
if (isMainThread) {
  const all = new Uint8Array((N * S) ** 2 * 4), W = 5;
  await Promise.all(Array.from({ length: W }, (_, w) => new Promise((ok, bad) => { new Worker(new URL(import.meta.url), { workerData: { w, W } }).on('message', ({ f, px }) => { const fx = (f % N) * S, fy = Math.floor(f / N) * S; for (let y = 0; y < S; y++) all.set(px.subarray(y * S * 4, (y + 1) * S * 4), ((fy + y) * N * S + fx) * 4); }).on('error', bad).on('exit', ok); })));
  await sharp(all, { raw: { width: N * S, height: N * S, channels: 4 } }).png({ compressionLevel: 9 }).toFile(new URL('../public/assets/tex/puffs.png', import.meta.url).pathname);
  console.log('puffs.png done');
} else for (let f = workerData.w; f < N * N; f += workerData.W) parentPort.postMessage({ f, px: frame(f) });
