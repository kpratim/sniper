// Mission state machine. Pure: the game feeds it facts every step and reacts to the events it returns.
import type { MapId } from '../maps/layout.ts';
export type Act = 'ridge' | 'convoy' | 'rescue' | 'won' | 'lost';
export type LoseReason = 'escaped' | 'hostage' | 'blast' | 'killed';
/** Terrorists on every map but the Jungle, which has more. */
export const TERRORISTS = 14;
export const CAMP_CREW = 20;
export const crewOf = (map: MapId) => (map === 'jungle' ? CAMP_CREW : TERRORISTS);
export const HOSTAGES = 6;

export interface Facts {
  /** Terrorists still alive. */
  alive: number;
  /** The convoy is close enough to engage. */
  convoyInSight: boolean;
  /** Every truck stands still for good. */
  stopped: boolean;
  truckEscaped: boolean;
  playerDead: boolean;
  /** How a hostage was hurt, if one was. */
  hostageLost: 'hostage' | 'blast' | null;
}
export type MissionEvent = { type: 'act'; act: Act } | { type: 'won' } | { type: 'lost'; reason: LoseReason };

export class Mission {
  act: Act = 'ridge';
  time = 0;
  reason: LoseReason | null = null;
  get over() { return this.act === 'won' || this.act === 'lost'; }

  update(dt: number, f: Facts): MissionEvent[] {
    if (this.over) return [];
    const out: MissionEvent[] = [], go = (act: Act) => { this.act = act; out.push({ type: 'act', act }); };
    this.time += dt;
    // A hostage counts before anything else: one bullet that ends the fight and a hostage has not saved anyone.
    const reason: LoseReason | null = f.hostageLost ?? (f.playerDead ? 'killed' : f.truckEscaped ? 'escaped' : null);
    if (reason) { this.reason = reason; go('lost'); out.push({ type: 'lost', reason }); return out; }
    if (f.alive <= 0) { go('won'); out.push({ type: 'won' }); return out; }
    if (this.act === 'ridge' && f.convoyInSight) go('convoy');
    if (this.act === 'convoy' && f.stopped) go('rescue');
    return out;
  }
}

/** Seconds between the first shot and the drivers hitting the brakes. */
export const REACTION = 0.9;
/** Turns the first shot into the order to stop. A shot fired too early counts once the convoy is in view. */
export class Halt {
  private t = REACTION;
  ordered = false;
  /** Returns true once, when the order is given. */
  update(dt: number, shots: number, inSight: boolean): boolean {
    if (this.ordered || shots <= 0 || !inSight || (this.t -= dt) > 0) return false;
    return (this.ordered = true);
  }
}
