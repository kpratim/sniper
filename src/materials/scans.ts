// Scanned surfaces (PBR sets: colour, normal, roughness, occlusion) and the ways to lay them on a shape.
import type { Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import type { MapId } from '../maps/layout.ts';
import type { Assets, PackedTex } from '../core/assets.ts';

const { texture, vec2, vec3, float, abs, pow, dot, max, normalize, normalView, normalWorldGeometry, normalGeometry, positionWorld, positionGeometry, dFdx, dFdy, Fn } = tsl;

/** What each scan is used for, and its files in `public/assets/tex`. */
const FILES = {
  paint: 'green_metal_rust', iron: 'corrugated_iron_02', plate: 'metal_plate', concrete: 'concrete_wall_007', floor: 'hangar_concrete_floor',
  asphalt: 'asphalt_02', brick: 'factory_brick', felt: 'bitumen', planks: 'wood_planks', burlap: 'hessian_230', soil: 'mud_cracked_dry_03', gravel: 'gravelly_sand',
} as const;
export type ScanName = keyof typeof FILES;
export type Scans = Partial<Record<ScanName, PackedTex>> & { paint: PackedTex };
export const MAP_SCANS: Record<MapId, ScanName[]> = {
  desert: ['paint', 'planks'], warehouse: ['paint', 'iron', 'concrete', 'floor', 'asphalt', 'brick', 'felt', 'planks', 'burlap'], ship: ['paint', 'iron', 'plate', 'felt', 'planks', 'burlap'], jungle: ['paint', 'concrete', 'planks', 'burlap', 'soil', 'gravel'],
};
export async function loadScans(assets: Assets, names: ScanName[]): Promise<Scans> {
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await assets.texture(FILES[n])]))) as Scans;
}

export const luma = (c: N): N => dot(c, vec3(0.3, 0.59, 0.11));

/** Bends the surface normal, given how far the surface rises from one pixel to the next, in metres. */
export const bend: N = Fn(([dx, dy]: N[]) => {
  const P = tsl.positionView, sx = dFdx(P).toVar(), sy = dFdy(P).toVar(), n = normalView.toVar();
  const r1 = tsl.cross(sy, n).toVar(), r2 = tsl.cross(n, sx).toVar(), det = dot(sx, r1).toVar();
  const grad = tsl.sign(det).mul(dx.mul(r1).add(dy.mul(r2))).toVar(), full = abs(det);
  // Steep edges are held back, or the seams between parts would sparkle.
  const steep = tsl.length(grad).div(max(full, 1e-12)), held = float(1).div(max(steep.div(0.9), 1));
  return normalize(n.mul(full).sub(grad.mul(held)));
});
/** Bends the surface normal by a height in metres. Uses the slope between neighbouring pixels, so it works for any formula, not only textures. */
export const relief: N = Fn(([height]: N[]) => { const h = height.toVar(); return bend(dFdx(h), dFdy(h)); });

export interface Laid { /** Colour of the scan divided by its average, so that it tints without darkening. */ ratio: N; rough: N; ao: N; /** Which way and how far the normal leans, in the space of the position. */ lean: N }

const flatten = (n: N): N => { const w = pow(abs(n), vec3(4)).toVar(); return w.div(w.x.add(w.y).add(w.z)).toVar(); };
/** Rows of a texture run downward and its normals point up the picture, so heights are turned over when a wall is read. */
const sides = (p: N, metres: number): [N, N, N] => { const q = p.div(metres).toVar(); return [vec2(q.z, q.y.negate()), q.xz, vec2(q.x, q.y.negate())]; };
const leaning = (a: N, b: N, c: N, w: N): N => vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y.negate()).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z));

/** Lays a scan on from three sides. Only for use inside a shader function. */
export function around(t: PackedTex, metres: number, p: N = positionWorld, n: N = normalWorldGeometry): Laid {
  const w = flatten(n), [x, y, z] = sides(p, metres), a = texture(t.n, x).toVar(), b = texture(t.n, y).toVar(), c = texture(t.n, z).toVar(), all = a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z)).toVar();
  const col = texture(t.c, x).rgb.mul(w.x).add(texture(t.c, y).rgb.mul(w.y)).add(texture(t.c, z).rgb.mul(w.z)), s = (v: N) => v.xy.mul(2).sub(1);
  return { ratio: col.div(vec3(...t.mean)).toVar(), rough: all.z, ao: all.w, lean: leaning(s(a), s(b), s(c), w).toVar() };
}
/** Lays a scan on level ground, seen from above. */
export function ground(t: PackedTex, metres: number, p: N): Laid {
  const at = p.div(metres), c = texture(t.c, at), n = texture(t.n, at).toVar(), s = n.xy.mul(2).sub(1);
  return { ratio: c.rgb.div(vec3(...t.mean)).toVar(), rough: n.z, ao: n.w, lean: vec3(s.x, 0, s.y.negate()) };
}
/** Lays a scan along a face, by coordinates in metres with v upward. `slope` goes into `bend`. */
export function along(t: PackedTex, metres: number, at: N): Omit<Laid, 'lean'> & { slope: N } {
  const uv = vec2(at.x, at.y.negate()).div(metres), c = texture(t.c, uv), n = texture(t.n, uv).toVar(), s = n.xy.mul(2).sub(1);
  return { ratio: c.rgb.div(vec3(...t.mean)).toVar(), rough: n.z, ao: n.w, slope: vec2(dot(s, dFdx(at)), dot(s, dFdy(at))).negate().toVar() };
}
/** The slope for `bend` from a normal map laid on a moving figure or vehicle, in the space it was modelled in. */
export function slopeOn(map: Texture, metres: number, p: N = positionGeometry, n: N = normalGeometry): N {
  const w = flatten(n), [x, y, z] = sides(p, metres), s = (q: N) => texture(map, q).xy.mul(2).sub(1), lean = leaning(s(x), s(y), s(z), w).toVar();
  return vec2(dot(lean, dFdx(p)), dot(lean, dFdy(p))).negate();
}
/** Turns the lean of a scan into a normal for a fixed object. */
export const leant = (lean: N): N => normalize(tsl.cameraViewMatrix.mul(tsl.vec4(normalize(normalWorldGeometry.add(lean)), 0)).xyz);
