// Levels, the four goals of each mission, and the best results. Pure: main.ts does the storing.
import type { MapId } from '../maps/layout.ts';
import type { Stats } from './game.ts';

export type Level = 'easy' | 'normal' | 'hard';
/** `aim`: chance of their shots to hit, `harm`: damage of each hit, both compared with Normal. `eye`: the scope shows when somebody watches the man in the crosshair. `through`: the green line shows through walls, trucks and canvas. */
export interface Rules { name: string; lead: string; aim: number; harm: number; eye: boolean; through: boolean }
export const LEVELS: Record<Level, Rules> = {
  easy: { name: 'Easy', lead: 'They hit less often, and it hurts less.', aim: 0.6, harm: 0.7, eye: true, through: true },
  normal: { name: 'Normal', lead: 'The way the missions are meant to be.', aim: 1, harm: 1, eye: true, through: true },
  hard: { name: 'Hard', lead: 'No eye symbol. No green line through walls.', aim: 1, harm: 1, eye: false, through: false },
};
const ORDER = Object.keys(LEVELS) as Level[];
export const isLevel = (s: unknown): s is Level => ORDER.includes(s as Level);

/** Share of shots that hit something, as the whole number the results show. A bullet through two men counts twice, so it is capped. */
export const accuracy = (s: Stats) => (s.shots ? Math.min(100, Math.round((s.hits / s.shots) * 100)) : 0);

/** Numbers the goals ask for. `time` and `find` in seconds, `accuracy` in percent. */
export const GOAL = { time: 180, accuracy: 80, find: 20, monkeys: 5, quiet: { warehouse: 5, ship: 7, jungle: 6 } } as const;
/** `id` is what gets stored, so it must not change. */
export interface Goal { id: string; text: string; met: (s: Stats) => boolean }
const unhurt: Goal = { id: 'unhurt', text: 'Never be hit', met: (s) => s.wounds === 0 };
const sharp: Goal = { id: 'sharp', text: `${GOAL.accuracy}% accuracy`, met: (s) => accuracy(s) >= GOAL.accuracy };
const clue = (text: string): Goal => ({ id: 'clue', text, met: (s) => s.clue === 'saved' });
const silent = (n: number): Goal => ({ id: 'quiet', text: `${n} quiet kills`, met: (s) => s.quiet >= n });
const unseen: Goal = { id: 'marksman', text: 'The marksman never fires', met: (s) => s.sniped === 0 };
export const GOALS: Record<MapId, readonly Goal[]> = {
  desert: [clue('Save the ledger'), sharp, { id: 'fast', text: `Under ${GOAL.time / 60} minutes`, met: (s) => s.time < GOAL.time }, unhurt],
  warehouse: [silent(GOAL.quiet.warehouse), clue('Save the radio'), { id: 'witness', text: 'Stop a witness', met: (s) => s.stopped > 0 }, unhurt],
  ship: [silent(GOAL.quiet.ship), { id: 'broker', text: `Find the Broker within ${GOAL.find} s`, met: (s) => s.search !== null && s.search <= GOAL.find }, unseen, sharp],
  jungle: [silent(GOAL.quiet.jungle), { id: 'monkeys', text: `Shoot ${GOAL.monkeys} monkeys`, met: (s) => s.monkeys >= GOAL.monkeys }, unseen, unhurt],
};

/** `level`: the hardest one won, null if none. `time`: fastest win on that level. `goals`: ids of those met in any win. */
export interface Best { level: Level | null; time: number; goals: string[] }
export type Bests = Record<MapId, Best>;
const MAPS = Object.keys(GOALS) as MapId[];
const each = (f: (m: MapId) => Best) => Object.fromEntries(MAPS.map((m) => [m, f(m)])) as Bests;
export const noBests = (): Bests => each(() => ({ level: null, time: 0, goals: [] }));

/** Reads what was stored. Anything unreadable counts as never played. */
export function readBests(raw: string | null): Bests {
  let v: any = null; try { v = JSON.parse(raw ?? '{}'); } catch { /* nothing usable stored */ }
  return each((m) => {
    const b = v?.[m], won = isLevel(b?.level) && Number.isFinite(b.time) && b.time > 0;
    return won ? { level: b.level, time: b.time, goals: GOALS[m].map((g) => g.id).filter((id) => Array.isArray(b.goals) && b.goals.includes(id)) } : { level: null, time: 0, goals: [] };
  });
}

/** What a mission that was won has brought. `met`: goals reached this time. `fresh`: those never reached before. `record`: it beats an earlier result. */
export interface Award { met: string[]; fresh: string[]; record: boolean }
export function award(all: Bests, map: MapId, level: Level, s: Stats): { bests: Bests; award: Award } {
  const b = all[map], met = GOALS[map].filter((g) => g.met(s)).map((g) => g.id), fresh = met.filter((id) => !b.goals.includes(id));
  const up = b.level === null ? 1 : ORDER.indexOf(level) - ORDER.indexOf(b.level), better = up > 0 || (up === 0 && s.time < b.time);
  const goals = GOALS[map].map((g) => g.id).filter((id) => b.goals.includes(id) || met.includes(id));
  return { bests: { ...all, [map]: better ? { level, time: s.time, goals } : { ...b, goals } }, award: { met, fresh, record: better && b.level !== null } };
}
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
