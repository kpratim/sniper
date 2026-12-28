// Real skies and a real hall, photographed with their full range of brightness (HDRI). They are the sky you see, the light on everything and the reflections.
// `scripts/build-skies.mjs` makes the files; the numbers here must match it.
import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import type { MapId } from '../maps/layout.ts';
import { atmos, setHaze } from './atmosphere.ts';
import { nightHaze, nightSky } from './night.ts';

const { vec2, float, Fn, texture, atan, asin, exp2, interleavedGradientNoise, screenCoordinate, normalize } = tsl;
const LOW = -7, SPAN = 13, TOP = 90, BOTTOM = -2.5, BASE = `${import.meta.env.BASE_URL}assets/sky/`;
interface Pair { colour: Texture; gain: Texture }
/** The jungle has no photo: its night sky is worked out. */ let night = false;
let sky: Pair | null = null, hall: Pair | null = null;

async function pair(name: string): Promise<Pair> {
  const load = async (file: string, srgb: boolean) => {
    const t = await new TextureLoader().loadAsync(`${BASE}${file}.webp`); t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.flipY = false;
    t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; return t;
  };
  const [colour, gain] = await Promise.all([load(`${name}_c`, true), load(`${name}_g`, false)]); return { colour, gain };
}
/** Loads the panoramas of a map. Call before any material of the world is made. */
export async function loadPanorama(map: MapId) {
  if ((night = map === 'jungle')) return;
  const [a, b, haze] = await Promise.all([pair(map), map === 'warehouse' ? pair('hall') : null, fetch(`${BASE}haze.json`).then((r) => { if (!r.ok) throw new Error('Sky files are missing. Run: node scripts/build-skies.mjs'); return r.json(); })]);
  sky = a; hall = b; setHaze(haze[map]);
}
export const hasHall = () => !!hall;
/** Call once the moon has its place. */
export function hazeByNight() { if (night) setHaze(nightHaze()); }

/** Colour times brightness. The level is chosen by hand, because the seam at the back would otherwise show as a line. */
const read = (p: Pair, uv: N, level: N): N => texture(p.colour, uv).level(level).rgb.mul(exp2(texture(p.gain, uv).level(level.sub(3).max(0)).r.mul(SPAN).add(LOW)));
const around = (d: N): N => atan(d.z, d.x).div(6.283185).add(0.5);
/** Light arriving from a direction above the horizon. `blur`: each step halves the detail. */
export const skyLight = Fn(([dir, blur]: N[]) => { const d = normalize(dir).toVar(); if (night) return nightSky(d, blur).mul(atmos.uSky); const e = asin(d.y.clamp(-1, 1)).mul(57.29578); return read(sky!, vec2(around(d), float(TOP).sub(e).div(TOP - BOTTOM).clamp(0.0005, 0.9995)), blur).mul(atmos.uSky); });
/** The same inside the hall, in every direction. */
export const hallLight = Fn(([dir]: N[]) => { const d = normalize(dir).toVar(); return read(hall!, vec2(around(d), float(0.5).sub(asin(d.y.clamp(-1, 1)).div(3.14159265))), float(1)).mul(atmos.uHall); });
/** Tiny noise that hides the steps between 8-bit colours in a smooth sky. */
export const dither = (c: N): N => c.mul(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.012).add(1));
