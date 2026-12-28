import { MeshStandardNodeMaterial, Vector4, type Texture } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import { staticVelocity } from '../lighting/atmosphere.ts';

const { attribute, vec2, vec3, vec4, float, int, Fn, mix, texture, positionWorld, normalWorldGeometry, normalize, smoothstep, clamp, fwidth, sin, cos, max, min, abs, cameraViewMatrix, uniform, mrt, property } = tsl;

export const TERRAIN_LAYERS = ['gravelly_sand', 'sandy_gravel', 'sand_01', 'mud_cracked_dry_03', 'gravel_road'];

/** Blackened ground around explosions: xyz = centre, w = radius. */
export const scorch: N[] = Array.from({ length: 6 }, () => uniform(new Vector4(0, 0, 0, 0)));

export function makeTerrainMaterial(arr: { c: Texture; n: Texture; means: number[][] }, noise: Texture) {
  const mat = new MeshStandardNodeMaterial();
  const splat = attribute('splat', 'vec4'); // pebble, road, dune, crack
  const xz = positionWorld.xz;

  const layer = (i: number, uv: N) => {
    const m = arr.means[i];
    const c = texture(arr.c, uv).depth(int(i));
    const n = texture(arr.n, uv).depth(int(i));
    // Normalising by the layer mean lets one palette control every surface colour.
    return { c: c.rgb.div(vec3(m[0], m[1], m[2])), h: c.a, n };
  };

  // The surface graph runs once in colorNode; the other slots read what it stored.
  const pNormal = property('vec3', 'terrainNormal'), pRough = property('float', 'terrainRough'), pAo = property('float', 'terrainAo');
  mat.colorNode = Fn(() => {
    const m2 = texture(noise, xz.div(vec2(410, 190))).toVar();
    // Turned and warped, so its 37 m repeat never lines up with the view down the firing line.
    const m1 = texture(noise, vec2(xz.x.mul(0.86).sub(xz.y.mul(0.51)), xz.x.mul(0.51).add(xz.y.mul(0.86))).div(37).add(m2.xy.mul(0.8))).toVar();
    const m3 = texture(noise, xz.div(7.3)).toVar();
    const rot = vec2(xz.x.mul(0.8).sub(xz.y.mul(0.6)), xz.x.mul(0.6).add(xz.y.mul(0.8)));

    const g0 = layer(0, xz.div(1.7)), g1 = layer(1, rot.div(2.4)), s0 = layer(2, xz.div(3.7)), cr = layer(3, rot.div(4.6)), rd = layer(4, xz.div(vec2(3.1, 3.1)));

    // Palette (linear albedo)
    const sand = vec3(0.46, 0.315, 0.18), sandPale = vec3(0.55, 0.4, 0.25), pebble = vec3(0.4, 0.285, 0.185), pebbleDark = vec3(0.25, 0.17, 0.11), road = vec3(0.27, 0.205, 0.145), crack = vec3(0.5, 0.375, 0.25);

    // Gravel: two scans at different scales, height-blended so stones sit on top of sand.
    const gm = smoothstep(0.35, 0.65, m3.x.mul(0.6).add(m1.x.mul(0.4)).add(g1.h.sub(g0.h).mul(0.7)));
    const gc = mix(g0.c.pow(2.1), g1.c.pow(1.9), gm).mul(mix(pebble, pebbleDark, smoothstep(0.45, 0.8, m1.y).mul(0.55)));
    const gn = mix(g0.n, g1.n, gm);
    const gh = mix(g0.h, g1.h, gm);

    // Grazing views stretch a pixel over many tiles; dropping the grain there avoids a woven pattern.
    const grain = smoothstep(0.9, 0.25, max(fwidth(xz.x), fwidth(xz.y))).toVar();
    const sc = mix(vec3(1), s0.c, grain.mul(0.55)).mul(mix(sand, sandPale, smoothstep(0.3, 0.75, m2.x)));

    const wPeb = clamp(splat.x.add(m1.x.sub(0.5).mul(1.0)).add(m3.y.sub(0.5).mul(0.55)).add(gh.sub(0.5).mul(0.8)), 0, 1).toVar();
    wPeb.assign(smoothstep(0.3, 0.62, wPeb));
    const col = mix(sc, gc, wPeb).toVar();
    const nrm = mix(mix(vec4(0.5, 0.5, 0.8, 1), s0.n, grain), gn, wPeb).toVar();
    const height = mix(s0.h.mul(0.4), gh, wPeb).toVar();

    const wCr = smoothstep(0.5, 0.72, splat.w.add(m1.y.sub(0.5).mul(0.7))).toVar();
    col.assign(mix(col, cr.c.mul(crack), wCr)); nrm.assign(mix(nrm, cr.n, wCr));

    const wRd = smoothstep(0.25, 0.75, splat.y.add(m3.x.sub(0.5).mul(0.7))).toVar();
    // Tyre tracks: two compacted, darker bands along the road.
    const lane = attribute('lane', 'float');
    const ruts = smoothstep(0.55, 0.1, abs(abs(lane).sub(0.95))).mul(m3.z.mul(0.6).add(0.55));
    col.assign(mix(col, rd.c.mul(mix(road, road.mul(0.68), ruts)), wRd)); nrm.assign(mix(nrm, rd.n, wRd));

    // Large-scale tone drift: mineral stains and pale drifts seen across the basin.
    const stain = smoothstep(0.42, 0.8, m2.y.mul(0.7).add(m1.x.mul(0.35)));
    const stainAmt = stain.mul(mix(float(0.6), float(0.72), splat.z)).mul(smoothstep(-2100, -1000, xz.y));
    col.mulAssign(mix(vec3(1), vec3(0.56, 0.47, 0.4), stainAmt));
    col.mulAssign(m1.z.mul(0.24).add(0.88));

    // Wind ripples on loose sand, faded out before they alias.
    const loose = splat.z.mul(wPeb.oneMinus()).mul(wRd.oneMinus()).mul(smoothstep(0.35, 0.62, m1.w.mul(0.25).add(m2.z.mul(0.5)).add(m1.x.mul(0.3)))).toVar();
    // Crests vary mostly along X: that axis stays resolvable at the shooter's grazing angle.
    // Real ripples fork, die out and change size, so a second set of another length takes over in places.
    const ph = xz.x.mul(16.5).add(xz.y.mul(4.2)).add(m1.x.mul(34)).add(m3.x.mul(13)).toVar(), pq = xz.x.mul(10.3).sub(xz.y.mul(1.9)).add(m1.y.mul(27)).add(m3.z.mul(10)).toVar();
    const swap = smoothstep(0.4, 0.6, m3.w.mul(0.45).add(m1.z.mul(0.55))).toVar(), patch = smoothstep(0.36, 0.64, m3.y.mul(0.55).add(m1.y.mul(0.45))).mul(0.85).add(0.15);
    const calm = loose.mul(patch).toVar(), fp = smoothstep(1.7, 0.45, fwidth(ph)).mul(swap.oneMinus()).toVar(), fq = smoothstep(1.7, 0.45, fwidth(pq)).mul(swap).toVar();
    const slope = cos(ph).add(cos(ph.mul(2)).mul(0.28)).mul(fp).add(cos(pq).add(cos(pq.mul(2)).mul(0.22)).mul(fq)).mul(0.115).mul(calm).toVar();
    col.mulAssign(sin(ph).mul(fp).add(sin(pq).mul(fq)).mul(0.035).mul(calm).add(1));
    // Coarse grains gather in the troughs, and the wind leaves uneven tone between them.
    col.mulAssign(m3.z.sub(0.5).mul(0.2).add(1));

    // Scorch marks
    for (const s of scorch) {
      const d = xz.sub(s.xz).length().div(max(s.w, 0.001)).add(m3.x.sub(0.5).mul(0.7));
      col.mulAssign(mix(float(1), smoothstep(0.15, 1.0, d).mul(0.88).add(0.12), min(s.w, 1)));
    }

    const strength = mix(float(0.7), float(3.0), wPeb).mul(mix(float(1), float(0.55), wRd));
    const t = nrm.xy.mul(2).sub(1).mul(strength).add(vec2(9.4, 3.1).normalize().mul(slope).negate());
    const N0 = normalWorldGeometry;
    // Terrain is a heightfield, so world X/Z serve as the tangent frame.
    const nw = normalize(vec3(N0.x.add(t.x), N0.y, N0.z.sub(t.y)));
    const cavity = mix(float(1), clamp(height.mul(0.9).add(0.45), 0, 1), wPeb.mul(0.8));
    pNormal.assign(nw);
    pRough.assign(clamp(nrm.z.mul(0.25).add(0.74), 0, 1));
    pAo.assign(mix(float(1), nrm.w, 0.8));
    return col.mul(cavity);
  })();
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(pNormal, 0)).xyz);
  mat.roughnessNode = pRough;
  mat.aoNode = pAo;
  mat.metalnessNode = float(0);
  (mat as any).mrtNode = mrt({ velocity: staticVelocity });
  return mat;
}
