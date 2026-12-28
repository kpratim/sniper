// The Ship map as drawn: freighter, sea, and the gas platform Wren shoots from.
import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry, Matrix4, type Texture } from 'three/webgpu';
import type { Scans } from '../materials/scans.ts';
import { tsl, type N } from '../core/tsl.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { staticVelocity } from '../lighting/atmosphere.ts';
import { PERCH } from '../maps/layout.ts';
import { HULL, RIG, beam, ship } from '../maps/ship.ts';
import { deckMaterial, seaMaterial, surfaces } from '../materials/buildMaterial.ts';
import { Kit, contactMap, type RGB } from './kit.ts';
import { Drums } from './drums.ts';
import type { Site } from '../maps/site.ts';
import { TONES, dress, type Barrel } from './looks.ts';

const { GREY, WHITE, YELLOW, BLACK } = TONES, { bow, stern, z: Z, deck, fore, foreX } = HULL, NAVY: RGB = [0.009, 0.022, 0.045], KEEL: RGB = [0.2, 0.028, 0.016], RED: RGB = [0.5, 0.06, 0.02], SPAN: [number, number, number, number] = [-54, -629, 102, 18];
/** Height of the ship's side: it rises a little over the foredeck. */
const rail = (x: number) => (x < foreX ? fore + 0.75 * smoothstep(foreX, bow, x) + 0.1 : deck + 0.1);
/** Half the width of the hull at a height: the bow leans out over the water. */
const half = (x: number, y: number) => { const f = clamp((x - bow) / 26), t = clamp((y + 2) / (rail(x) + 2)); return beam(x) * lerp(lerp(0.12, 0.97, Math.min(1, f * 1.5)), 1, t ** 1.4); };
/** Stem and stern lean outward as they rise. */
const lean = (x: number, y: number) => { const t = clamp(y / 9, -0.3, 1); return x - 3.4 * t * smoothstep(-34, bow, x) + (1 - t) * 1.5 * -smoothstep(40, stern, x); };

function hull(k: Kit) {
  const xs: number[] = []; for (let x = bow; x < stern; x += x < -30 ? 0.8 : 2.4) xs.push(x); xs.push(stern);
  const bands: [number, number, RGB][] = [[-2.5, 0.7, KEEL], [0.7, 0.86, WHITE], [0.86, 0.9, NAVY], [0.9, 1, NAVY]]; k.at();
  for (const s of [1, -1]) for (const [a, b, c] of bands) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], rows = a > 0.88 ? 2 : 4; const h = (x: number, j: number) => { const t = j / rows, top = rail(x); return a > 0.88 ? lerp(top - 0.35, top, t) : a > 0.8 ? lerp(0.86, top - 0.35, t) : lerp(a, b, t); };
    xs.forEach((x) => { for (let j = 0; j <= rows; j++) { const y = h(x, j); pos.push(lean(x, y), y, Z + s * half(x, y)); uv.push(x + 60, y + 3); } });
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < rows; j++) { const p = i * (rows + 1) + j, q = p + rows + 1; idx.push(...(s > 0 ? [p, q, p + 1, p + 1, q, q + 1] : [p, p + 1, q, p + 1, q + 1, q])); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals(); k.add('paint', g, a > 0.89 ? WHITE : c);
  }
  // Flat stern
  const y1 = rail(stern); k.box('paint', stern - 0.1, 0.8, Z, 0.2, y1 - 0.8, half(stern, y1) * 2 - 0.1, NAVY); k.box('paint', stern - 0.75, -2.5, Z, 0.4, 3.3, half(stern, 0) * 1.9, KEEL);
  // Step up to the foredeck, with a door and a ladder
  k.box('paint', foreX - 0.05, deck, Z, 0.1, fore - deck, beam(foreX) * 2 - 0.1, WHITE); k.box('paint', foreX + 0.02, deck + 0.1, Z + 2, 0.06, 1.8, 0.8, [0.2, 0.09, 0.04]); for (const q of [-0.22, 0.22]) k.bar('paint', [foreX + 0.12, deck, Z - 2.5 + q], [foreX + 0.12, fore + 0.9, Z - 2.5 + q], 0.025, YELLOW); for (let y = deck + 0.3; y < fore; y += 0.3) k.bar('paint', [foreX + 0.12, y, Z - 2.72], [foreX + 0.12, y, Z - 2.28], 0.016, YELLOW, 4);
  // Railings, broken where the deck narrows; frames of the side below
  for (const s of [1, -1]) { const at = (x: number, y: number): RGB => [lean(x, y), y, Z + s * (beam(x) - 0.12)], line = (a: number, b: number, y: number) => { const p: RGB[] = []; for (let x = a; x < b; x += 3) p.push(at(x, y)); p.push(at(b, y)); return p; }; k.railing(line(foreX + 0.4, stern - 0.5, deck + 0.1), WHITE); k.railing(line(bow + 3, foreX, fore + 0.1), WHITE); }
  k.railing([[stern - 0.4, deck + 0.1, Z - beam(stern) + 0.2], [stern - 0.4, deck + 0.1, Z + beam(stern) - 0.2]], WHITE);
  for (let x = -30; x < 44; x += 6) k.rod('dark', x, deck - 0.6, Z + beam(x) + 0.03, 0.09, 0.06, BLACK, { axis: 'z', seg: 10 }); // scuppers
}

function gear(k: Kit) {
  k.at(); // Crane boom resting over the forward hatch, on its cradle
  const a: RGB = [-9.5, deck + 9.9, Z + 0.4], b: RGB = [-31.5, deck + 6.2, Z + 1.2], at = (t: number, dy: number, dz: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + dy * lerp(1, 0.4, t), lerp(a[2], b[2], t) + dz * lerp(1, 0.45, t)];
  for (const dy of [-0.42, 0.42]) for (const dz of [-0.42, 0.42]) k.bar('paint', at(0, dy, dz), at(1, dy, dz), 0.065, YELLOW, 6); for (let i = 0; i < 16; i++) { const t = i / 16, u = (i + 1) / 16, s = i & 1 ? 1 : -1; for (const dz of [-0.42, 0.42]) k.bar('paint', at(t, 0.42 * s, dz), at(u, -0.42 * s, dz), 0.03, YELLOW, 4); for (const dy of [-0.42, 0.42]) k.bar('paint', at(t, dy, 0.42 * s), at(u, dy, -0.42 * s), 0.025, YELLOW, 4); }
  k.bar('dark', [-8.6, deck + 14, Z], at(0.96, 0.4, 0), 0.03, BLACK, 4); k.bar('paint', [-9, deck + 11, Z], [-8.6, deck + 14.2, Z], 0.14, YELLOW, 8); k.bar('dark', at(1, 0, 0), [-31.5, deck + 4.4, Z + 1.2], 0.025, BLACK, 4); k.box('paint', -31.5, deck + 3.9, Z + 1.2, 0.3, 0.6, 0.3, YELLOW);
  // Fore mast with a light, anchor chain, windlass drum, bollards
  k.rod('paint', -45, fore, Z, 0.16, 6.5, WHITE, { top: 0.09 }); k.box('paint', -45, fore + 5.2, Z, 0.12, 0.12, 2, WHITE); k.rod('paint', -45, fore + 6.4, Z, 0.13, 0.3, GREY);
  const c0: RGB = [-55.2, 6.4, Z + 1], c1: RGB = [-66, -1, Z + 6]; k.bar('dark', c0, c1, 0.07, [0.06, 0.05, 0.045], 6);
  for (const x of [-49, -36.5, -4.6, 23.5, 43.5]) for (const s of [1, -1]) for (const q of [-0.35, 0.35]) { const y = x < foreX ? fore : deck; k.rod('paint', x + q, y, Z + s * (beam(x) - 0.75), 0.13, 0.5, [0.05, 0.055, 0.06]); k.rod('paint', x + q, y + 0.46, Z + s * (beam(x) - 0.75), 0.17, 0.07, [0.05, 0.055, 0.06]); }
  // Life rafts in their white drums, lifebuoys, flood lights, stairs up the house
  for (const x of [41.6, 43.4]) { k.rod('paint', x, deck + 0.75, Z + 5, 0.4, 1.4, WHITE, { axis: 'x', seg: 18 }); k.box('paint', x, deck, Z + 5, 1, 0.38, 0.5, GREY); }
  for (const [x, y, z] of [[27, deck + 1.6, Z + 7.24], [39.4, deck + 1.6, Z + 7.24], [30, deck + 6.4, Z + 6.92], [-14.4, deck + 0.75, Z + 8.02 - 0.1]]) { const g = new TorusGeometry(0.3, 0.075, 8, 20); k.add('paint', g, [0.62, 0.12, 0.02], new Matrix4().makeTranslation(x, y, z)); }
  for (const x of [27.2, 38.8]) { k.box('paint', x, deck + 8.2, Z + 2.6, 0.4, 0.3, 0.3, GREY); k.rod('lamp', x, deck + 8.35, Z + 2.78, 0.13, 0.04, [2.2, 2.1, 1.8], { axis: 'z' }); }
  for (let i = 0; i < 11; i++) k.box('paint', 25 - 0.26 * i + 0.4, deck + 2.7 - i * 0.255, Z - 3, 0.26, 0.04, 0.9, GREY); k.bar('paint', [25.4, deck + 3.7, Z - 2.5], [22.6, deck + 1, Z - 2.5], 0.025, WHITE);
  // Hatch pipes and a coil of rope
  for (const s of [1, -1]) k.rod('paint', -6, deck + 0.35, Z + s * 5.05, 0.08, 62, s > 0 ? GREY : RED, { axis: 'x', seg: 8 }); for (let i = 0; i < 3; i++) k.add('sack', new TorusGeometry(0.42 - i * 0.05, 0.05, 6, 20).rotateX(Math.PI / 2), [0.4, 0.33, 0.2], new Matrix4().makeTranslation(-39.6, fore + 0.05 + i * 0.09, Z + 3.4));
}

/** Platform deck, lit up close: plates, yellow edge, tanks, pipes and a cabin. */
function rig(k: Kit) {
  const [a, b, z0, z1] = RIG, y = PERCH, zm = (z0 + z1) / 2, OLIVE: RGB = [0.05, 0.105, 0.095]; k.at();
  k.box('paint', 0, y - 1.5, zm, b - a, 1.45, z1 - z0, [0.4, 0.24, 0.03]); for (const x of [a + 3, b - 3]) for (const z of [z0 + 3, z1 - 3]) k.rod('paint', x, -30, z, 1.2, 70 - 1.5, YELLOW, { seg: 20 });
  // Yellow and black edge
  for (let x = a, i = 0; x < b; x += 0.5, i++) k.box('paint', x + 0.25, y, z0 + 0.15, 0.5, 0.05, 0.3, i & 1 ? BLACK : YELLOW); k.railing([[-3.4, y, z0 + 0.12], [a + 0.12, y, z0 + 0.12], [a + 0.12, y, z1 - 0.12], [b - 0.12, y, z1 - 0.12], [b - 0.12, y, z0 + 0.12], [3.8, y, z0 + 0.12]], YELLOW, { h: 1.1, r: 0.03 });
  for (const z of [8, 10.4]) { k.at(-9, y, z); k.rod('paint', 0, 0.95, 0, 0.75, 3, z < 9 ? WHITE : OLIVE, { axis: 'x', seg: 26 }); for (const s of [-1, 1]) { k.ball('paint', s * 1.5, 0.95, 0, [0.3, 0.75, 0.75], z < 9 ? WHITE : OLIVE, { seg: 20 }); k.box('paint', s, 0, 0, 0.25, 0.6, 1.3, GREY); } k.rod('paint', 0.4, 1.7, 0, 0.09, 0.4, RED); }
  k.at(11, y, 14); k.box('sheet', 0, 0.15, 0, 5, 2.6, 3.4, [0.42, 0.43, 0.41]); k.box('paint', 0, 2.75, 0, 5.2, 0.12, 3.6, GREY); k.box('paint', -1.2, 0.15, -1.73, 0.9, 2.05, 0.06, OLIVE); k.box('glass', 1, 1.3, -1.72, 1.4, 0.9, 0.06, TONES.PANE); k.box('paint', 0, 0, 0, 5, 0.15, 3.4, GREY);
  k.at(-14, y, -3); k.rod('paint', 0, 0, 0, 0.16, 1.2, OLIVE); k.rod('paint', 0, 1.0, 0, 0.32, 0.06, RED, { seg: 20 }); k.rod('paint', 0, 0.45, 0, 0.12, 1.1, OLIVE, { axis: 'x' }); k.at(8.5, y, 2.5); k.box('paint', 0, 0, 0, 1.4, 1.15, 1, OLIVE); for (let i = 0; i < 7; i++) k.box('dark', 0, 0.2 + i * 0.12, -0.51, 1.1, 0.04, 0.02, BLACK); k.at(-4.5, y, 19); k.box('wood', 0, 0, 0, 1.2, 0.9, 0.9, TONES.PINE[1]);
  k.at(15.5, y, -2.5); for (const [x, z, c] of [[-0.35, -0.3, RED], [0.35, -0.3, NAVY], [0, 0.32, YELLOW]] as [number, number, RGB][]) k.rod('paint', x, 0, z, 0.29, 0.88, c, { seg: 20 }); k.at();
  for (const x of [-17.6, -17.1, -16.6]) k.rod('paint', x, y + 0.35, 11, 0.11, 34, x < -17.5 ? RED : x < -17 ? YELLOW : GREY, { axis: 'z', seg: 12 }); for (let z = -4; z < 28; z += 3) k.box('paint', -17.1, y, z, 1.4, 0.24, 0.14, GREY);
  // Old crane at the back and a flare boom
  k.rod('paint', 15.5, y, 26, 0.9, 7, YELLOW, { seg: 22 }); k.box('paint', 15.5, y + 7, 26, 2.6, 2.2, 2.4, YELLOW); for (const s of [-0.5, 0.5]) k.bar('paint', [15.5 + s, y + 8, 26], [-6 + s * 0.3, y + 21, 28], 0.09, YELLOW, 6); for (let i = 0; i < 12; i++) { const t = i / 12, u = (i + 1) / 12, q = i & 1 ? 0.5 : -0.5; k.bar('paint', [lerp(15.5, -6, t) + q * lerp(1, 0.3, t), lerp(y + 8, y + 21, t), lerp(26, 28, t)], [lerp(15.5, -6, u) - q * lerp(1, 0.3, u), lerp(y + 8, y + 21, u), lerp(26, 28, u)], 0.045, YELLOW, 4); }
}

/** Her name, painted on the side. */
function title(text: string): Mesh {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#e8e6df'; g.font = '700 104px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; (g as any).letterSpacing = '26px'; g.fillText(text, 512, 68);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; const m = new MeshStandardNodeMaterial({ transparent: true, map: t, roughness: 0.6, depthWrite: false }); (m as any).mrtNode = tsl.mrt({ velocity: staticVelocity }); m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6;
  const q = new Mesh(new PlaneGeometry(9.6, 1.2), m), x = -25; q.position.set(x, 4.3, Z + half(x, 4.3) + 0.05); return q;
}

export function buildShip(noise: Texture, scans: Scans, site: Site): { root: Group; drums: Drums } {
  const root = new Group(), s = surfaces(noise, scans), k = new Kit(), barrels: Barrel[] = []; ship.blocks.forEach((b, i) => dress(k, b, i, barrels)); hull(k); gear(k); root.add(k.build(s)); rig(k); root.add(k.build(s), title('MARISOL'));
  // Decks follow the outline of the hull
  const floor = (from: number, to: number, y: number) => { const pos: number[] = [], idx: number[] = [], n = 60; for (let i = 0; i <= n; i++) { const x = lerp(from, to, i / n), w = beam(x); pos.push(lean(x, y), y, Z - w, lean(x, y), y, Z + w); if (i < n) { const p = i * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); } } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  const plate = deckMaterial(noise, scans, [0.05, 0.1, 0.075], contactMap(ship.blocks, ship.floor, SPAN), SPAN); for (const g of [floor(foreX - 0.05, stern, deck), floor(bow, foreX, fore)]) { const m = new Mesh(g, plate); m.receiveShadow = m.castShadow = true; root.add(m); }
  const [a, b, z0, z1] = RIG, top = new Mesh(new PlaneGeometry(b - a, z1 - z0).rotateX(-Math.PI / 2), deckMaterial(noise, scans, [0.105, 0.125, 0.125], null)); top.position.set(0, PERCH, (z0 + z1) / 2); top.receiveShadow = true; root.add(top);
  // Distance to the hull, taken as a pointed oval
  const near = (p: N): N => { const q = tsl.abs(p.sub(tsl.vec2(-3, Z))), w = tsl.float(7.6).mul(tsl.smoothstep(52, 24, q.x)); return tsl.length(tsl.vec2(tsl.max(q.x.sub(49), 0), tsl.max(q.y.sub(w), 0))); };
  const sea = new Mesh(new PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2), seaMaterial(noise, near)); sea.position.set(0, 0, -600); root.add(sea); const drums = new Drums(barrels, s, noise, site); root.add(drums.root); return { root, drums };
}
