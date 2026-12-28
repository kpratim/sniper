// The Warehouse map as drawn: hall, yard, the town around it, and the mill roof Wren shoots from.
import { Group, Mesh, PlaneGeometry, PointLight, type Texture } from 'three/webgpu';
import type { Scans } from '../materials/scans.ts';
import { rng } from '../core/math.ts';
import { atmos } from '../lighting/atmosphere.ts';
import { PERCH } from '../maps/layout.ts';
import { HALL, MILL, warehouse } from '../maps/warehouse.ts';
import { surfaces, yardMaterial } from '../materials/buildMaterial.ts';
import { Kit, contactMap, type RGB } from './kit.ts';
import { Drums } from './drums.ts';
import type { Site } from '../maps/site.ts';
import { TONES, dress, windows, type Barrel } from './looks.ts';

const { GREY, YELLOW, BLACK, WHITE } = TONES, { x0, x1, front, back, eave } = HALL, MID = (front + back) / 2, D = front - back;
const SHEET: RGB = [0.17, 0.19, 0.195], RUST: RGB = [0.21, 0.1, 0.055], SPAN: [number, number, number, number] = [-52, -640, 104, 56];

function hall(k: Kit) {
  const ridge = eave + 3.4, half = D / 2, len = x1 - x0 + 2, slope = Math.hypot(half + 1, ridge - eave), a = Math.atan2(ridge - eave, half + 1); k.at();
  // Two slopes of sheet with rust-coloured patches, on trusses
  for (const s of [1, -1]) { k.box('sheet', 0, (eave + ridge) / 2 + 0.3, MID + (s * (half + 1)) / 2, len, 0.12, slope, SHEET, [s * a, 0, 0]); for (const [x, w] of [[-21, 6], [9, 3.4], [26, 5]]) k.box('sheet', x, (eave + ridge) / 2 + 0.37 , MID + (s * (half + 1)) / 2, w, 0.02, slope * 0.96, RUST, [s * a, 0, 0]); }
  k.box('paint', 0, ridge + 0.3, MID, len, 0.12, 0.7, GREY); k.box('paint', 0, eave - 0.05, front + 0.95, len, 0.22, 0.2, GREY);
  for (const x of [x0 - 0.05, x1 + 0.05]) k.prism('sheet', x, 0, MID, [[-half, eave], [half, eave], [0, ridge]], 0.12, SHEET, Math.PI / 2);
  for (let x = x0 + 6; x < x1; x += 6) {
    const lo = eave - 0.45, bar = (z: number, y: number, z2: number, y2: number, r: number) => k.bar('paint', [x, y, z], [x, y2, z2], r, GREY); bar(front, lo, back, lo, 0.07); bar(front, eave, MID, ridge, 0.07); bar(back, eave, MID, ridge, 0.07);
    for (let i = 1; i < 8; i++) { const z = front - (D * i) / 8, y = eave + (ridge - eave) * (1 - Math.abs(z - MID) / half); bar(z, lo, z, y, 0.035); const z2 = front - (D * (i + (i < 4 ? 1 : -1))) / 8; if (i !== 4) bar(z, lo, z2, eave + (ridge - eave) * (1 - Math.abs(z2 - MID) / half), 0.03); }
  }
  // Lamps under the trusses
  for (const [x, z] of [[-26, -613], [-13, -613], [0, -613], [13, -613], [-13, -625], [0, -625], [13, -625], [27, -625]]) { k.bar('dark', [x, eave - 0.4, z], [x, 7.6, z], 0.015, BLACK, 4); k.rod('paint', x, 7.2, z, 0.36, 0.34, GREY, { top: 0.12, seg: 16 }); k.rod('lamp', x, 7.16, z, 0.27, 0.05, [9, 5.6, 2.6], { seg: 16 }); }
  // Pipes, a fire hose box and an old travelling hoist along the back
  for (const y of [7.4, 7.75]) k.rod('paint', 0, y, back + 0.6, 0.09, x1 - x0 - 1, y > 7.5 ? RUST : GREY, { axis: 'x', seg: 8 });
  k.box('paint', 0, 7.95, -619.4, x1 - x0 - 1, 0.42, 0.26, YELLOW); k.box('paint', -8, 7.4, -619.4, 1.4, 0.55, 0.8, YELLOW); k.bar('dark', [-8, 7.4, -619.4], [-8, 4.9, -619.4], 0.02, BLACK, 4); k.box('paint', -8, 4.55, -619.4, 0.22, 0.4, 0.14, YELLOW);
  // Torn cladding still hanging over the opening
  for (const [x, w, h, t] of [[-29, 1.1, 2.6, 0.12], [-19.4, 1.1, 1.5, -0.08], [-5, 1.1, 0.9, 0.05], [15.5, 1.1, 1.9, -0.1], [21, 1.1, 1.1, 0.16]]) k.box('sheet', x, 6.6 - h, front + 0.15, w, h, 0.02, SHEET, [0.06, 0, t]);
  windows(k, x0 + 1, x1 - 1, 7.15, front + 0.15, 2.4, 1.2, 0.8); k.box('dark', 30, 0, front + 0.15, 11, 0.04, 0.3, BLACK);
}

/** Buildings of the town, kept below Wren's line of sight to the yard. */
function town(k: Kit) {
  const r = rng(41), tones: RGB[] = [[0.25, 0.115, 0.075], [0.29, 0.27, 0.235], [0.2, 0.17, 0.135], [0.27, 0.19, 0.12], [0.17, 0.185, 0.195]], taken: [number, number, number, number][] = [[-66, 66, -650, -552], [-32, 32, -60, 80]];
  const put = (x: number, z: number, w: number, h: number, d: number, kind: number) => {
    if (taken.some(([a, b, c, e]) => x + w / 2 + 4 > a && x - w / 2 - 4 < b && z + d / 2 + 4 > c && z - d / 2 - 4 < e)) return; const see = Math.abs(x) < 150 && z > -560 ? (PERCH * (560 + z + 40)) / 600 * 0.72 : 60; if ((h = Math.min(h, see)) < 3.4) return; taken.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]); const c = tones[Math.floor(r() * tones.length)]; k.at(x, 0, z);
    if (kind) { k.box('sheet', 0, 0, 0, w, h, d, [0.13 + r() * 0.12, 0.16 + r() * 0.08, 0.17]); const a = Math.atan2(2.4, d / 2); for (const s of [1, -1]) k.box('sheet', 0, h + 1.2, (s * d) / 4, w + 0.8, 0.14, Math.hypot(d / 2, 2.4), r() < 0.4 ? RUST : SHEET, [s * a, 0, 0]); windows(k, -w / 2 + 2, w / 2 - 2, h * 0.55, d / 2 + 0.05, 3, 1.4, 2.4); }
    else { k.box('facade', 0, 0, 0, w, h, d, c); k.box('concrete', 0, h, d / 2 - 0.15, w, 0.7, 0.3, GREY); k.box('concrete', 0, h, -d / 2 + 0.15, w, 0.7, 0.3, GREY); for (let i = 0; i < 3; i++) k.box('paint', (r() - 0.5) * w * 0.8, h, (r() - 0.5) * d * 0.7, 1.5 + r() * 2, 1 + r() * 1.3, 1.5, GREY); }
  };
  put(-92, -606, 44, 9, 34, 1); put(94, -612, 46, 10, 36, 1); put(-14, -690, 74, 13, 30, 1); put(62, -694, 38, 17, 26, 0); put(-78, -688, 30, 22, 24, 0);
  for (let z = -90; z > -1500; z -= 46) for (let x = -520; x < 540; x += 58) { if (r() < 0.2) continue; const kind = r() < 0.45 ? 1 : 0; put(x + (r() - 0.5) * 20, z + (r() - 0.5) * 14, 22 + r() * 24, kind ? 6 + r() * 5 : 7 + r() * (z < -640 ? 22 : 13), 16 + r() * 14, kind); }
  k.at(); // Chimneys, silos, a water tower, and poles along the street
  for (const [x, z, h] of [[-118, -720, 64], [-100, -724, 58], [150, -800, 72], [46, -760, 48]]) { k.rod('concrete', x, 0, z, 2.6, h, [0.42, 0.27, 0.2], { top: 1.7, seg: 20 }); for (const t of [0.8, 0.9]) k.rod('paint', x, h * t, z, 2.05 - (t - 0.8) * 2, h * 0.05, WHITE, { seg: 20 }); }
  for (let i = 0; i < 5; i++) { k.rod('concrete', 116 + i * 11.4, 0, -676, 5.4, 34, [0.43, 0.42, 0.39], { seg: 26 }); } k.box('concrete', 139, 34, -676, 58, 5, 7, [0.4, 0.39, 0.36]);
  for (const s of [-1, 1]) for (const q of [-1, 1]) k.bar('paint', [-60 + s * 4, 0, -664 + q * 4], [-60 + s * 2.6, 24, -664 + q * 2.6], 0.22, RUST); k.rod('paint', -60, 24, -664, 5, 7, [0.3, 0.33, 0.34], { seg: 24 }); k.rod('paint', -60, 31, -664, 5.2, 2.2, RUST, { top: 0.4, seg: 24 });
  const poles: [number, number][] = []; for (let x = -210; x <= 210; x += 35) poles.push([x, -549]); poles.forEach(([x, z], i) => { k.rod('wood', x, 0, z, 0.15, 9, [0.2, 0.15, 0.1], { top: 0.11, seg: 8 }); k.box('wood', x, 8.2, z, 0.1, 0.12, 2, [0.2, 0.15, 0.1]); const n = poles[i + 1]; if (n) for (const w of [-0.9, 0.9]) for (let s = 0; s < 8; s++) { const y = (t: number) => 8.35 - 4 * t * (1 - t), a = s / 8, b = (s + 1) / 8; k.bar('dark', [x + 35 * a, y(a), z + w], [x + 35 * b, y(b), z + w], 0.016, BLACK, 3); } });
  // Wall of concrete panels round the yard, open toward the street
  for (const s of [-1, 1]) for (let z = -644; z < -556; z += 3) k.box('concrete', s * 61, 0, z + 1.5, 0.16, 2.4, 2.94, [0.4, 0.39, 0.36]); for (let x = -60; x < 60; x += 3) k.box('concrete', x + 1.5, 0, -645, 2.94, 2.4, 0.16, [0.4, 0.39, 0.36]);
  for (const x of [-52, -20, 18, 50]) { k.rod('paint', x, 0, -586, 0.11, 8, GREY, { top: 0.07, seg: 8 }); k.box('paint', x, 7.9, -587, 0.5, 0.14, 2.2, GREY); }
}

/** Roof of the old grain mill. */
function mill(k: Kit) {
  const [a, b, z0, z1] = MILL, y = PERCH, w = b - a, d = z1 - z0, zm = (z0 + z1) / 2, C: RGB = [0.36, 0.35, 0.33]; k.at();
  k.box('facade', 0, 0, zm, w, y - 0.6, d, [0.4, 0.37, 0.32]); k.box('concrete', 0, y - 0.6, zm, w + 0.5, 0.6, d + 0.5, C);
  // Roofing felt in strips, a low kerb in front and walls on the other sides
  for (let x = a; x < b; x += 1) k.box('dark', x + 0.5, y - 0.012 + 0.004 * (x & 1), zm, 1.02, 0.016, d - 0.7, [0.085 + 0.012 * (x & 1), 0.085, 0.086]); k.box('concrete', 0, y, z0 + 0.1, w, 0.07, 0.4, C); k.box('concrete', 0, y, z1 - 0.15, w, 1, 0.3, C); for (const s of [a + 0.15, b - 0.15]) { k.box('concrete', s, y, zm, 0.3, 0.95, d, C); k.box('paint', s, y + 0.95, zm, 0.42, 0.05, d, GREY); }
  // Air handlers with fans, a tank on legs, ducts, pipes, a stair hut, aerials
  for (const z of [8, 10.4]) { k.at(-9, y, z); k.box('paint', 0, 0.12, 0, 2.6, 1.25, 1.7, [0.42, 0.43, 0.42]); for (const x of [-0.65, 0.65]) { k.rod('dark', x, 1.37, 0, 0.5, 0.06, BLACK, { seg: 22 }); for (const t of [0, 1, 2]) k.box('paint', x, 1.43, 0, 0.96, 0.012, 0.03, GREY, [0, (t * Math.PI) / 3, 0]); } for (let i = 0; i < 9; i++) k.box('dark', 0, 0.3 + i * 0.1, 0.86, 2.2, 0.035, 0.02, BLACK); for (const x of [-1, 1]) k.box('dark', x, 0, 0, 0.12, 0.12, 1.8, BLACK); }
  k.at(11, y, 14); for (const s of [-1, 1]) for (const q of [-1, 1]) k.bar('paint', [s * 1.3, 0, q * 1.3], [s * 1.3, 1.5, q * 1.3], 0.07, RUST); k.rod('wood', 0, 1.5, 0, 2, 2.6, [0.24, 0.18, 0.12], { seg: 26 }); for (const h of [1.7, 2.5, 3.3, 3.95]) k.rod('paint', 0, h, 0, 2.03, 0.05, GREY, { seg: 26 }); k.rod('paint', 0, 4.1, 0, 2.15, 0.7, RUST, { top: 0.15, seg: 26 });
  k.at(-14, y, -3); k.rod('paint', 0, 0, 0, 0.3, 0.9, GREY); k.rod('paint', 0, 0.9, 0, 0.46, 0.2, GREY, { top: 0.1 }); k.at(8.5, y, 2.5); k.box('concrete', 0, 0, 0, 1.1, 0.5, 1.1, C); k.rod('paint', 0, 0.5, 0, 0.36, 0.55, GREY); k.ball('paint', 0, 1.18, 0, [0.42, 0.3, 0.42], GREY, { seg: 14 });
  k.at(-4.5, y, 19); k.box('wood', 0, 0, 0, 1, 0.8, 0.8, TONES.PINE[1]); k.at(15.5, y, -2.5); k.box('paint', 0, 0, 0, 1.3, 1.1, 0.9, [0.1, 0.17, 0.2]); k.at(-8, y, 27); k.box('concrete', 0, 0, 0, 4.4, 2.7, 3.4, [0.4, 0.37, 0.32]); k.box('paint', 0.6, 0, -1.72, 0.95, 2.1, 0.06, [0.16, 0.08, 0.05]); k.box('concrete', 0, 2.7, 0, 4.8, 0.16, 3.8, C);
  k.at(); for (const x of [-16.5, -16.1, -15.7]) { k.rod('paint', x, y + 0.2, 11, 0.075, 26, x < -16.4 ? RUST : GREY, { axis: 'z', seg: 10 }); } for (let z = -1; z < 24; z += 3) k.box('concrete', -16.1, y, z, 1.2, 0.13, 0.16, C); k.box('paint', -12.5, y + 0.25, 13.5, 0.7, 0.55, 5, [0.4, 0.41, 0.4]); k.rod('paint', 17, y, 20, 0.05, 6, GREY, { seg: 6 }); for (const h of [3, 4, 5]) k.bar('paint', [16.1, y + h, 20], [17.9, y + h, 20], 0.015, GREY, 4);
  for (let i = 0; i < 4; i++) k.rod('concrete', -31 - (i & 1) * 0.4, 0, -4 + i * 11.4, 5.6, 47, [0.42, 0.41, 0.38], { seg: 30 }); k.box('concrete', -31, 47, 13, 6, 4, 46, [0.4, 0.39, 0.36]);
}

export function buildWarehouse(noise: Texture, scans: Scans, site: Site): { root: Group; drums: Drums } {
  const root = new Group(), s = surfaces(noise, scans), k = new Kit(), barrels: Barrel[] = []; warehouse.blocks.forEach((b, i) => dress(k, b, i, barrels)); hall(k); root.add(k.build(s)); mill(k); root.add(k.build(s)); town(k); root.add(k.build(s));
  const ground = new Mesh(new PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2), yardMaterial(noise, scans, contactMap(warehouse.blocks, warehouse.floor, SPAN), SPAN, HALL)); ground.position.set(0, 0, -600); ground.receiveShadow = true; root.add(ground);
  atmos.uRoomLo.value.set(x0, 0, back); atmos.uRoomHi.value.set(x1, eave + 3.4, front); atmos.uRoomDark.value = 1; atmos.uHall.value = 0.4;
  for (const [x, z] of [[-14, -616], [3, -620], [20, -617]]) { const l = new PointLight(0xffb469, 210, 30, 2); l.position.set(x, 6.9, z); root.add(l); }
  const drums = new Drums(barrels, s, noise, site); root.add(drums.root); return { root, drums };
}
