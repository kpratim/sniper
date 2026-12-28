// Bakes the mud-brick ruin that marks the stop line. Local frame: x along the road, z toward the shooter, ground y = 0.
import { Geo, sd, noise3, bakeAO, clamp } from './lib/geo.mjs';
import { writeModel } from './lib/write.mjs';

const OUT = new URL('../public/assets/models/', import.meta.url).pathname;
const MUD = { c: [0.31, 0.205, 0.12, 0], rough: 0.95, metal: 0 }, WOOD = { c: [0.16, 0.1, 0.06, 0], rough: 0.9, metal: 0 };
const g = new Geo();

/** Free-standing wall from (x0,z0) to (x1,z1); height follows an eroded line and holes cut doors and windows. */
function wall(x0, z0, x1, z1, heights, holes = [], thick = 0.42) {
  const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, s0 = x0 * 7.7 + z0 * 3.1;
  const top = (u) => {
    const t = clamp(u / L) * (heights.length - 1), i = Math.min(Math.floor(t), heights.length - 2), f = t - i;
    const h = heights[i] + (heights[i + 1] - heights[i]) * f * f * (3 - 2 * f);
    return h + 0.2 * noise3(u * 1.7 + s0, 1, 2) + 0.09 * noise3(u * 6 + s0, 5, 1);
  };
  const base = (u, v) => Math.max(v - top(u), -v - 0.4, -u, u - L);
  const cuts = holes.map(([u, v, w, h]) => (a, b) => sd.box(u, v, w / 2, h / 2, 0.07)(a + 0.05 * noise3(a * 5, b * 5, s0), b + 0.05 * noise3(b * 5, a * 5, s0)));
  g.use(MUD).panel({
    shape: sd.sub(base, ...cuts), bounds: [-0.1, -0.45, L + 0.1, Math.max(...heights) + 0.5], step: 0.115, thick, bevel: 0.05,
    map: (u, v) => {
      const batter = 0.09 * (1 - clamp(v / 3)); // walls thicken toward the base
      const n = 0.04 * noise3(u * 0.8 + s0, v * 0.8, 3) + 0.007 * noise3(u * 4, v * 4 + s0, 8);
      const o = thick / 2 + batter + n;
      return [x0 + dx * u + dz * o, v, z0 + dz * u - dx * o];
    },
  });
}
// Main block, seen from the ridge (front walls at larger z)
wall(8.5, 3.4, -5.5, 3.4, [2.0, 2.7, 2.9, 2.85, 2.5, 2.8, 1.4], [[3.1, 0.95, 1.05, 2.1], [6.3, 1.55, 0.75, 0.8], [10.2, 1.5, 0.8, 0.85]]);
wall(-5.5, 3.4, -5.5, -3.2, [1.3, 2.1, 2.7, 2.4], [[3.2, 1.5, 0.8, 0.8]]);
wall(-5.5, -3.2, 8.5, -3.2, [2.4, 3.1, 3.2, 2.2, 1.1, 2.3, 2.7], [[4.6, 1.6, 0.8, 0.8]]);
wall(8.5, -3.2, 8.5, 3.4, [2.7, 2.2, 1.2, 1.9]);
wall(1.6, 3.2, 1.6, -3.0, [2.6, 2.3, 1.5, 2.6], [[3.3, 0.95, 1.0, 2.1]], 0.34);
// Collapsed annex and yard wall
wall(-6.2, 4.6, -12.5, 5.4, [1.9, 1.5, 0.7, 1.2, 0.5], [[1.9, 0.9, 1.0, 2.0]]);
wall(-12.5, 5.4, -12.9, -1.4, [0.6, 1.5, 1.7, 0.9]);
wall(-12.9, -1.4, -6.0, -2.6, [0.9, 0.5, 1.4, 2.0]);
wall(20.5, 4.8, 9.6, 4.2, [0.35, 0.9, 1.0, 0.5, 1.15, 0.8], [], 0.34);
// Roof beams, most of them fallen
g.use(WOOD);
for (let i = 0; i < 9; i++) {
  const x = -4.8 + i * 0.72, fallen = i > 4 && i < 8, y = 2.62 + 0.05 * noise3(i, 3, 1);
  g.tube([[x, y, 3.75], [x + 0.03, y - 0.03, 0.4], [x - 0.02, fallen ? 0.35 : y, -3.4]], (t) => 0.075 - t * 0.012, 7);
}
for (let i = 0; i < 7; i++) g.tube([[-5.2 + i * 0.1, 2.72, 3 - i * 0.85], [-1.8, 2.75, 3 - i * 0.85 + 0.1 * noise3(i, 1, 1)]], 0.028, 5);
// What is left of the flat mud roof keeps the rooms dark
g.use(MUD);
for (const [x0, x1, z0, z1, s] of [[-5.4, -1.9, -3.1, 3.3, 1], [1.8, 6.4, -3.1, 1.2, 5]]) g.panel({
  shape: (u, v) => Math.max(x0 - u, u - x1 - 0.5 * noise3(v * 1.1, s, 2), z0 - v, v - z1 - 0.6 * noise3(u * 1.2, s, 7)), bounds: [x0 - 0.1, z0 - 0.1, x1 + 0.7, z1 + 0.8], step: 0.16, thick: 0.2, bevel: 0.04,
  map: (u, v) => [u, 2.86 - 0.12 * Math.sin((u - x0) * 0.8) + 0.03 * noise3(u, v, s), -v], flip: false,
});
// Rubble spilling from the breaches
g.use(MUD);
for (const [cx, cz, r, n] of [[8.6, 2.4, 1.9, 60], [-9.6, 5.1, 1.6, 45], [3.8, -3.1, 1.8, 50], [-5.4, 3.8, 1.3, 30], [13.6, 4.7, 1.2, 24]]) for (let i = 0; i < n; i++) {
  const a = i * 2.4, d = Math.sqrt((i + 0.5) / n) * r, s = 0.1 + 0.3 * Math.abs(noise3(i, cx, 4)), h = (1 - d / r) * 0.55;
  g.at(cx + Math.cos(a) * d * 1.3, h * 0.8, cz + Math.sin(a) * d, i * 1.3, i * 2.1, i * 0.7, (q) => q.box(s * 1.5, s * 0.8, s, 0.035));
}
bakeAO(g, { rays: 48, dist: 2.4, ground: 0, power: 1.15 });
await writeModel(`${OUT}ruin.glb`, [{ name: 'ruin', geo: g, lods: [36000, 9000] }]);
