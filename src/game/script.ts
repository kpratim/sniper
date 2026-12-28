// Radio lines. docs/STORY.md holds the same script with stage directions.
import type { MapId } from '../maps/layout.ts';

export type LineId = 'open1' | 'open2' | 'open3' | 'sight1' | 'sight2' | 'nearRuin' | 'stopped' | 'green' | 'shield' | 'fuel' | 'found' | 'three' | 'end' | 'escaped' | 'hostage' | 'blast' | 'killed';
export const LINES: Record<LineId, string> = {
  open1: 'Kite, this is Oda. They have six of ours. Aid workers.',
  open2: 'Five trucks on the Dead Road. You are the only one close enough.',
  open3: 'Get to the crest and get low.',
  sight1: "Dust on the road, right side. That's them.",
  sight2: "One shot, into the sand. They'll stop to look for you.",
  nearRuin: "They're almost at the ruin. Kite, fire now.",
  stopped: "They've stopped. Everyone's getting out.",
  green: 'Green line means ours. Do not hit them.',
  shield: 'Some of them are hiding behind our people. Take your time.',
  fuel: 'Mind the fuel and the ammunition. Our people are right next to it.',
  found: "They've worked out where you are. Stay low.",
  three: 'Three left.',
  end: 'All six. Come home, Kite.',
  escaped: "They're past the ruin. We've lost them.",
  hostage: 'Kite... that was one of ours.',
  blast: 'The blast caught one of ours.',
  killed: 'Kite? ...Kite, answer me.',
};
/** Lines that differ on the other two maps. */
const OTHER: Record<MapId, Partial<Record<LineId, string>>> = {
  desert: {},
  warehouse: {
    open1: 'Kite, this is Oda. They took six people from the mill. The night shift.',
    open2: "They're holding them in the old warehouse. The whole front is open.",
    open3: 'Get to the edge of the roof and get low.',
    sight1: "That's the place. Fourteen of them, and they don't know you're there.",
    sight2: "Take your time with the first shot. After that they'll all run for cover.",
    stopped: "They heard that. They're running for cover.",
    end: 'All six. Come down off that roof, Kite.',
  },
  ship: {
    open1: 'Kite, this is Oda. They took the Marisol last night. Six crew are still aboard.',
    open2: "She's at anchor right in front of your platform. Nobody else can get near her.",
    open3: 'Get to the edge of the deck and get low.',
    sight1: "There she is. Fourteen of them, and they don't know you're there.",
    sight2: "Take your time with the first shot. After that they'll all run for cover.",
    stopped: "They heard that. They're running for cover.",
    end: "All six. A boat's on its way to them. Come home, Kite.",
  },
};
export const line = (map: MapId, id: LineId) => OTHER[map][id] ?? LINES[id];
