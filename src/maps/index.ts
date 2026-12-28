// The four missions: what each is called, how it is told, and its map.
import type { Act, LoseReason } from '../game/mission.ts';
import type { Layout, MapId } from './layout.ts';
import { jungle } from './jungle.ts';
import { ship } from './ship.ts';
import { warehouse } from './warehouse.ts';

export type { MapId } from './layout.ts';
export interface Mission { id: MapId; name: string; lead: string; /** Picture behind the loading screen and on the menu. */ art: string; loading: string; /** Null for the desert, which has trucks and its own terrain. */ layout: Layout | null; goals: Partial<Record<Act, string>>; lost: Partial<Record<LoseReason, { title: string; hint: string }>>; /** Wording of the button that skips the run at the start. */ again: string; /** Dark: Wren carries night vision, and a laser on the rifle. */ night?: boolean; /** What covers a shot, and how the scope says so. */ noise?: string; /** Start of a second result button. */ finish: string; /** How the results tell what became of the evidence. */ clue?: { name: string; saved: string; lost: string } }

const lost: Mission['lost'] = {
  hostage: { title: 'You shot a hostage', hint: 'Hostages have a green outline in the scope. Hold your breath with Space before a close shot.' },
  killed: { title: 'Wren was killed', hint: 'They find you after a while. Lie down, or move along the edge when they are close.' },
};
const calm: Mission['goals'] = { convoy: 'Shoot while it is loud, at a man nobody is watching', rescue: 'Kill the terrorists. Do not hit anyone outlined in green.' };
export const MISSIONS: Record<MapId, Mission> = {
  desert: {
    id: 'desert', name: 'Desert', art: 'loading', loading: 'Loading the desert', layout: null, clue: { name: 'Ledger', saved: 'Saved', lost: 'Burned' }, again: 'Try again from the crest', finish: 'Hostages safe',
    lead: 'Five trucks are carrying six kidnapped aid workers across the desert. One shot will stop them. Kill the terrorists, and do not hit anyone outlined in green.',
    goals: { ridge: 'Get to the crest', convoy: 'Fire one shot to stop the convoy', rescue: 'Kill the terrorists. Do not hit anyone outlined in green.' },
    lost: {
      hostage: lost.hostage, killed: { title: 'Wren was killed', hint: 'They find you after a while. Lie down, or move along the crest when they are close.' },
      escaped: { title: 'The convoy got away', hint: 'One shot stops all five trucks. Fire before they reach the ruin.' }, blast: { title: 'A hostage died in the blast', hint: 'Fuel and ammunition explode. Check who is standing near a truck before you hit it.' },
    },
  },
  warehouse: {
    id: 'warehouse', name: 'Warehouse', art: 'warehouse', loading: 'Loading the warehouse', layout: warehouse, noise: 'Train', clue: { name: 'Radio', saved: 'Saved', lost: 'Smashed' }, again: 'Try again from the roof edge', finish: 'Hostages safe',
    lead: 'Six mill workers are held in an old warehouse with its front torn open. You are on the roof across the yard. A passing train covers the sound of your rifle. In the quiet, one shot alerts all 14 terrorists.',
    goals: { ridge: 'Get to the edge of the roof and lie down', ...calm }, lost,
  },
  ship: {
    id: 'ship', name: 'Ship', art: 'ship', loading: 'Loading the ship', layout: ship, noise: 'Pump', again: 'Try again from the platform edge', finish: 'Hostages safe',
    lead: 'A freighter has been taken with six of its crew on deck. You are on an abandoned gas platform 600 metres away. The Broker, who sells the people he takes, is on board. A pump on board covers the sound of your rifle. In the quiet, one shot alerts all 14 terrorists.',
    goals: { ridge: 'Get to the edge of the platform and lie down', ...calm }, lost,
  },
  jungle: {
    id: 'jungle', name: 'Jungle', art: 'jungle', loading: 'Loading the jungle', layout: jungle, night: true, noise: 'Howlers', again: 'Try again from the edge of the rock', finish: 'Hostages safe',
    lead: 'Night. Six researchers are held in a camp on the far bank of a river. You have night vision and a laser that shows where the bullet will land. Howling monkeys cover the sound of your rifle. In the quiet, one shot alerts all 20 terrorists. Shoot out the lights, and they notice less.',
    goals: { ridge: 'Press N for night vision. Get to the edge of the rock and lie down', ...calm }, lost,
  },
};
export const isMap = (s: string | null): s is MapId => s === 'desert' || s === 'warehouse' || s === 'ship' || s === 'jungle';
