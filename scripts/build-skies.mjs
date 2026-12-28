// Turns the HDR panoramas in assets-raw/sky into small files that keep the full range of brightness.
// <map>_c.webp: colour, sRGB. <map>_g.webp: brightness, log2, one grey level per block of 8 x 8 pixels. Radiance = colour * 2^(grey * SPAN + LOW).
// The panorama is turned so that its sun stands where the sun of that map stands, and only the part above the horizon is kept.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const RAW = new URL('../assets-raw/sky/', import.meta.url).pathname, OUT = new URL('../public/assets/sky/', import.meta.url).pathname;
const LOW = -7, SPAN = 13, BLOCK = 8, PEAK = 60, DEG = Math.PI / 180;
/** `sun`: height and direction in the game, as in src/lighting/mood.ts. `from`: height of the sun in the photo, and its place from 0 to 1. `vivid`: richer colours. `tint`: takes out a colour cast. */
const SKIES = {
  desert: { file: 'qwantani_late_afternoon_puresky', sun: [19.1, 24], from: [19.1, 0.6001], vivid: 1.6 },
  ship: { file: 'kloofendal_48d_partly_cloudy_puresky', sun: [47.9, 50], from: [47.9, 0.595], vivid: 1.25 },
  // The real sun is a little too low: the town would shade the whole yard. The lowest part of the sky is stretched to lift it.
  warehouse: { file: 'table_mountain_2_puresky', sun: [12.5, 63], from: [7.3, 0.6382], vivid: 1.2, tint: [1.06, 0.93, 1.03] },
};
const WIDTH = 4096, TOP = 90, BOTTOM = -2.5, HEIGHT = 1056;

/** Reads a run-length encoded Radiance file. */
async function hdr(name) {
  const b = await readFile(`${RAW}${name}.hdr`); let p = b.indexOf('\n\n') + 2; const end = b.indexOf('\n', p), [, h, , w] = b.toString('latin1', p, end).split(' '), H = +h, W = +w; p = end + 1;
  const data = new Float32Array(W * H * 3), line = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (b[p] !== 2 || b[p + 1] !== 2) throw new Error(`${name}: unexpected encoding`); p += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < W;) { let n = b[p++]; if (n > 128) { n -= 128; line.fill(b[p++], c * W + x, c * W + x + n); x += n; } else { line.set(b.subarray(p, p + n), c * W + x); p += n; x += n; } }
    for (let x = 0; x < W; x++) { const e = line[3 * W + x], f = e ? 2 ** (e - 136) : 0; for (let c = 0; c < 3; c++) data[(y * W + x) * 3 + c] = line[c * W + x] * f; }
  }
  return { W, H, data };
}
/** Colour at a place given from 0 to 1, blended between the four nearest pixels. */
function sample({ W, H, data }, u, v, out) {
  const x = (((u % 1) + 1) % 1) * W - 0.5, y = Math.min(H - 1, Math.max(0, v * H - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, y1 = Math.min(H - 1, y0 + 1), a = (x0 + W) % W, b = (x0 + 1) % W;
  for (let c = 0; c < 3; c++) out[c] = (data[(y0 * W + a) * 3 + c] * (1 - fx) + data[(y0 * W + b) * 3 + c] * fx) * (1 - fy) + (data[(y1 * W + a) * 3 + c] * (1 - fx) + data[(y1 * W + b) * 3 + c] * fx) * fy;
}
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

async function write(name, W, H, px, quality) {
  const gw = W / BLOCK, gh = H / BLOCK, peak = new Float32Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3, g = Math.floor(y / BLOCK) * gw + Math.floor(x / BLOCK); peak[g] = Math.max(peak[g], px[i], px[i + 1], px[i + 2]); }
  // Each block also covers its neighbours, because the game blends between blocks.
  const grey = new Uint8Array(gw * gh); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m = Math.max(m, peak[Math.min(gh - 1, Math.max(0, y + j)) * gw + ((x + i + gw) % gw)]); grey[y * gw + x] = Math.min(255, Math.max(0, Math.ceil(((Math.log2(Math.max(m, 1e-4)) - LOW) / SPAN) * 255))); }
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = (x + 0.5) / BLOCK - 0.5, gy = Math.min(gh - 1, Math.max(0, (y + 0.5) / BLOCK - 0.5)), x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, y1 = Math.min(gh - 1, y0 + 1), a = (x0 + gw) % gw, b = (x0 + 1) % gw;
    const g = (grey[y0 * gw + a] * (1 - fx) + grey[y0 * gw + b] * fx) * (1 - fy) + (grey[y1 * gw + a] * (1 - fx) + grey[y1 * gw + b] * fx) * fy, k = 2 ** -((g / 255) * SPAN + LOW), i = (y * W + x) * 3;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(srgb(Math.min(1, px[i + c] * k)) * 255);
  }
  const col = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality, smartSubsample: true, effort: 5 }).toBuffer(), gain = await sharp(Buffer.from(grey), { raw: { width: gw, height: gh, channels: 1 } }).webp({ lossless: true }).toBuffer();
  await writeFile(`${OUT}${name}_c.webp`, col); await writeFile(`${OUT}${name}_g.webp`, gain); console.log(name, `${W} x ${H}`, `${Math.round((col.length + gain.length) / 1024)} KB`);
}

await mkdir(OUT, { recursive: true });
const haze = {}, rgb = [0, 0, 0];
for (const [map, { file, sun, from, vivid, tint = [1, 1, 1] }] of Object.entries(SKIES)) {
  const src = await hdr(file), px = new Float32Array(WIDTH * HEIGHT * 3), at = Math.atan2(Math.sin(sun[1] * DEG), -Math.cos(sun[1] * DEG)) / (2 * Math.PI) + 0.5;
  const lift = (e) => (e < sun[0] ? (e * from[0]) / sun[0] : from[0] + ((e - sun[0]) * (90 - from[0])) / (90 - sun[0]));
  const look = (u, v) => { sample(src, u, v, rgb); for (let c = 0; c < 3; c++) rgb[c] *= tint[c]; const l = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722; for (let c = 0; c < 3; c++) rgb[c] = Math.max(0, l + (rgb[c] - l) * vivid); };
  for (let y = 0; y < HEIGHT; y++) { const e = lift(TOP + ((y + 0.5) / HEIGHT) * (BOTTOM - TOP)); for (let x = 0; x < WIDTH; x++) { look((x + 0.5) / WIDTH - at + from[1], (90 - e) / 180); for (let c = 0; c < 3; c++) px[(y * WIDTH + x) * 3 + c] = Math.min(PEAK, rgb[c]); } }
  await write(map, WIDTH, HEIGHT, px, 95);
  // Colour of the air along the horizon, all the way round, for the haze over distant ground.
  const N = 32, ring = Array.from({ length: N }, () => [0, 0, 0]); let w = 0;
  for (let e = 0.4; e < 3.2; e += 0.2, w++) for (let i = 0; i < N; i++) for (let k = 0; k < 16; k++) { look((i + (k + 0.5) / 16) / N - at + from[1], (90 - lift(e)) / 180); for (let c = 0; c < 3; c++) ring[i][c] += Math.min(6, rgb[c]) / 16; }
  haze[map] = ring.map((p, i) => p.map((v, c) => +((0.5 * v + 0.25 * ring[(i + 1) % N][c] + 0.25 * ring[(i + N - 1) % N][c]) / w).toFixed(4)));
}
{ // The inside of a real warehouse, all round. Only light and reflections use it, so it can be small.
  const src = await hdr('empty_warehouse_01'), W = 1024, H = 512, f = src.W / W, px = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += Math.min(PEAK, src.data[((y * f + j) * src.W + x * f + i) * 3 + c]); px[(y * W + x) * 3 + c] = s / (f * f); }
  await write('hall', W, H, px, 90);
}
await writeFile(`${OUT}haze.json`, JSON.stringify(haze)); console.log(Object.entries(haze).map(([m, r]) => `${m}: ${r.filter((_, i) => i % 4 === 0).map((p) => p.map((v) => v.toFixed(2)).join('/')).join(' ')}`).join('\n'));
