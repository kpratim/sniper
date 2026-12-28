import type { MapId } from '../maps/index.ts';

export type Quality = 'low' | 'high' | 'ultra';
/** `scale` is the drawn size as a part of the canvas; `pixelRatio` is the largest canvas size relative to the window. */
export const QUALITY: Record<Quality, { scale: number; shadow: number; ao: boolean; blur: number; pixelRatio: number }> = {
  low: { scale: 0.55, shadow: 1024, ao: false, blur: 0, pixelRatio: 1 },
  high: { scale: 0.68, shadow: 1536, ao: false, blur: 6, pixelRatio: 1.5 },
  ultra: { scale: 1, shadow: 2048, ao: true, blur: 10, pixelRatio: 1.5 },
};

/** Desert and Jungle cost about twice as much per pixel, so High draws at most this many pixels per window pixel there, along each side. */
const HEAVY: readonly MapId[] = ['desert', 'jungle'], HEAVY_DETAIL = 0.75;
/** Detail is never lowered below this part of the canvas: the temporal filter cannot rebuild a sharp picture from less. */
const LEAST = 0.5;
/** Mean frame time, in ms, above which the picture is made smaller. Desert on an M1 takes about 19. */
export const LATE = 23;

/** What is given up, in order, when frames stay late. Both are factors on the chosen quality. */
const STEPS = [{ detail: 1, output: 1 }, { detail: 0.88, output: 1 }, { detail: 0.88, output: 0.85 }, { detail: 0.8, output: 0.75 }, { detail: 0.8, output: 0.67 }];

/** Canvas pixels per window pixel, and drawn pixels per canvas pixel, for a screen and a number of steps given up. */
export function sizing(q: Quality, map: MapId, screenRatio: number, step = 0): { ratio: number; scale: number } {
  const c = QUALITY[q], s = STEPS[Math.min(step, STEPS.length - 1)], full = Math.min(screenRatio, c.pixelRatio);
  const scale = q === 'high' && HEAVY.includes(map) ? Math.min(c.scale, HEAVY_DETAIL / full) : c.scale;
  return { ratio: full * s.output, scale: Math.max(Math.min(scale, LEAST), scale * s.detail) };
}

/** The next step that makes the picture smaller, or null when nothing is left to give up. */
export function lower(q: Quality, map: MapId, screenRatio: number, step: number): number | null {
  const now = sizing(q, map, screenRatio, step);
  for (let n = step + 1; n < STEPS.length; n++) { const s = sizing(q, map, screenRatio, n); if (s.ratio * s.scale < now.ratio * now.scale - 1e-6) return n; }
  return null;
}
