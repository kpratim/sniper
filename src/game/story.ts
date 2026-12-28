// The story across the three missions: chapters, the ledger with its 18 names, and how tense the moment is. Pure: main.ts does the storing.
import type { MapId } from '../maps/layout.ts';
import type { Clues } from './clues.ts';

/** Maps the story is told on. The Jungle stands on its own. */
export type Chapter = Exclude<MapId, 'jungle'>;
export const CHAPTERS: readonly Chapter[] = ['desert', 'warehouse', 'ship'];
export const isChapter = (m: MapId): m is Chapter => m !== 'jungle';
/** `chapter`: the next one to play, 3 when all are done, null when no story has been started. `won`: whose names are crossed out. `closed`: the first name has been crossed out too. */
export interface Story { chapter: number | null; won: Record<Chapter, boolean>; closed: boolean }
export const newStory = (chapter: number | null = null): Story => ({ chapter, won: { desert: false, warehouse: false, ship: false }, closed: false });

/** Reads what was stored. Anything unreadable counts as no story. */
export function readStory(raw: string | null): Story {
  const s = newStory();
  try {
    const v = JSON.parse(raw ?? '{}'), c = v?.chapter; if (Number.isInteger(c) && c >= 0 && c <= CHAPTERS.length) s.chapter = c;
    for (const m of CHAPTERS) s.won[m] = v?.won?.[m] === true;
    s.closed = v?.closed === true && complete(s);
  } catch { /* nothing usable stored */ }
  return s;
}
/** After a mission. `playing`: it was played as part of the story, so a win moves the story on. */
export function afterChapter(s: Story, map: MapId, won: boolean, playing: boolean): Story {
  if (!won || !isChapter(map)) return s;
  const n = CHAPTERS.indexOf(map); return { ...s, won: { ...s.won, [map]: true }, chapter: playing ? Math.max(s.chapter ?? 0, n + 1) : s.chapter };
}
/** All 18 are home. */
export const complete = (s: Story) => CHAPTERS.every((m) => s.won[m]);
/** The mission the story goes on with, or null when there is nothing to continue. */
export const nextMap = (s: Story): Chapter | null => (s.chapter === null || s.chapter === 0 ? null : CHAPTERS[s.chapter] ?? null);

export interface Entry { name: string; price: string }
export const NAMES: Record<Chapter, readonly Entry[]> = {
  desert: [{ name: 'Samir Haddan', price: '4,000' }, { name: 'Lena Orsk', price: '6,500' }, { name: 'Tomas Weir', price: '6,000' }, { name: 'Nadia Kefir', price: '4,000' }, { name: 'Ilan Drey', price: '3,500' }, { name: 'Ruth Amari', price: '5,000' }],
  warehouse: [{ name: 'Yusef Marand', price: '1,200' }, { name: 'Petra Volny', price: '1,500' }, { name: 'Hamid Sare', price: '800' }, { name: 'Anouk Teller', price: '1,500' }, { name: 'Davit Koren', price: '1,200' }, { name: 'Mira Sandoz', price: '1,400' }],
  ship: [{ name: 'Elio Brandt, captain', price: '12,000' }, { name: 'Inez Caro', price: '7,000' }, { name: 'Jonah Pell', price: '5,500' }, { name: 'Sefa Lind', price: '7,000' }, { name: 'Marek Ossin', price: '5,500' }, { name: 'Rosa Tamm', price: '6,000' }],
};
/** `open`: still to be saved. `burned`: the page was destroyed, so nobody knows the name yet. */
export type RowState = 'saved' | 'open' | 'burned';
export interface Group { map: Chapter; title: string; rows: (Entry & { state: RowState })[] }
export const TITLES: Record<Chapter, string> = { desert: 'Clinic, Tel Amar', warehouse: 'Mill, night shift', ship: 'Marisol, crew' };
/** What the page looks like now. Names are lost when the clerk burned the ledger, until their owners are home and can say them. */
export function ledger(s: Story, clues: Clues): Group[] {
  const burned = s.won.desert && !clues.ledger;
  return CHAPTERS.map((map) => ({ map, title: TITLES[map], rows: NAMES[map].map((e) => ({ ...e, state: s.won[map] ? 'saved' : burned ? 'burned' : 'open' })) }));
}
/** The oldest entry, above all the others: it cannot be read until the 18 are home. */
export const firstName = (s: Story): 'stained' | 'open' | 'crossed' => (!complete(s) ? 'stained' : s.closed ? 'crossed' : 'open');

export interface Page { title: string; text: string[] }
/** Shown before each mission, while its map loads. */
export function page(map: MapId, clues: Clues): Page {
  if (map === 'desert') return { title: 'The Dead Road', text: [
    'Three days ago, six aid workers were taken from the clinic in Tel Amar. Nobody has asked for a ransom.',
    'This morning five trucks left the camp of the Red Column with all six on board. Only one road leads out of the basin, and Wren is on the ridge above it.',
  ] };
  if (map === 'warehouse') return { title: 'The Night Shift', text: [
    clues.ledger ? 'The book from the convoy is a price list. Eighteen names, eighteen prices, and a page of guard posts and train times.' : 'All that is left of the book from the convoy is a few charred lines. It was a price list: eighteen lines, and nobody can read the names.',
    'Six of them are home. Six more work nights at the grain mill, and this morning none of them came back.',
  ] };
  return { title: 'The Broker', text: [
    'Oda knew the voice on the radio. It belongs to the negotiator who once sat at the table in Tel Amar and talked the town through a kidnapping. Everyone thanked him.',
    `He sells people. The last six on his list are the crew of the freighter Marisol, and he has gone aboard himself. ${clues.radio ? 'On the saved radio, he was heard asking for a crewman\'s clothes.' : 'With the radio in pieces, nobody knows what he plans.'}`,
  ] };
}
/** Under the ledger once a mission is over. */
export function note(s: Story, map: MapId, clues: Clues): string {
  if (complete(s)) return s.closed ? 'Thank you, Kite.' : 'All eighteen. His own copy of the book was in his coat, and the first line can be read now. That name is mine. I was the first one he sold. Cross it out for me.';
  if (map === 'desert') return clues.ledger ? 'Names and prices. Eighteen of them, and six are home. This is a shop, Kite.' : 'He burned the names. Six of them are home and can tell us who they are. I counted twelve more lines.';
  if (map === 'warehouse') return 'That voice on the radio. He sat at my table for eleven days, and I made him tea. They call him the Broker.';
  return 'Six more are home.';
}

/** What decides how tense the moment is. `focus`: how well they aim, 0 to 1. `health`: 0 to 100. */
export interface Danger { over: boolean; /** Searching for the last man, who does not shoot. */ hunt: boolean; watching: boolean; witness: boolean; alert: boolean; located: boolean; focus: number; health: number; glint: boolean }
/** Loudness of the low tone, 0 to 1. It is silent while the last man is searched for: that silence is the point. */
export function dread(d: Danger): number {
  if (d.over || d.hunt) return 0;
  const base = d.glint ? 1 : d.located ? 0.55 + 0.35 * d.focus : d.witness ? 0.7 : d.alert ? 0.4 : d.watching ? 0.14 : 0;
  return Math.min(1, base + (d.alert ? 0.35 * Math.max(0, 1 - d.health / 60) : 0));
}
