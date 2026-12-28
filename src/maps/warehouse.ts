// The Warehouse: a stripped-down storage hall seen from the roof of an old grain mill 600 m away. Its long front is open.
import { PERCH, box, type Block, type Layout } from './layout.ts';

/** Outside of the hall: left, right, front, back, and height of the eaves and of the front openings. */
export const HALL = { x0: -36, x1: 36, front: -606, back: -634, eave: 9, open: 6.6 };
/** Roof of the mill that Wren shoots from: x from, x to, z from, z to. */
export const MILL = [-20, 20, -9.5, 30] as const;
export const COLUMNS = [-36, -24, -12, 0, 12, 24, 36];
const { x0, x1, front, back, eave, open } = HALL, W = x1 - x0, D = front - back, mid = (front + back) / 2;

const LOW = 1.24;
/** Low cover with someone's hiding place right behind it. */
const cover: Block[] = [
  // In the hall, front to back
  box('crate', 'wood', -20, -609.6, 2.3, LOW, 1.2, { tone: 1 }), box('cartons', 'wood', -8.6, -609.4, 1.3, LOW, 1.1), box('crate', 'wood', 9, -609.8, 2.4, LOW, 1.2, { tone: 2, yaw: 0.05 }), box('drums', 'metal', 19, -610, 1.9, 1.22, 1.25),
  box('sacks', 'concrete', -27.5, -616, 2.5, 1.18, 1.3), box('crate', 'wood', -13.4, -616.6, 2.2, LOW, 1.2), box('cartons', 'wood', 4.6, -618, 2.6, 1.2, 1.2, { tone: 1 }), box('crate', 'wood', 17.4, -617, 2.3, LOW, 1.2, { yaw: -0.06, tone: 1 }),
  box('cartons', 'wood', -18, -625, 2.6, LOW, 1.2, { tone: 2 }), box('crate', 'wood', -5.4, -624.6, 2.4, LOW, 1.2, { tone: 2 }), box('sacks', 'concrete', 8.6, -625.4, 2.5, 1.18, 1.3), box('drums', 'metal', 20.4, -625, 1.9, 1.22, 1.25, { tone: 1 }),
  // In the yard
  box('barrier', 'concrete', -17, -596.4, 3, 1.1, 0.6), box('barrier', 'concrete', -13.7, -596.5, 3, 1.1, 0.6, { yaw: 0.04 }), box('barrier', 'concrete', 5, -594, 3, 1.1, 0.6, { yaw: -0.05 }), box('barrier', 'concrete', 21, -598.4, 3, 1.1, 0.6),
];
const slots = [
  ...cover.map((b) => ({ x: b.x, z: b.z - b.d / 2 - 0.42 })),
  // On top of the office, behind its steel parapet
  { x: -33.6, z: -625.95 }, { x: -30.6, z: -625.95 }, { x: -27.6, z: -625.95 },
  // On the container in the yard, behind sandbags
  { x: 32.6, z: -596.75 },
  // At the edge of tall stacks: out to the side to shoot
  { x: 22.6, z: -614.6, out: [-1.7, 0] as [number, number] }, { x: -23.2, z: -621.2, out: [1.7, 0] as [number, number] },
];

const blocks: Block[] = [
  ...cover,
  // The building
  box('wall', 'metal', x0, mid, 0.3, eave, D), box('wall', 'metal', x1, mid, 0.3, eave, D), box('wall', 'metal', 0, back, W, eave, 0.3),
  box('wall', 'metal', 30, front, 12, open, 0.25, { tone: 1 }), box('header', 'metal', 0, front, W, eave - open, 0.25, { y: open }), box('roof', 'metal', 0, mid, W + 2, 0.4, D + 2, { y: eave }),
  ...COLUMNS.flatMap((x) => [front + 0.05, mid].map((z) => box('column', 'metal', x, z, 0.34, eave, 0.34))),
  // Office with a flat roof that two lookouts use
  box('office', 'concrete', -30.6, -629.4, 10.4, 3.4, 8.8, { top: true }), box('parapet', 'metal', -30.6, -625.1, 10.4, 1.12, 0.12, { y: 3.4 }),
  // Tall things
  box('rack', 'metal', -15, -632.4, 12, 5.4, 1.3), box('rack', 'metal', 0, -632.4, 12, 5.4, 1.3, { tone: 1 }), box('rack', 'metal', 15, -632.4, 12, 5.4, 1.3, { tone: 2 }), box('rack', 'metal', 29, -632.4, 11, 5.4, 1.3, { tone: 3 }),
  box('crate', 'wood', 22.9, -613.4, 2.4, 2.48, 1.4, { tone: 1 }), box('cartons', 'wood', -23.4, -620.1, 2.4, 2.4, 1.3), box('crate', 'wood', 30.6, -621, 3, 2.48, 2.4),
  box('reel', 'wood', -33, -612, 1.7, 1.7, 1.1), box('reel', 'wood', -32.4, -609.6, 1.7, 1.7, 1.1, { yaw: 0.5 }), box('crate', 'wood', 25.6, -627.6, 1.3, 1.24, 1.3, { yaw: 0.3 }),
  // The yard
  box('container', 'metal', -31, -596, 6.06, 2.59, 2.44, { yaw: 0.12, tone: 0 }), box('container', 'metal', 32.6, -596.6, 6.06, 2.59, 2.44, { tone: 1, top: true }), box('sacks', 'concrete', 32.6, -595.85, 2.2, 1.02, 0.6, { y: 2.59 }),
  box('container', 'metal', 43, -603, 6.06, 2.59, 2.44, { yaw: 1.4, tone: 2 }), box('container', 'metal', 43.2, -603, 6.06, 2.59, 2.44, { yaw: 1.45, tone: 3, y: 2.59 }),
  box('cartons', 'wood', -40.5, -605.5, 2.4, 1.6, 1.2, { yaw: 0.4 }), box('drums', 'metal', -38.6, -601.4, 1.9, 0.9, 1.25),
];

const onMill = (x: number, z: number) => x >= MILL[0] && x <= MILL[1] && z >= MILL[2] && z <= MILL[3];
const yaw = 0;
export const warehouse: Layout = {
  id: 'warehouse',
  floor: (x, z) => (z > -60 && onMill(x, z) ? PERCH : 0), ground: () => 'concrete',
  blocks, slots, area: [-46, -633.6, 46, -588],
  hostages: [
    { x: -2.6, z: -612.6 }, { x: -1.1, z: -613.4 }, { x: 0.9, z: -612.9 }, { x: 2.5, z: -613.6 }, // in the light in the middle of the hall
    { x: -16.2, z: -607.6 }, { x: 13.7, z: -621.4 },
  ],
  terrorists: [
    { x: -4.2, z: -614, yaw: 0.9, shield: 0 }, { x: -17.8, z: -608.2, yaw: 1.4, shield: 4 }, { x: 15.3, z: -622.2, yaw: -1.2, shield: 5 },
    { x: -33, z: -627, yaw: 0.2, role: 'spotter' }, { x: -28, z: -626.6, yaw, to: [-32, -627.4] }, { x: 33.6, z: -596.9, yaw: 0.1, role: 'marksman' },
    { x: -10, z: -592.4, yaw, to: [12, -591.6] }, { x: 24, z: -601.6, yaw, to: [8, -602.2] }, { x: -23.4, z: -600.4, yaw: 0.5 },
    { x: 5, z: -611.6, yaw: -1.6, role: 'officer' }, { x: 21.6, z: -608.5, yaw: -0.4, role: 'clerk' }, { x: -11, z: -620.6, yaw, to: [8, -621.4] }, { x: -24.8, z: -611.8, yaw: 0.8 }, { x: 0.8, z: -627.6, yaw, to: [16, -628.4] },
  ],
  clue: { x: 17.85, y: LOW, z: -617.24, slot: 7 }, // on the crate he stands behind
  start: [4, 24], limits: [-18.5, 18.5, -8.6, 28.4],
  perch: [[-8, 27, 2.7], [-12.5, 11.8, 0.8], [-12.5, 13.5, 0.8], [-12.5, 15.2, 0.8], [-9, 8, 1.5], [-9, 10.4, 1.5], [11, 14, 2.3], [-14, -3, 0.5], [8.5, 2.5, 0.75], [-4.5, 19, 0.6], [15.5, -2.5, 0.9]],
};
