// Time of day and weather of each map.
import type { MapId } from '../maps/layout.ts';
import { atmos } from './atmosphere.ts';
import { hazeByNight } from './panorama.ts';
import type { Sun } from './sun.ts';

type RGB = [number, number, number];
interface Mood { /** Height and direction in degrees; see `setSun`. `scripts/build-skies.mjs` turns the photographed sky to match. */ sun: [number, number]; /** Colour of the sunlight, measured in the photo. */ light: RGB; power: number; /** Strength of the photo. */ sky: number; fog: number; /** Light coming back up from the ground. */ ground: RGB; /** Light through leaves; 1 if not given. */ leaf?: number; /** Dust on the ground and how much, if it is not sand. */ dust?: { dust: RGB; dusty: number } }
const MOODS: Record<MapId, Mood> = {
  // Late afternoon under a clear, hazy sky.
  desert: { sun: [19.1, 24], light: [1, 0.8, 0.57], power: 17, sky: 1.2, fog: 0.000062, ground: [0.62, 0.45, 0.29] },
  // Soon after sunrise. The sun comes from behind Wren and shines deep into the hall.
  warehouse: { sun: [12.5, 63], light: [1, 0.82, 0.52], power: 9.5, sky: 2, fog: 0.00007, ground: [0.17, 0.16, 0.14], dust: { dust: [0.42, 0.4, 0.37], dusty: 0.3 } },
  // Late morning at sea.
  ship: { sun: [47.9, 50], light: [1, 0.96, 0.88], power: 9.5, sky: 2.1, fog: 0.00004, ground: [0.03, 0.085, 0.12], dust: { dust: [0.5, 0.5, 0.5], dusty: 0 } },
  // A clear night with a high moon, to Wren's left.
  jungle: { sun: [36, -24], light: [0.6, 0.74, 1], power: 1.05, sky: 1.35, fog: 0.0003, ground: [0.0045, 0.006, 0.0045], leaf: 0.12, dust: { dust: [0.1, 0.085, 0.06], dusty: 0.12 } },
};

/** Sets sun and haze. Call before the sky is captured for ambient light. */
export function setMood(map: MapId, sun: Sun) {
  const m = MOODS[map]; sun.set(...m.sun); sun.light.color.setRGB(...m.light); sun.light.intensity = m.power;
  atmos.uSunColor.value.setRGB(...m.light); atmos.uSky.value = m.sky; atmos.uFogDensity.value = m.fog; atmos.uGround.value.setRGB(...m.ground); atmos.uDay.value = m.leaf ?? 1; hazeByNight(); return m.dust ?? null;
}
