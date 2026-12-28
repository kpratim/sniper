import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The packed photos already contain the sun, so it must stand where the shadows say it does.
const pairs = (file: string) => Object.fromEntries([...readFileSync(file, 'utf8').matchAll(/^\s*(desert|warehouse|ship): \{.*?sun: \[([\d.]+), ([\d.]+)\]/gm)].map((m) => [m[1], [+m[2], +m[3]]]));

describe('photographed skies', () => {
  const game = pairs('src/lighting/mood.ts'), photo = pairs('scripts/build-skies.mjs'), haze = JSON.parse(readFileSync('public/assets/sky/haze.json', 'utf8'));
  for (const map of ['desert', 'warehouse', 'ship']) it(`${map}: the sun in the photo matches the light`, () => {
    expect(game[map]).toHaveLength(2); expect(photo[map]).toEqual(game[map]);
    for (const part of ['c', 'g']) expect(existsSync(`public/assets/sky/${map}_${part}.webp`)).toBe(true);
    expect(haze[map]).toHaveLength(32); for (const c of haze[map].flat()) expect(c).toBeGreaterThan(0.02);
  });
});
