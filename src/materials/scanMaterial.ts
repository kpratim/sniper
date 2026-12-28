import { DoubleSide, MeshStandardNodeMaterial, Color, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import type { PackedTex } from '../core/assets.ts';
import { atmos, staticVelocity } from '../lighting/atmosphere.ts';

const { texture, uv, vec2, vec3, float, sqrt, saturate, dot, normalMap, mix, mrt, normalWorld, positionWorld, positionLocal, positionGeometry, smoothstep, sin, max, pow, normalize, cameraPosition, faceDirection } = tsl;

/** Rebuilds an RGB-encoded normal from the packed XY pair. */
export const packedNormal = (n: N, scale: N | number = 1) => {
  const xy = n.xy.mul(2).sub(1);
  const z = sqrt(saturate(float(1).sub(dot(xy, xy))));
  return normalMap(vec3(xy, z).mul(0.5).add(0.5), vec2(float(scale)));
};

export interface ScanOptions { tint?: [number, number, number]; tintAmount?: number; dust?: number; /** What has settled: sand, if not given. */ dustColor?: [number, number, number]; metal?: number; /** pulls scan hues toward grey before tinting */ mute?: number; isStatic?: boolean; noise?: Texture }

/** Scanned rocks and props: recoloured toward the site palette with sand settled on upward faces. */
export function scanMaterial(t: PackedTex, o: ScanOptions = {}) {
  const m = new MeshStandardNodeMaterial();
  const c = texture(t.c, uv()), n = texture(t.n, uv());
  let col: N = c.rgb;
  if (o.mute) col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))), o.mute);
  if (o.tint) {
    const k = o.tintAmount ?? 0.7;
    col = col.mul(vec3(...o.tint.map((v, i) => 1 + (v / t.mean[i] - 1) * k)));
  }
  // Scans have no colour on faces that were never photographed; those texels are black.
  if (o.tint) col = mix(vec3(...o.tint).mul(0.7), col, smoothstep(0.002, 0.014, dot(c.rgb, vec3(0.3, 0.59, 0.11))));
  if (o.dust) {
    const j = o.noise ? texture(o.noise, positionWorld.xz.div(1.9)).x : float(0.5);
    const d = smoothstep(0.45, 0.95, normalWorld.y.add(j.sub(0.5).mul(0.6))).mul(o.dust);
    col = mix(col, vec3(...(o.dustColor ?? [0.45, 0.32, 0.2])), d);
  }
  m.colorNode = col;
  m.normalNode = packedNormal(n, 1.15);
  m.roughnessNode = n.z;
  m.aoNode = n.w;
  m.metalnessNode = float(o.metal ?? 0);
  if (o.isStatic !== false) (m as any).mrtNode = mrt({ velocity: staticVelocity });
  return m;
}

/** Dry desert plants: cut-out leaves, light leaking through toward the sun, and wind sway. */
export function plantMaterial(t: PackedTex, tint: [number, number, number], amount = 0.6, sway = 1) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide });
  const c = texture(t.c, uv()), n = texture(t.n, uv());
  const base = c.rgb.mul(vec3(...tint.map((v, i) => 1 + (v / t.mean[i] - 1) * amount)));
  const view = normalize(cameraPosition.sub(positionWorld));
  const back = pow(max(dot(view, atmos.uSunDir.negate()), 0), 3).mul(0.9).add(0.12);
  m.colorNode = base;
  m.emissiveNode = base.mul(vec3(1, 0.78, 0.5)).mul(back).mul(atmos.uDay);
  m.opacityNode = c.a;
  m.alphaTest = 0.4;
  m.normalNode = packedNormal(n, 0.7).mul(faceDirection.mul(0).add(1));
  m.roughnessNode = float(0.92);
  m.aoNode = n.w;
  // Sway is computed from the plant's own geometry; positionLocal already includes the instance transform here.
  const pg = positionGeometry, h = max(pg.y, 0);
  const g = atmos.uTime;
  m.positionNode = positionLocal.add(vec3(sin(g.mul(1.7).add(pg.z.mul(3)).add(positionLocal.x)), 0, sin(g.mul(2.3).add(pg.x.mul(4)))).mul(h.mul(h)).mul(0.012 * sway));
  (m as any).mrtNode = mrt({ velocity: staticVelocity });
  return m;
}
void Color;
