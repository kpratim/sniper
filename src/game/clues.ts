// What Wren has saved, carried from one mission to the next. Pure: main.ts does the storing.
import type { MapId } from '../maps/layout.ts';

/** `ledger` comes from the Desert and helps at the Warehouse; `radio` comes from the Warehouse and helps on the Ship. */
export interface Clues { ledger: boolean; radio: boolean }
export const CLUE_FROM: Partial<Record<MapId, keyof Clues>> = { desert: 'ledger', warehouse: 'radio' };

/** Reads what was stored. Anything unreadable counts as nothing saved. */
export function readClues(raw: string | null): Clues {
  try { const v = JSON.parse(raw ?? '{}'); return { ledger: v?.ledger === true, radio: v?.radio === true }; } catch { return { ledger: false, radio: false }; }
}
/** After a mission: only one that was won brings anything home. */
export function afterMission(c: Clues, map: MapId, won: boolean, fate: 'saved' | 'lost' | null): Clues {
  const k = CLUE_FROM[map]; return won && k && fate ? { ...c, [k]: fate === 'saved' } : c;
}
