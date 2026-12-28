// The Jungle: a camp on a river bank at night, seen from a rock ledge 600 m away. Howler monkeys live in the four big trees round it.
import { fbm, lerp, noise2, smoothstep } from '../core/math.ts';
import { PERCH, box, type Block, type Layout } from './layout.ts';

/** Height of the camp over the river. */
export const CAMP = 1.2;
/** Edge of the water on the side of the camp, and on Wren's side. */
export const bank = (x: number) => -578 + 1.4 * noise2(x * 0.03, 5.2);
export const shore = (x: number) => -546 + 3.5 * noise2(x * 0.017, 9.4);
/** Flat top of the rock Wren shoots from: x from, x to, z from, z to. */
export const LEDGE = [-22, 22, -9.5, 31] as const;
/** Where the fire burns. */
export const FIRE = { x: -0.6, z: -601.8 };

/** A big tree with bare limbs. Each limb: where its end is, from the foot of the tree, and whether a monkey hangs there or sits. */
export interface Tree { x: number; z: number; h: number; limbs: { x: number; y: number; z: number; hang?: boolean }[] }
export const TREES: Tree[] = [
  { x: -48, z: -598, h: 19, limbs: [{ x: 5.6, y: 9.6, z: 1.6 }, { x: 3.6, y: 12.4, z: -1.4, hang: true }, { x: -4.4, y: 10.8, z: 1.4 }] },
  { x: -13, z: -630.5, h: 21, limbs: [{ x: 5.6, y: 8.4, z: 2.4, hang: true }, { x: -5.2, y: 9.4, z: 2.2 }, { x: 2.6, y: 12, z: 2.8 }] },
  { x: 12.5, z: -632, h: 20, limbs: [{ x: -4.6, y: 9.6, z: 2.4 }, { x: 5.4, y: 8, z: 2.6 }, { x: 1.8, y: 12.2, z: 3, hang: true }] },
  { x: 49.5, z: -611, h: 19, limbs: [{ x: -5.4, y: 9.2, z: 2.2, hang: true }, { x: -4.2, y: 12, z: -1.6 }, { x: 4.4, y: 10.2, z: 1.8 }] },
];

/** The ground as it is drawn, river bed included. */
export function land(x: number, z: number): number {
  const a = Math.abs(x);
  if (z > LEDGE[2]) { const out = Math.max(0, a - LEDGE[1], z - LEDGE[3]); return PERCH + (out ? smoothstep(0, 14, out) * (1.6 + 2.4 * fbm(x * 0.05, z * 0.05, 3)) : 0); }
  if (z > -90) { const t = (LEDGE[2] - z) / (90 + LEDGE[2]); return lerp(PERCH, 7, 1 - (1 - t) ** 3.4) + smoothstep(0, 0.12, t) * 1.6 * fbm(x * 0.09, z * 0.09, 3); }
  const s = shore(x), b = bank(x);
  if (z > s) { const t = smoothstep(-90, -430, z); return lerp(7, 1, t) * smoothstep(s, s + 9, z) + 1.4 * smoothstep(s + 4, s + 60, z) * fbm(x * 0.021, z * 0.021, 3) + smoothstep(90, 420, a) * 16; }
  if (z > b) { const t = Math.min(s - z, z - b); return -2.2 * smoothstep(0, 7, t); }
  // Camp, and hills round it
  const rise = smoothstep(-639, -900, z) * 46 + smoothstep(54, 260, a) * 24, out = smoothstep(0, 1, Math.max(smoothstep(50, 58, a), smoothstep(-636, -642, z)));
  return CAMP * smoothstep(b, b - 4, z) + rise + out * (0.5 + 0.9 * fbm(x * 0.045, z * 0.045, 3));
}

const LOW = 1.24;
/** Low cover with a hiding place right behind it. */
const cover: Block[] = [
  box('logs', 'wood', -35, -597, 2.5, LOW, 0.9), box('crate', 'wood', -25, -592.6, 2.2, LOW, 1, { tone: 1 }), box('sacks', 'concrete', -14.4, -596.4, 2.4, 1.2, 1.1), box('logs', 'wood', -4.6, -591.6, 2.5, LOW, 0.9, { tone: 1 }),
  box('crate', 'wood', 7, -595.8, 2.3, LOW, 1.1, { tone: 2 }), box('sacks', 'concrete', 17, -591.4, 2.4, 1.2, 1.1), box('logs', 'wood', 27.4, -597.6, 2.5, LOW, 0.9), box('drums', 'metal', 35.6, -592.8, 1.9, 1.22, 1.25),
  box('crate', 'wood', -29, -607.4, 2.3, LOW, 1.1), box('sacks', 'concrete', -13.2, -609.4, 2.4, 1.2, 1.1), box('logs', 'wood', 8.8, -611, 2.5, LOW, 0.9, { tone: 1 }), box('crate', 'wood', 19, -608.2, 2.2, LOW, 1.1, { tone: 1 }),
  box('crate', 'wood', -21, -619.6, 2.3, LOW, 1.1, { tone: 2 }), box('sacks', 'concrete', 0.6, -621, 2.4, 1.2, 1.1), box('logs', 'wood', 13.6, -620.2, 2.5, LOW, 0.9), box('drums', 'metal', 32.6, -616.4, 1.9, 1.22, 1.25, { tone: 1 }),
];
/** Two lookouts on legs: a platform, and sandbags at its front. */
const lookout = (x: number, z: number, y: number): Block[] => [box('tower', 'wood', x, z, 3.6, 0.24, 3.6, { y: y - 0.24, top: true }), box('sacks', 'concrete', x, z + 1.42, 2.6, 1.06, 0.55, { y })];
const POSTS: [number, number, number][] = [[-40.6, -604, 4.4], [39.4, -606, 5.2]];
const slots = [...cover.map((b) => ({ x: b.x, z: b.z - b.d / 2 - 0.42 })), ...POSTS.map(([x, z]) => ({ x, z: z + 0.72 }))];

const blocks: Block[] = [
  ...cover, ...POSTS.flatMap((p) => lookout(...p)),
  box('hut', 'wood', -35, -622, 8.4, 2.9, 5.4), box('hut', 'wood', 25, -627.4, 8.4, 2.9, 5.2, { tone: 1 }), box('hut', 'wood', -0.4, -629.6, 6.6, 2.7, 4.6, { tone: 2 }),
  box('fire', 'concrete', FIRE.x, FIRE.z, 1.3, 0.34, 1.3), box('crate', 'wood', -29.4, -618.2, 1.3, LOW, 1.3, { yaw: 0.3, tone: 1 }), box('sacks', 'concrete', 19.4, -624.6, 1.8, 0.86, 1.1, { yaw: 0.2 }),
  ...TREES.map((t) => box('trunk', 'wood', t.x, t.z, 1.05, t.h - 4, 1.05)),
].map((b) => ({ ...b, y: b.y + CAMP }));

const yaw = 0, wet = (x: number, z: number) => z < shore(x) && z > bank(x);
export const jungle: Layout = {
  id: 'jungle',
  floor: (x, z) => (z < -400 && wet(x, z) ? 0 : land(x, z)), ground: (x, z) => (z < -400 && wet(x, z) ? 'water' : 'soil'), bed: land,
  blocks, slots, area: [-46, -634, 46, -584],
  hostages: [
    { x: -5.6, z: -604.2 }, { x: -3.8, z: -605.1 }, { x: 2.5, z: -605.3 }, { x: 4.3, z: -604.4 }, // round the fire
    { x: -20.6, z: -602.6 }, { x: 13.4, z: -602.4 },
  ],
  terrorists: [
    { x: -7.4, z: -605.6, yaw: 1.3, shield: 0 }, { x: -22.2, z: -603.6, yaw: 1.3, shield: 4 }, { x: 15, z: -603.4, yaw: -1.2, shield: 5 },
    { x: 40.2, z: -606.3, yaw: 0.2, role: 'spotter' }, { x: -40, z: -604.3, yaw: 0.1, role: 'marksman' }, { x: -0.6, z: -608.2, yaw: 0.2, role: 'officer' },
    { x: -30, z: -588, yaw, to: [-10, -587.6] }, { x: 7, z: -588, yaw, to: [29, -588.6] }, { x: 23.4, z: -601.4, yaw: -0.4 }, { x: -37, z: -590.6, yaw: 0.4 },
    { x: -12, z: -614.6, yaw, to: [9, -616] }, { x: 26, z: -611.6, yaw: 0.6 }, { x: -25, z: -612.6, yaw: 0.9 }, { x: 18, z: -614.4, yaw, to: [27, -620.6] },
  ],
  start: [4, 24], limits: [-18.5, 18.5, -8.6, 28.4],
  perch: [[-9, 9, 1.7], [-13.5, 13, 1.2], [15.5, 24, 1.5], [12, 13, 1.9], [-14.5, -2.5, 0.8], [9.5, 2.5, 0.8], [-4.5, 19, 0.6], [16.4, -3, 1]],
};
