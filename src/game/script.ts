// Radio lines. docs/STORY.md holds the same script with stage directions.
import type { MapId } from '../maps/layout.ts';

export type LineId = 'goggles' | 'laser' | 'monkey' | 'open1' | 'open2' | 'open3' | 'sight1' | 'sight2' | 'watch' | 'unheard' | 'seen' | 'spotted' | 'ledger' | 'log' | 'train' | 'spotter' | 'spotterDown' | 'officer' | 'officerDown' | 'glint' | 'again' | 'marksmanDown' | 'burning' | 'bookSaved' | 'bookLost' | 'smashing' | 'radioSaved' | 'radioLost' | 'nearRuin' | 'stopped' | 'green' | 'shield' | 'fuel' | 'found' | 'three' | 'voice' | 'known' | 'taunt' | 'aboard' | 'early' | 'last1' | 'last2' | 'last3' | 'last4' | 'last5' | 'endFound' | 'end' | 'escaped' | 'hostage' | 'blast' | 'killed';
export const LINES: Record<LineId, string> = {
  goggles: "You won't see much out there. Press N for your night vision.",
  laser: 'The laser is on. The bullet goes where the red dot is.',
  monkey: 'That was a monkey, Kite. The rest will be loud for a while.',
  open1: 'Kite, this is Oda. They have six of ours. Aid workers.',
  open2: 'Five trucks on the Dead Road. You are the only one close enough.',
  open3: 'Get to the crest and get low.',
  sight1: "Dust on the road, right side. That's them.",
  sight2: "One shot, into the sand. They'll stop to look for you.",
  watch: 'Pick a man nobody else is looking at.',
  unheard: 'Nobody noticed that.',
  seen: 'He saw that. Stop him before he shouts.',
  spotted: "They've found out. They're running for cover.",
  ledger: "Their posts are in the ledger. The spotter is on the office roof, on the left. I'll call the trains.",
  log: "I kept their radio on. The Broker is aboard, and he is dressed as crew. Trust the green line.",
  train: 'Train coming. Get ready.',
  spotter: 'One of them has binoculars. While he lives, they will find you fast.',
  spotterDown: "That was their spotter. Now they'll need longer to find you.",
  officer: 'The one who points is their officer. He moves them about.',
  officerDown: "Their officer's down. They don't know what to do.",
  glint: 'A glint. He has you in his scope. Shoot him, or move.',
  again: 'There, the glint again.',
  marksmanDown: "That's their marksman gone.",
  burning: "He's burning something. Kite, that book. Don't let him finish.",
  bookSaved: "The book's still there. We'll want to read that.",
  bookLost: "It's ash. Whatever was in it, he didn't want us to know.",
  smashing: "He's smashing the radio. Kite, stop him before he's done.",
  radioSaved: "Their radio still works. I'll listen in.",
  radioLost: "That radio's finished. We'll hear nothing from it now.",
  nearRuin: "They're almost at the ruin. Kite, fire now.",
  stopped: "They've stopped. Everyone's getting out.",
  green: 'Green line means ours. Do not hit them.',
  shield: 'Some of them are hiding behind our people. Take your time.',
  fuel: 'Mind the fuel and the ammunition. Our people are right next to it.',
  found: "They've worked out where you are. Stay low.",
  three: 'Three left.',
  voice: 'You on the roof. Do you know what they pay for a sniper?',
  known: 'I know that voice. He sat at my table. He got me home.',
  aboard: "The Broker is on that ship. I would know his face. You won't see it from there.",
  taunt: 'You again. I should have put you in the book.',
  early: 'Crew clothes, and no green line. Kite, that was the Broker.',
  last1: "Thirteen. Where's the last one?",
  last2: 'Nobody has left that ship. Count our people again.',
  last3: 'Take your time. One wrong shot, and you are in my line of work.',
  last4: 'Seven on their knees. We came for six.',
  last5: 'One of the seven has no green line. That one is him.',
  endFound: "That was him. And all six are alive. A boat's on its way. Come home, Kite.",
  end: 'All six. Come home, Kite.',
  escaped: "They're past the ruin. We've lost them.",
  hostage: 'Kite... that was one of ours.',
  blast: 'The blast caught one of ours.',
  killed: 'Kite? ...Kite, answer me.',
};
/** Lines that differ on the other maps. */
const OTHER: Record<MapId, Partial<Record<LineId, string>>> = {
  desert: {},
  warehouse: {
    open1: 'Kite, this is Oda. They took six people from the mill. The night shift.',
    open2: "They're holding them in the old warehouse. The whole front is open.",
    open3: 'Get to the edge of the roof and get low.',
    sight1: "That's the place. Fourteen of them, and they don't know you're there.",
    sight2: "A train runs behind the hall. While it passes, they won't hear your rifle.",
    stopped: "They heard that. They're running for cover.",
    end: 'All six. Come down off that roof, Kite.',
  },
  ship: {
    open1: 'Kite, this is Oda. They took the Marisol last night. Six crew are still aboard.',
    open2: "She's at anchor right in front of your platform. Nobody else can get near her.",
    open3: 'Get to the edge of the deck and get low.',
    sight1: "There she is. Fourteen of them, and they don't know you're there.",
    sight2: "They're pumping out the hold. While the pump runs, they won't hear your rifle.",
    stopped: "They heard that. They're running for cover.",
    end: "All six. A boat's on its way to them. Come home, Kite.",
  },
  jungle: {
    open1: 'Kite, this is Oda. They took the research station up the river. Six people.',
    open2: 'The camp is on the far bank. There is no way to walk in without being heard.',
    open3: 'Get to the edge of the rock and get low.',
    sight1: "There's the camp. Fourteen of them, and they don't know you're there.",
    sight2: "Hear the howler monkeys? While they howl, nobody will hear your rifle.",
    stopped: "They heard that. They're running for cover.",
    end: 'All six. A boat is coming up the river for them. Come home, Kite.',
  },
};
export const line = (map: MapId, id: LineId) => OTHER[map][id] ?? LINES[id];
/** Everything not listed here is said by Oda. Nobody knows whose voice it is until the Ship. */
const BROKER: Partial<Record<LineId, string>> = { voice: 'Unknown voice', taunt: 'The Broker', last3: 'The Broker' };
export const speaker = (id: LineId): { name: string; broker: boolean } => ({ name: BROKER[id] ?? 'Oda', broker: id in BROKER });
/** Seconds a line stays on the screen. */
export const airtime = (text: string) => 1.6 + text.length * 0.055;
