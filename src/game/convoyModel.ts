// Driving logic for the convoy. Pure: x runs along the road, trucks drive toward -x, index 0 leads.
export const SPACING = 15;
export const CRUISE = 4.5;
export const START_X = 250;
/** The convoy counts as in view once its lead truck is this close. */
export const SIGHT_X = 200;
/** Closest two stopped trucks sit, centre to centre. */
export const MIN_GAP = 7.4;
const BRAKE = 5.5;

export interface Car {
  x: number; speed: number;
  driverDead: boolean; engine: number; flats: number; wrecked: boolean;
  /** Stopped for good. */
  halted: boolean;
}
export const newConvoy = (n = 5, lead = START_X): Car[] => Array.from({ length: n }, (_, i) => ({ x: lead + i * SPACING, speed: CRUISE, driverDead: false, engine: 0, flats: 0, wrecked: false, halted: false }));
export const disabled = (c: Car) => c.wrecked || c.driverDead || c.engine > 0 || c.flats >= 2;

/** `stop` is the order to halt: every truck brakes at once. */
export function stepConvoy(cars: Car[], dt: number, stop: boolean) {
  cars.forEach((c, i) => {
    let want = c.flats === 1 ? CRUISE * 0.6 : CRUISE;
    if (stop || c.halted || disabled(c)) want = 0;
    for (let k = 0; k < i; k++) { const gap = c.x - cars[k].x - MIN_GAP; if (gap >= -MIN_GAP) want = Math.min(want, Math.sqrt(Math.max(0, 8 * (gap - 0.6) + 0.5 * cars[k].speed ** 2))); }
    const rate = c.wrecked ? 7 : want < c.speed ? BRAKE : 2;
    c.speed += Math.max(-rate * dt, Math.min(rate * dt, want - c.speed));
    if (c.speed < 0.02) c.speed = 0;
    c.x -= c.speed * dt;
    if (stop && c.speed < 0.25) { c.halted = true; c.speed = 0; }
  });
}
export const allStopped = (cars: Car[]) => cars.every((c) => c.halted);
/** A truck under its own power beyond the line has got away. */
export const escaped = (cars: Car[], line: number) => cars.some((c) => c.x < line && !c.halted && !disabled(c));
