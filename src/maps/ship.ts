// The Ship: a small freighter at anchor, seen from an abandoned gas platform 600 m away. Bow to the left.
import { clamp } from '../core/math.ts';
import { PERCH, box, type Block, type Layout } from './layout.ts';

/** Hull: bow, stern, middle line, deck height over the water, raised foredeck and where it ends. */
export const HULL = { bow: -53, stern: 47, z: -620, deck: 6, fore: 8.2, foreX: -39, half: 8 };
/** Deck of the platform that Wren shoots from: x from, x to, z from, z to. */
export const RIG = [-20, 20, -9.5, 30] as const;
/** Half the width of the deck at `x`, 0 past the ends. */
export function beam(x: number): number {
  const { bow, stern, half } = HULL; if (x < bow || x > stern) return 0;
  const f = clamp((x - bow) / 21), a = clamp((stern - x) / 7);
  return half * Math.sin((f * Math.PI) / 2) ** 0.72 * (0.8 + 0.2 * Math.sin((a * Math.PI) / 2));
}
const { z: Z, deck, fore, foreX } = HULL, LOW = 1.22, H1 = deck + 1.5;
const aboard = (x: number, z: number) => Math.abs(z - Z) <= beam(x);

/** Cover along the near side of the deck, on the hatches and on the foredeck. */
const cover: Block[] = [
  // The drums stand well away from the hostages on the forward hatch.
  box('crate', 'wood', -21, -613.8, 2.2, LOW, 0.8, { y: deck, tone: 1 }), box('drums', 'metal', -30, -613.8, 1.9, LOW, 0.8, { y: deck }), box('crate', 'wood', -9.5, -613.8, 2.2, LOW, 0.8, { y: deck, tone: 2 }), box('winch', 'metal', 1.5, -613.8, 2, LOW, 0.8, { y: deck }), box('crate', 'wood', 11, -613.8, 2.2, LOW, 0.8, { y: deck }), box('drums', 'metal', 20.4, -613.8, 1.9, LOW, 0.8, { y: deck, tone: 1 }),
  box('crate', 'wood', -31, -617.4, 2.2, LOW, 1.1, { y: H1 }), box('sacks', 'concrete', -17.2, -617.4, 2.3, 1.16, 1.1, { y: H1 }), box('crate', 'wood', -26.6, -621.4, 2.2, LOW, 1.1, { y: H1, tone: 2 }),
  box('crate', 'wood', 8.6, -617.2, 2.2, LOW, 1.1, { y: H1, tone: 1 }), box('sacks', 'concrete', 17.2, -617.4, 2.3, 1.16, 1.1, { y: H1 }),
  box('winch', 'metal', -44, -618.4, 2.3, 1.26, 1.3, { y: fore }), box('crate', 'wood', -41, -621.6, 1.5, LOW, 1.1, { y: fore }),
];
const slots = [
  ...cover.map((b) => ({ x: b.x, z: b.z - b.d / 2 - 0.42 })),
  // Bridge deck, behind the steel wing
  { x: 28.4, z: -614.2 }, { x: 33, z: -614.2 }, { x: 37.4, z: -614.2 },
  // On the container
  { x: 0.4, z: -622.3 },
];

const blocks: Block[] = [
  ...cover,
  box('forecastle', 'metal', -42, Z, 6, fore - deck, 13, { y: deck }), box('forecastle', 'metal', -47, Z, 4, fore - deck, 8, { y: deck }),
  box('hatch', 'metal', -24, Z, 21, H1 - deck, 9.2, { y: deck, top: true }), box('hatch', 'metal', 8, Z, 25, H1 - deck, 9.2, { y: deck, top: true }),
  box('crane', 'metal', -9, Z, 2.2, 11, 2.2, { y: deck }),
  box('container', 'metal', 0.4, -622.4, 6.06, 2.59, 2.44, { y: H1, tone: 1, top: true }), box('sacks', 'concrete', 0.4, -621.5, 2.2, 1.02, 0.55, { y: H1 + 2.59 }),
  box('container', 'metal', 13.6, -622.9, 6.06, 2.59, 2.44, { y: H1, tone: 2 }), box('container', 'metal', -18, -622.9, 6.06, 2.59, 2.44, { y: H1, tone: 0 }),
  // Living quarters and bridge
  box('house', 'metal', 33, Z, 15, 2.8, 14.4, { y: deck }), box('house', 'metal', 33, Z, 13.4, 2.8, 14, { y: deck + 2.8, top: true, tone: 1 }), box('bridge', 'metal', 32.4, -621.6, 10, 3, 8, { y: deck + 5.6 }),
  box('parapet', 'metal', 33, -613.2, 13.4, 1.12, 0.14, { y: deck + 5.6 }), box('crane', 'metal', 38.6, -624, 2.4, 5.2, 3, { y: deck + 5.6, tone: 1 }),
  box('vent', 'metal', -37.4, -616, 0.7, 1.5, 0.7, { y: deck }), box('vent', 'metal', -11.8, -624.4, 0.7, 1.5, 0.7, { y: deck }), box('vent', 'metal', 22.6, -623.6, 0.7, 1.5, 0.7, { y: deck }),
];

const onRig = (x: number, z: number) => x >= RIG[0] && x <= RIG[1] && z >= RIG[2] && z <= RIG[3];
const yaw = 0;
export const ship: Layout = {
  id: 'ship',
  floor: (x, z) => (z > -60 ? (onRig(x, z) ? PERCH : 0) : aboard(x, z) ? (x < foreX ? fore : deck) : 0),
  ground: (x, z) => ((z > -60 ? onRig(x, z) : aboard(x, z)) ? 'metal' : 'water'),
  bed: (x, z) => (z > -60 ? PERCH : aboard(x, z) ? deck : -5),
  blocks, slots, area: [-52, -628, 46, -612],
  hostages: [
    { x: -25.4, z: -617 }, { x: -23.8, z: -617.8 }, { x: -22.2, z: -617.1 }, { x: -20.6, z: -617.9 }, // on the forward hatch
    { x: 12.4, z: -618.2 }, { x: -3.6, z: -614 },
  ],
  terrorists: [
    { x: -27, z: -618.4, yaw: 1.3, shield: 0 }, { x: 14, z: -619, yaw: -1.2, shield: 4 }, { x: -5.2, z: -614.6, yaw: 1.3, shield: 5 },
    { x: 29, z: -615.6, yaw: 0.2, role: 'spotter' }, { x: 35, z: -615.4, yaw, to: [38, -615.4] }, { x: 2.2, z: -622.6, yaw: 0, role: 'marksman' },
    { x: -34, z: -613.4, yaw, to: [-14, -613.2] }, { x: 6, z: -613, yaw, to: [18, -613] }, { x: 23.4, z: -614, yaw: -0.3 }, { x: -12, z: -613.2, yaw: 0.3 },
    { x: -19, z: -619.4, yaw: -1.3, role: 'broker', kneel: [-18.95, -617.1] }, { x: 4.6, z: -618.2, yaw: 0.6, role: 'officer' }, { x: -46, z: -619.6, yaw: 0.2 }, { x: -40.6, z: -618, yaw, to: [-43.4, -621.6] },
  ],
  start: [4, 24], limits: [-18.5, 18.5, -8.6, 28.4],
  perch: [[-9, 8, 1.7], [-9, 10.4, 1.7], [15.5, 26, 1.3], [11, 14, 2.6], [-14, -3, 0.5], [8.5, 2.5, 0.9], [-4.5, 19, 0.7], [15.5, -2.5, 0.9]],
};
