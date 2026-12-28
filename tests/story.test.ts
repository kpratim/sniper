import { describe, expect, it } from 'vitest';
import { CHAPTERS, NAMES, afterChapter, complete, dread, firstName, ledger, newStory, nextMap, note, page, readStory, type Danger } from '../src/game/story.ts';
import { HUNT } from '../src/game/roles.ts';
import { airtime, line, speaker, type LineId } from '../src/game/script.ts';
import { ship } from '../src/maps/ship.ts';
import { Site } from '../src/maps/site.ts';

const both = { ledger: true, radio: true }, none = { ledger: false, radio: false };
const played = (n: number) => CHAPTERS.slice(0, n).reduce((s, m) => afterChapter(s, m, true, true), newStory(0));

describe('the chapters', () => {
  it('move on only when a mission of the story is won', () => {
    expect(afterChapter(newStory(0), 'desert', false, true).chapter).toBe(0); expect(afterChapter(newStory(0), 'desert', true, true).chapter).toBe(1);
    expect(afterChapter(newStory(1), 'ship', true, false).chapter).toBe(1); expect(afterChapter(newStory(), 'ship', true, false).chapter).toBeNull();
  });
  it('do not go back when an earlier one is played again', () => expect(afterChapter(played(2), 'desert', true, true).chapter).toBe(2));
  it('can be continued only in the middle', () => expect([newStory(), played(0), played(1), played(2), played(3)].map(nextMap)).toEqual([null, null, 'warehouse', 'ship', null]));
  it('survive being stored', () => { for (const n of [0, 1, 2, 3]) expect(readStory(JSON.stringify(played(n)))).toEqual(played(n)); expect(readStory(JSON.stringify({ ...played(3), closed: true })).closed).toBe(true); });
  it('are empty when nothing sensible is stored', () => { for (const s of [null, '', 'x', '7', 'null', '{"chapter":9}', '{"chapter":"1","won":3}', '{"closed":true}']) expect(readStory(s)).toEqual(newStory()); });
});

describe('the ledger', () => {
  const states = (n: number, clues = both) => ledger(played(n), clues).map((g) => g.rows.map((r) => r.state));
  it('has 18 different names, six for each mission, each with a price', () => { const all = CHAPTERS.flatMap((m) => NAMES[m]); expect(CHAPTERS.map((m) => NAMES[m].length)).toEqual([6, 6, 6]); expect(new Set(all.map((e) => e.name)).size).toBe(18); expect(all.every((e) => /^[\d,]+$/.test(e.price))).toBe(true); });
  it('crosses out the six of every mission that was won', () => { for (const n of [0, 1, 2, 3]) expect(states(n).map((g) => g.every((s) => s === 'saved'))).toEqual([n > 0, n > 1, n > 2]); });
  it('cannot be read further down if the clerk burned it, until those people are home', () => { expect(states(0, none).flat().every((s) => s === 'open')).toBe(true); expect(states(1, none).map((g) => g[0])).toEqual(['saved', 'burned', 'burned']); expect(states(3, none).flat().every((s) => s === 'saved')).toBe(true); });
  it('shows the first name only when all 18 are home', () => { expect([0, 1, 2, 3].map((n) => firstName(played(n)))).toEqual(['stained', 'stained', 'stained', 'open']); expect(firstName({ ...played(3), closed: true })).toBe('crossed'); expect([2, 3].map((n) => complete(played(n)))).toEqual([false, true]); });
  it('has something to say after each mission, saved or not', () => { for (const c of [both, none]) for (const n of [1, 2, 3]) expect(note(played(n), CHAPTERS[n - 1], c).length).toBeGreaterThan(20); expect(note(played(1), 'desert', both)).not.toBe(note(played(1), 'desert', none)); });
});

describe('the story pages', () => {
  it('change with what was saved', () => { expect(page('warehouse', both)).not.toEqual(page('warehouse', none)); expect(page('ship', both)).not.toEqual(page('ship', none)); });
  it('are short enough to read while a map loads', () => { for (const m of CHAPTERS) for (const c of [both, none]) expect(page(m, c).text.join(' ').split(' ').length).toBeLessThan(75); });
});

describe('the voices', () => {
  it('keep the Broker unnamed until the Ship', () => { expect(speaker('voice')).toEqual({ name: 'Unknown voice', broker: true }); expect(speaker('last3')).toEqual({ name: 'The Broker', broker: true }); expect(speaker('end')).toEqual({ name: 'Oda', broker: false }); });
  it('do not talk over each other during the search', () => { const ids: LineId[] = ['last1', 'last2', 'last3', 'last4', 'last5']; ids.slice(1).forEach((_, i) => expect(HUNT[i + 1] - HUNT[i]).toBeGreaterThan(airtime(line('ship', ids[i])))); });
});

describe('the tension', () => {
  const calm: Danger = { over: false, hunt: false, watching: false, witness: false, alert: false, located: false, focus: 0, health: 100, glint: false };
  it('rises from the first look to being aimed at', () => { const steps: Partial<Danger>[] = [{}, { watching: true }, { alert: true }, { alert: true, located: true }, { alert: true, located: true, focus: 1 }, { alert: true, located: true, focus: 1, glint: true }]; const v = steps.map((s) => dread({ ...calm, watching: true, ...s })); v[0] = dread(calm); for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]); expect(v.at(-1)).toBeLessThanOrEqual(1); });
  it('falls silent for the search and at the end', () => { const hot = { ...calm, alert: true, located: true, focus: 1, health: 10 }; expect(dread(hot)).toBeGreaterThan(0.8); expect(dread({ ...hot, hunt: true })).toBe(0); expect(dread({ ...hot, over: true })).toBe(0); });
});

describe('the Broker on the Ship', () => {
  const s = new Site(ship), he = ship.terrorists.find((t) => t.role === 'broker')!, [x, z] = he.kneel!, h = s.height(x, z), EYE = { x: 0, y: 40.42, z: -6 };
  it('kneels at the end of the row of hostages, clear of all of them', () => { const near = ship.hostages.map((o) => Math.hypot(o.x - x, o.z - z)).sort((a, b) => a - b); expect(near[0]).toBeGreaterThan(1.4); expect(near[0]).toBeLessThan(2.2); expect(ship.hostages.filter((o) => s.height(o.x, o.z) === h).length).toBeGreaterThanOrEqual(4); });
  it('can walk there, and is in plain sight before and after', () => { expect(s.nav.path(he, { x, z }, s.height(he.x, he.z), h)).not.toBeNull(); for (const y of [0.55, 0.9, 1.2]) expect(s.clear(EYE, { x, y: h + y, z })).toBe(true); expect(s.clear(EYE, { x: he.x, y: s.height(he.x, he.z) + 1.4, z: he.z })).toBe(true); });
  it('can be hit there without the bullet passing a hostage first', () => { for (const o of ship.hostages) { const k = (o.z - EYE.z) / (z - EYE.z); if (k < 1) expect(Math.abs(EYE.x + (x - EYE.x) * k - o.x)).toBeGreaterThan(1); } });
});
