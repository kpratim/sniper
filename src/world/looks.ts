// How each kind of solid block looks. The shape stays within the block, so what you see is what stops a bullet.
import { lerp, rng } from '../core/math.ts';
import type { Block } from '../maps/layout.ts';
import type { Kit, RGB } from './kit.ts';

const PINE: RGB[] = [[0.27, 0.165, 0.08], [0.105, 0.115, 0.055], [0.2, 0.135, 0.075]], BOX: RGB[] = [[0.29, 0.175, 0.088], [0.34, 0.22, 0.12], [0.24, 0.15, 0.08]];
const STEEL: RGB[] = [[0.012, 0.07, 0.17], [0.23, 0.035, 0.016], [0.025, 0.1, 0.058], [0.25, 0.24, 0.21]], DRUM: RGB[] = [[0.03, 0.1, 0.22], [0.31, 0.06, 0.03], [0.34, 0.22, 0.03], [0.08, 0.13, 0.09]];
const JUTE: RGB = [0.31, 0.235, 0.135], GREY: RGB = [0.1, 0.108, 0.115], WHITE: RGB = [0.66, 0.67, 0.64], YELLOW: RGB = [0.44, 0.22, 0.012], BLACK: RGB = [0.022, 0.022, 0.024], PANE: RGB = [0.03, 0.045, 0.055];
const pick = <T,>(a: T[], i = 0) => a[i % a.length];

/** Wooden pallet, 14 cm high. */
export function pallet(k: Kit, w: number, d: number, tone = PINE[0]) { for (const z of [-0.44, 0, 0.44]) k.box('wood', 0, 0, z * d, w, 0.1, 0.09, tone); const n = Math.max(4, Math.round(w / 0.2)); for (let i = 0; i < n; i++) k.box('wood', (-0.5 + (i + 0.5) / n) * w, 0.1, 0, (w / n) * 0.72, 0.035, d, tone); }
/** One drum on a pallet or a shelf, placed within its block. They are drawn by `Drums`, because they can burst. */
export interface Barrel { block: Block; x: number; y: number; z: number; h: number; color: RGB }
export function drum(k: Kit, x: number, y: number, z: number, h: number, c: RGB) { const r = h * 0.325; k.rod('paint', x, y, z, r, h, c, { seg: 18 }); for (const t of [0.02, 0.34, 0.66, 0.97]) k.rod('paint', x, y + h * t - 0.012, z, r + 0.012, 0.03, c, { seg: 18 }); k.rod('paint', x + r * 0.5, y + h, z, 0.03, 0.015, GREY, { seg: 8 }); }
/** Sacks laid crosswise in layers. */
function sacks(k: Kit, w: number, h: number, d: number, seed: number) {
  const r = rng(seed), base = h > 1.1 ? 0.135 : 0; if (base) pallet(k, w, d); const nx = Math.round(w / 0.62), nz = Math.max(1, Math.round(d / 0.5)), layers = Math.round((h - base) / 0.17), lh = (h - base) / layers, sx = w / nx, sz = d / nz;
  for (let l = 0; l < layers; l++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const tone = 0.82 + r() * 0.36; k.ball('sack', (-0.5 + (i + 0.5) / nx) * w + (r() - 0.5) * 0.03, base + (l + 0.5) * lh, (-0.5 + (j + 0.5) / nz) * d + (r() - 0.5) * 0.03, [sx * 0.51, lh * 0.6, sz * 0.52], [JUTE[0] * tone, JUTE[1] * tone, JUTE[2] * tone], { square: 0.55, turn: (r() - 0.5) * 0.1 }); }
}
function container(k: Kit, b: Block) {
  const c = pick(STEEL, b.tone), { w, h, d } = b, p = 0.13, dark: RGB = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
  k.box('sheet', 0, 0.14, 0, w - 0.1, h - 0.24, d - 0.1, c); k.box('paint', 0, h - 0.1, 0, w - 0.06, 0.05, d - 0.06, c);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.box('paint', x * (w / 2 - p / 2), 0, z * (d / 2 - p / 2), p, h, p, dark); for (const y of [0, h - 0.12]) k.box('paint', x * (w / 2 - 0.09), y, z * (d / 2 - 0.08), 0.18, 0.12, 0.165, GREY); }
  for (const z of [-1, 1]) for (const y of [0, h - 0.1]) k.box('paint', 0, y, z * (d / 2 - 0.04), w, y ? 0.1 : 0.15, 0.08, dark); for (const x of [-1, 1]) for (const y of [0, h - 0.1]) k.box('paint', x * (w / 2 - 0.04), y, 0, 0.08, y ? 0.1 : 0.15, d, dark);
  // Doors with locking bars at one end
  for (const z of [-0.75, -0.3, 0.3, 0.75]) k.rod('paint', w / 2 - 0.02, 0.15, z, 0.018, h - 0.3, GREY, { seg: 6 }); k.box('paint', w / 2 - 0.03, 0.15, 0, 0.05, h - 0.27, 0.03, BLACK);
}
/** Windows along one side of a wall. */
export function windows(k: Kit, x0: number, x1: number, y: number, z: number, w: number, h: number, gap: number, frame: RGB = GREY) { const n = Math.max(1, Math.floor((x1 - x0 + gap) / (w + gap))), s = (x1 - x0) / n; for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * s; k.box('paint', x, y - 0.06, z, w + 0.12, h + 0.12, 0.05, frame); k.box('glass', x, y, z, w, h, 0.075, PANE); } }

export function dress(k: Kit, b: Block, i: number, barrels: Barrel[]) {
  const { w, h, d } = b, r = rng(i * 97 + 5); k.at(b.x, b.y, b.z, b.yaw ?? 0);
  switch (b.look) {
    case 'crate': {
      const c = pick(PINE, b.tone), many = h > 2 ? 2 : 1, ch = h / many, across = w > 1.8 ? 2 : 1;
      for (let l = 0; l < many; l++) for (let a = 0; a < across; a++) {
        const cw = w / across - 0.03, x = (a - (across - 1) / 2) * (w / across), y = l * ch, t = 0.86 + r() * 0.28, tint: RGB = [c[0] * t, c[1] * t, c[2] * t];
        for (const z of [-0.36, 0.36]) k.box('wood', x, y, z * d, cw, 0.09, 0.09, tint); k.box('wood', x, y + 0.09, 0, cw - 0.06, ch - 0.12, d - 0.06, tint); k.box('wood', x, y + ch - 0.035, 0, cw, 0.035, d, tint);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('wood', x + sx * (cw / 2 - 0.05), y + 0.09, sz * (d / 2 - 0.015), 0.1, ch - 0.125, 0.03, tint);
      }
      break;
    }
    case 'cartons': { pallet(k, w, d); const c = pick(BOX, b.tone), top = 0.4 * Math.floor((h - 0.135) / 0.4), n = Math.round(w / 0.62); k.box('carton', 0, 0.135, 0, w - 0.05, h - 0.135 - (h > 1.5 ? 0.4 : 0), d - 0.05, c); if (h > 1.5) for (let a = 0; a < n; a++) if (r() < 0.8) k.box('carton', (-0.5 + (a + 0.5) / n) * (w - 0.05), h - 0.4, (r() - 0.5) * 0.06, w / n - 0.04, 0.4, d - 0.12, c); void top; break; }
    case 'sacks': sacks(k, w, h, d, i); break;
    case 'drums': { const H = h - 0.135, rr = H * 0.34, nx = Math.max(2, Math.floor(w / (rr * 2))), nz = Math.max(1, Math.floor(d / (rr * 2) + 0.12)); for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) barrels.push({ block: b, x: (-0.5 + (a + 0.5) / nx) * w, y: 0.135, z: nz > 1 ? (-0.5 + (c + 0.5) / nz) * d : 0, h: H, color: pick(DRUM, (b.tone ?? 0) + a * 3 + c) }); break; }
    case 'container': container(k, b); break;
    case 'barrier': k.prism('concrete', 0, 0, 0, [[-d / 2, 0], [d / 2, 0], [d / 2, 0.09], [d * 0.27, 0.34], [d * 0.17, h], [-d * 0.17, h], [-d * 0.27, 0.34], [-d / 2, 0.09]], w - 0.04, [0.3, 0.29, 0.265], Math.PI / 2); for (const s of [-1, 1]) k.box('dark', s * w * 0.3, 0, 0, 0.35, 0.07, d + 0.005, BLACK); break;
    case 'column': k.box('paint', 0, 0, 0, w, h, 0.03, GREY); for (const s of [-1, 1]) k.box('paint', s * (w / 2 - 0.012), 0, 0, 0.025, h, d * 0.72, GREY); k.box('paint', 0, 0, 0, w * 1.5, 0.03, d * 1.5, GREY); k.box('paint', 0, 0, 0, w + 0.02, 1.3, d * 0.75, YELLOW); break;
    case 'wall': {
      const c: RGB = b.tone ? [0.1, 0.155, 0.17] : [0.17, 0.19, 0.195]; k.box('sheet', 0, 0, 0, w, h, d, c); const long = Math.max(w, d), n = Math.round(long / 6), along = w > d;
      if (!b.tone) { for (let a = 0; a <= n; a++) { const t = (-0.5 + a / n) * long; k.box('paint', along ? t : 0, 0, along ? 0.24 : 0, along ? 0.18 : 0.5, h, along ? 0.24 : 0.18, GREY); } for (const y of [2.2, 4.4, 6.6]) k.box('paint', 0, y, 0, along ? w : 0.42, 0.12, along ? 0.42 : d, GREY); }
      else { for (let y = 0.3; y < h - 0.2; y += 0.32) k.box('paint', 0, y, d / 2, w - 0.6, 0.05, 0.04, c); for (const s of [-1, 1]) k.box('paint', s * (w / 2 - 0.16), 0, 0.05, 0.32, h, d + 0.1, GREY); }
      break;
    }
    case 'header': k.box('sheet', 0, 0, 0, w, h, d, [0.12, 0.165, 0.18]); k.box('paint', 0, -0.12, 0, w, 0.26, d + 0.12, GREY); break;
    case 'office': {
      const c: RGB = [0.31, 0.29, 0.245]; k.box('concrete', 0, 0, 0, w, h - 0.16, d, c); k.box('concrete', 0, h - 0.16, 0, w + 0.12, 0.16, d + 0.12, [0.33, 0.33, 0.32]); windows(k, -w / 2 + 0.5, w / 2 - 2.4, 1.05, d / 2 + 0.02, 1.5, 1.2, 0.5); k.box('paint', w / 2 - 1.2, 0, d / 2 + 0.02, 1, 2.1, 0.06, [0.05, 0.12, 0.17]);
      k.railing([[w / 2, h, d / 2 - 0.4], [w / 2, h, -d / 2 + 0.3]], YELLOW); break;
    }
    case 'parapet': k.box('paint', 0, 0, 0, w, h, d * 0.5, b.y > 10 ? WHITE : [0.24, 0.26, 0.26]); k.box('paint', 0, h - 0.06, 0, w, 0.06, d + 0.06, b.y > 10 ? WHITE : YELLOW); for (let a = 0; a <= Math.round(w / 1.6); a++) k.box('paint', -w / 2 + (a / Math.round(w / 1.6)) * w, 0, -d * 0.3, 0.06, h, 0.08, GREY); break;
    case 'rack': {
      const n = Math.round(w / 3), blue: RGB = [0.03, 0.1, 0.24], orange: RGB = [0.5, 0.15, 0.02], bay = w / n;
      for (let a = 0; a <= n; a++) for (const s of [-1, 1]) k.box('paint', -w / 2 + 0.05 + (a / n) * (w - 0.1), 0, s * (d / 2 - 0.05), 0.09, h, 0.07, blue);
      for (let l = 0; l < 4; l++) for (let a = 0; a < n; a++) {
        const x = -w / 2 + (a + 0.5) * bay, y = l * 1.34 + 0.12; if (l) { for (const s of [-1, 1]) k.box('paint', x, y - 0.12, s * (d / 2 - 0.05), bay - 0.1, 0.12, 0.05, orange); k.box('wood', x, y, 0, bay - 0.1, 0.025, d - 0.12, PINE[2]); }
        for (const s of [-1, 1]) { const v = r(), gw = bay * 0.42, gh = 0.55 + r() * 0.5, gx = x + s * bay * 0.235; if (v < 0.5) k.box('carton', gx, y + 0.03, 0, gw, gh, d * 0.78, pick(BOX, Math.floor(r() * 3))); else if (v < 0.7) k.box('wood', gx, y + 0.03, 0, gw, gh * 0.85, d * 0.76, pick(PINE, Math.floor(r() * 3))); else if (v < 0.82) for (const q of [-0.25, 0.25]) barrels.push({ block: b, x: gx + q * gw * 1.05, y: y + 0.03, z: 0, h: 0.88, color: pick(DRUM, Math.floor(r() * 4)) }); }
      }
      break;
    }
    case 'reel': for (const s of [-1, 1]) k.rod('wood', 0, h / 2, s * (d / 2 - 0.04), h / 2, 0.08, PINE[2], { axis: 'z', seg: 26 }); k.rod('dark', 0, h / 2, 0, h * 0.36, d - 0.16, [0.03, 0.03, 0.035], { axis: 'z', seg: 22 }); break;
    case 'hatch': {
      const g: RGB = [0.055, 0.12, 0.085], n = Math.round(w / 2.6); k.box('paint', 0, 0, 0, w - 0.24, h - 0.36, d - 0.24, g); k.box('paint', 0, h - 0.4, 0, w - 0.1, 0.1, d - 0.1, g); for (let a = 0; a < n; a++) k.box('paint', (-0.5 + (a + 0.5) / n) * w, h - 0.3, 0, w / n - 0.05, 0.3, d, [g[0] * (0.9 + r() * 0.25), g[1] * (0.9 + r() * 0.25), g[2]]);
      for (let a = 0; a <= n * 2; a++) for (const s of [-1, 1]) k.box('paint', (-0.5 + a / (n * 2)) * (w - 0.4), 0, s * (d / 2 - 0.08), 0.07, h - 0.4, 0.12, g); break;
    }
    case 'house': {
      k.box('paint', 0, 0, 0, w, h - 0.1, d, WHITE); k.box('paint', 0, h - 0.1, 0, w + 0.1, 0.1, d + 0.1, GREY); const f = d / 2 + 0.012;
      for (let x = -w / 2 + 1.3; x < w / 2 - 1; x += 1.75) if (Math.abs(x - 3) > 0.9) { k.rod('paint', x, 1.65, f, 0.24, 0.05, GREY, { axis: 'z', seg: 18 }); k.rod('glass', x, 1.65, f + 0.01, 0.185, 0.06, PANE, { axis: 'z', seg: 18 }); }
      k.box('paint', 3, 0.18, f, 0.86, 1.95, 0.06, [0.2, 0.09, 0.04]); if (b.tone) k.railing([[-w / 2, h, -d / 2 + 0.1], [w / 2, h, -d / 2 + 0.1], [w / 2, h, d / 2 - 0.5]], WHITE); break;
    }
    case 'bridge': {
      k.box('paint', 0, 0, 0, w, h - 0.12, d, WHITE); k.box('paint', 0, h - 0.12, 0, w + 0.5, 0.12, d + 0.5, WHITE); windows(k, -w / 2 + 0.25, w / 2 - 0.25, 1.15, d / 2 + 0.02, 1.05, 1, 0.12, BLACK); for (let z = -3; z <= 3; z += 1.25) k.box('glass', -w / 2 - 0.01, 1.15, z, 0.06, 1, 1.05, PANE);
      // Mast with radar, aerials
      k.rod('paint', 0.5, h, 0, 0.16, 5.2, WHITE, { top: 0.09 }); k.box('paint', 0.5, h + 3.1, 0, 0.3, 0.12, 2.4, WHITE); k.box('paint', 0.5, h + 3.4, 0.7, 2.1, 0.16, 0.12, WHITE); k.box('paint', 0.5, h + 4.3, 0, 1.4, 0.13, 0.1, GREY); for (const z of [-3, 2.6, 3.2]) k.rod('paint', -2.5, h, z, 0.02, 3.6, WHITE, { seg: 5 }); k.ball('paint', 3, h + 0.5, 1.8, [0.55, 0.55, 0.55], WHITE, { seg: 16 }); break;
    }
    case 'crane':
      if (b.tone) { k.prism('paint', 0, 0, 0, [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2 + 0.35, h - 0.5]], d, [0.03, 0.075, 0.14]); k.box('paint', 0.1, h - 1.9, 0, w + 0.05, 0.9, d + 0.02, [0.5, 0.13, 0.03]); for (const z of [-0.6, 0.5]) k.rod('dark', 0.2, h - 0.1, z, 0.2, 0.7, BLACK); break; }
      k.rod('paint', 0, 0, 0, w * 0.44, h - 1.6, YELLOW, { seg: 22 }); k.rod('paint', 0, h - 1.7, 0, w * 0.5, 0.25, GREY, { seg: 22 }); k.box('paint', 0.1, h - 1.45, 0, w * 0.92, 1.45, w * 0.8, YELLOW); k.box('glass', -0.5, h - 1.1, w * 0.41, 0.9, 0.8, 0.05, PANE); break;
    case 'winch': for (const s of [-1, 1]) { k.box('paint', s * (w / 2 - 0.08), 0, 0, 0.14, h * 0.86, d * 0.72, [0.12, 0.2, 0.17]); k.rod('paint', s * w * 0.28, h * 0.58, 0, Math.min(h * 0.4, d / 2), 0.05, YELLOW, { axis: 'x', seg: 20 }); } k.rod('dark', 0, h * 0.58, 0, Math.min(h * 0.33, d * 0.42), w * 0.56, [0.11, 0.1, 0.085], { axis: 'x', seg: 20 }); k.box('paint', 0, 0, 0, w, 0.1, d, GREY); k.box('paint', w * 0.05, 0.1, 0, w * 0.8, h * 0.34, d * 0.55, [0.12, 0.2, 0.17]); k.rod('paint', 0, h * 0.82, 0, 0.07, w, GREY, { axis: 'x' }); break;
    case 'vent': k.rod('paint', 0, 0, 0, 0.2, h - 0.35, WHITE); k.rod('paint', 0, h - 0.35, 0, 0.34, 0.3, WHITE, { top: 0.3, seg: 18 }); break;
    case 'logs': {
      const n = Math.max(2, Math.round(d / 0.42)), m = Math.round(h / 0.41), rr = h / m / 2, t = b.tone ? 0.75 : 1;
      for (let l = 0; l < m; l++) for (let a = 0; a < n; a++) { const s = (0.8 + r() * 0.4) * t, len = w - 0.05 - r() * 0.22; k.rod('wood', (r() - 0.5) * 0.12, rr + l * rr * 2, (-0.5 + (a + 0.5) / n) * d, rr * (0.94 + r() * 0.08), len, [0.105 * s, 0.074 * s, 0.045 * s], { axis: 'x', seg: 11 }); }
      for (const s of [-1, 1]) for (const z of [-1, 1]) k.rod('wood', s * (w / 2 - 0.3), 0, z * (d / 2 + 0.03), 0.05, h + 0.12, [0.09, 0.065, 0.04], { seg: 7 }); break;
    }
    case 'hut': {
      // Walls of split bamboo on a low floor, and a deep roof of palm leaves.
      const wall = h * 0.66, straw: RGB = b.tone === 1 ? [0.2, 0.155, 0.08] : [0.17, 0.14, 0.075], cane: RGB = [0.22, 0.17, 0.085], n = Math.round(w / 0.19); k.box('wood', 0, 0, 0, w, 0.16, d, [0.12, 0.085, 0.05]); k.box('dark', 0, 0.16, 0, w - 0.24, wall - 0.16, d - 0.24, [0.05, 0.04, 0.025]);
      for (let a = 0; a < n; a++) { const x = (-0.5 + (a + 0.5) / n) * (w - 0.14), s = 0.7 + r() * 0.5, open = Math.abs(x - 1.1) < 0.55 || (Math.abs(x + w * 0.27) < 0.6 && r() < 2); if (!open) k.rod('wood', x, 0.16, d / 2 - 0.09, 0.09, wall - 0.16, [cane[0] * s, cane[1] * s, cane[2] * s], { seg: 6 }); k.rod('wood', x, 0.16, -d / 2 + 0.09, 0.09, wall - 0.16, cane, { seg: 5 }); }
      for (const s of [-1, 1]) k.box('wood', s * (w / 2 - 0.1), 0.16, 0, 0.12, wall - 0.16, d - 0.1, cane); k.box('wood', -w * 0.27, 0.16, d / 2 - 0.09, 1.2, 0.85, 0.1, cane); k.box('lamp', -w * 0.27, 1.01, d / 2 - 0.14, 1.14, wall - 1.05, 0.02, b.tone === 2 ? [0.05, 0.035, 0.016] : [0.85, 0.36, 0.085]); k.box('wood', -w * 0.27, 1.01, d / 2 - 0.07, 0.06, wall - 1.02, 0.06, cane);
      for (const s of [-1, 1]) for (let l = 0; l < 7; l++) { const t = (l + 0.5) / 7, z = s * lerp(d / 2 + 0.55, 0.1, t), y = lerp(wall - 0.22, h - 0.06, t); for (let a = 0; a < 5; a++) { const q = 0.72 + r() * 0.5; k.box('sack', (-0.5 + (a + 0.5) / 5) * (w + 0.7) + (r() - 0.5) * 0.1, y, z, (w + 0.7) / 5 + 0.08, 0.1 + r() * 0.05, d / 14 + 0.34, [straw[0] * q, straw[1] * q, straw[2] * q], [s * Math.atan2(h - wall + 0.16, d / 2 + 0.45), 0, (r() - 0.5) * 0.03]); } }
      for (const s of [-1, 1]) k.prism('wood', s * (w / 2 - 0.12), wall, 0, [[-d / 2, 0], [d / 2, 0], [0, h - wall - 0.1]], 0.08, cane, Math.PI / 2); break;
    }
    case 'tower': {
      const post: RGB = [0.1, 0.075, 0.05], foot = b.y - 1.2, x = w / 2 - 0.12, z = d / 2 - 0.12; for (let a = 0; a < 9; a++) k.box('wood', (-0.5 + (a + 0.5) / 9) * w, h - 0.07, 0, w / 9 - 0.03, 0.07, d, [0.13, 0.095, 0.06]); for (const s of [-1, 1]) { k.box('wood', 0, 0, s * z, w, h - 0.07, 0.14, post); k.box('wood', s * x, 0, 0, 0.14, h - 0.07, d, post); }
      for (const s of [-1, 1]) for (const q of [-1, 1]) { k.bar('wood', [s * (x + 0.35), -foot, q * (z + 0.35)], [s * x, h + (q < 0 ? 1.05 : 0), q * z], 0.09, post, 8); k.bar('wood', [s * (x + 0.3), -foot + 0.3, q * (z + 0.3)], [-s * x, -0.2, q * z], 0.04, post); }
      for (const y of [0.55, 1]) { k.bar('wood', [-x, h + y, -z], [x, h + y, -z], 0.035, post); for (const s of [-1, 1]) k.bar('wood', [s * x, h + y, -z], [s * x, h + y, 0], 0.035, post); }
      for (const s of [-0.24, 0.24]) k.bar('wood', [s, -foot, -d / 2 - 1.1], [s, h + 0.8, -d / 2 - 0.02], 0.035, post); for (let y = -foot + 0.3, a = 0; y < h; y += 0.32, a++) { const t = (y + foot) / (h + 0.8 + foot); k.bar('wood', [-0.26, y, -d / 2 - 1.1 + 1.08 * t], [0.26, y, -d / 2 - 1.1 + 1.08 * t], 0.022, post); } break;
    }
    case 'fire': for (let a = 0; a < 11; a++) { const t = (a / 11) * 6.283, s = 0.7 + r() * 0.5; k.ball('concrete', Math.cos(t) * w * 0.43, 0.1, Math.sin(t) * d * 0.43, [0.16 * s, 0.14 * s, 0.13 * s], [0.13, 0.125, 0.115], { turn: t, seg: 8 }); } for (let a = 0; a < 5; a++) { const t = a * 1.257 + 0.3; k.bar('dark', [Math.cos(t) * 0.42, 0.05, Math.sin(t) * 0.42], [-Math.cos(t) * 0.06, 0.36, -Math.sin(t) * 0.06], 0.055, [0.03, 0.022, 0.018], 7); } break;
    case 'roof': case 'forecastle': case 'unseen': case 'trunk': break; // drawn with the building or the hull
  }
}
export const TONES = { GREY, WHITE, YELLOW, BLACK, PANE, PINE, STEEL };
