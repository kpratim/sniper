// How well the terrorists have Wren's position fixed. Pure.
import type { Act } from './mission.ts';

/** Seconds after the trucks stop before anyone works out where the shot came from. */
export const SEARCH_TIME = 9;
/** Difficulty: how fast they close in on Wren, how good they can get, and what a hit costs out of 100. */
export const RESCUE = { rise: 1 / 110, cap: 0.42, chance: 0.075, damage: 11 };
const FLOOR = 0.03;

export class Threat {
  focus = FLOOR;
  update(dt: number, act: Act, speed: number) {
    if (act !== 'rescue') return;
    if (speed > 1.5) this.focus = FLOOR + (this.focus - FLOOR) * Math.exp(-dt * 1.3);
    else this.focus = this.focus > RESCUE.cap ? Math.max(RESCUE.cap, this.focus - dt * 0.4) : Math.min(RESCUE.cap, this.focus + RESCUE.rise * dt);
  }
  /** Muzzle flash and dust give the position away a little. */
  shotFired() { this.focus = Math.min(1, this.focus + 0.008); }
  hitChance(prone: boolean, speed: number) { return RESCUE.chance * this.focus * (prone ? 0.65 : 1) * (speed > 4 ? 0.3 : speed > 1.5 ? 0.6 : 1); }
}
