// The men who matter, and what changes when each of them falls. Pure.

/** Spotter: finds Wren. Officer: moves the others about. Marksman: one dangerous shot at a time. Clerk: destroys the evidence. Broker: hides among the crew of the ship. */
export type Role = 'spotter' | 'officer' | 'marksman' | 'clerk' | 'broker';

/** Seconds after the trucks stop, or after the alarm, until they know where Wren is: with the spotter, and without him. */
export const SEARCH = { helped: 9, alone: 25 };
export const searchTime = (spotter: boolean) => (spotter ? SEARCH.helped : SEARCH.alone);

/** Seconds: before his first order, between orders, how long he waves before they move, how long they stand about when he falls, and how much later they react to the alarm if he is already dead. */
export const OFFICER = { first: 7, gap: 14, wave: 1.6, freeze: 5, late: [1.2, 3] } as const;

/** Seconds his scope glints before he fires, stays up afterwards to see whether he hit, and rests from one shot to the next glint; chance to hit if Wren has stayed within `near` metres, or gone further than `far`; damage out of 100. */
export const MARKSMAN = { glint: 3, look: [2.6, 4], rest: [11, 14], stay: 0.7, gone: 0.1, near: 0.6, far: 2, damage: 35 } as const;
/** Chance that he hits after Wren has moved this many metres since the glint began. */
export function snipeChance(moved: number): number {
  const { stay, gone, near, far } = MARKSMAN, k = Math.min(1, Math.max(0, (moved - near) / (far - near)));
  return stay + (gone - stay) * k;
}

/** Seconds after the thirteenth man has fallen until each line about the last one: two from Oda, one from the Broker, then two hints. */
export const HUNT = [1.4, 5.4, 12.5, 26, 42] as const;

/** During the search: how close to the Broker the crosshair has to rest, in metres, and for how many seconds, before he draws his pistol. He never fires it. */
export const STARE = { near: 0.55, time: 0.7 } as const;

/** Seconds of work it takes the clerk to destroy the evidence once he has reached it. */
export const WORK = 40;
/** The ledger or the radio. */
export class Evidence {
  left = WORK; begun = false;
  /** Null until it is decided. */ fate: 'saved' | 'lost' | null = null;
  /** The clerk works on it. Returns true at the moment it is gone. */
  work(dt: number): boolean {
    if (this.fate) return false;
    this.begun = true; this.left = Math.max(0, this.left - dt);
    if (this.left > 0) return false;
    this.fate = 'lost'; return true;
  }
  /** The clerk is dead. Returns true if that saved it. */
  clerkFell(): boolean { if (this.fate) return false; this.fate = 'saved'; return true; }
}
