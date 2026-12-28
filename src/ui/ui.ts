import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import { pixelsPerMil } from '../game/ballistics.ts';
import type { Stats } from '../game/game.ts';
import { HOSTAGES, type LoseReason } from '../game/mission.ts';
import { MISSIONS, type MapId } from '../maps/index.ts';
import { airtime, line, speaker, type LineId } from '../game/script.ts';
import { CHAPTERS, complete, firstName, isChapter, ledger, newStory, nextMap, note, page, type Story } from '../game/story.ts';
import { GOALS, LEVELS, accuracy, clock, noBests, type Award, type Level } from '../game/goals.ts';
import type { Clues } from '../game/clues.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.append(e); return e; };
export interface MenuActions { start: () => void; /** Starts the story from the beginning, or goes on with it. */ story: (fresh: boolean) => void; /** The first name in the ledger has been crossed out. */ close: () => void; resume: () => void; restart: () => void; again: () => void; quit: () => void; quality: (q: string) => void; map: (m: MapId) => void; level: (l: Level) => void; volume: (v: number) => void }
const CONTROLS: [string, string][] = [['W A S D', 'Move'], ['Shift', 'Sprint'], [/Mac/.test(navigator.platform) ? 'C or Ctrl' : 'C', 'Prone or stand'], ['Right mouse', 'Scope: click or hold'], ['Left mouse', 'Fire (scoped)'], ['Wheel', 'Zoom 6x to 64x'], ['Space', 'Hold breath'], ['R', 'Reload'], ['Esc', 'Pause']];

const NIGHT: [string, string] = ['N', 'Night vision'];
const ART = `${import.meta.env.BASE_URL}assets/art/`;

/** A man about to shout: where he is on the screen (-1 to 1) and the share of time left. */
export interface Mark { x: number; y: number; left: number }
/** Heads-up display and menus. */
export class Ui {
  private root = document.getElementById('ui')!;
  private hud = el('div', 'hud', this.root);
  private reticle = el('canvas', 'reticle', this.hud);
  private count = el('p', 'count', this.hud);
  private sub = el('p', 'sub', this.hud);
  private obj = el('p', 'obj', this.hud);
  private ban = el('p', 'banner', this.hud);
  private mag = el('div', 'mag', this.hud);
  private air = el('div', 'air', this.hud);
  private loud = el('div', 'loud', this.hud); private loudText = el('span', '', this.loud); private loudBar = el('i', '', el('b', '', this.loud)); private marks: Mark[] = []; private eye = false;
  private cine = el('div', 'cine', this.root);
  private screen = el('div', 'screen', this.root);
  private subT = 0; private hitT = 0; private hitKill = false; private last = '';
  private act!: MenuActions;
  private face = new Image();
  private kept: HTMLImageElement[] = [];
  quality = 'high'; volume = 0.8; level: Level = 'normal'; bests = noBests(); map: MapId = 'desert'; story: Story = newStory(); clues: Clues = { ledger: false, radio: false }; /** This mission is being played as part of the story. */ inStory = false;
  /** Status line of the story page while the map loads. */ private status: HTMLElement | null = null;
  private get brief() { return MISSIONS[this.map]; }

  constructor() { this.sub.setAttribute('aria-live', 'polite'); el('i', '', this.air); this.hud.hidden = true; el('p', '', this.cine, 'Click to skip'); this.face.src = `${ART}oda.webp`; this.face.alt = ''; this.face.className = 'face'; }
  bind(a: MenuActions) { this.act = a; }

  reset() { this.sub.textContent = ''; this.ban.classList.remove('on'); this.obj.classList.remove('on'); this.hitT = 0; this.signs(null, false, []); }
  counter(terrorists: number, hostages: number) {
    this.count.replaceChildren(); if (terrorists <= 0) return;
    const some = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`; this.count.append(some(terrorists, 'terrorist')); el('span', 'ours', this.count, some(hostages, 'hostage'));
  }
  say(id: LineId) { const text = line(this.map, id), who = speaker(id); this.sub.replaceChildren(...(who.broker ? [] : [this.face])); this.sub.classList.toggle('broker', who.broker); el('span', 'who', this.sub, who.name); this.sub.append(text); this.sub.classList.add('on'); this.subT = airtime(text); }
  objective(t: string) { this.obj.textContent = t; this.obj.classList.toggle('on', !!t); clearTimeout(this.objT); if (t) this.objT = setTimeout(() => this.obj.classList.remove('on'), 7000); }
  private objT: ReturnType<typeof setTimeout> | undefined;
  /** Film bars in place of the display while the kill camera runs. */
  cinema(on: boolean) { this.root.classList.toggle('film', on); }
  banner(t: string) { this.ban.textContent = t; this.ban.classList.add('on'); }
  hit(kill: boolean) { this.hitT = 0.28; this.hitKill = kill; this.last = ''; }
  weapon(mag: number, reloading: boolean, breath: number | null) {
    const k = reloading ? 'r' : String(mag);
    if (this.mag.dataset.k !== k) { this.mag.dataset.k = k; this.mag.replaceChildren(); if (reloading) el('span', '', this.mag, 'Reloading'); else for (let i = 0; i < 7; i++) el('i', i < mag ? 'full' : '', this.mag); }
    this.air.hidden = breath === null || breath > 0.98; if (breath !== null) (this.air.firstChild as HTMLElement).style.transform = `scaleX(${breath.toFixed(3)})`;
  }

  /** Before the alarm: how long the noise lasts or is still to come, whether the man in the crosshair is being watched, and who is about to shout. */
  signs(noise: { loud: boolean; share: number } | null, eye: boolean, marks: Mark[]) {
    this.loud.hidden = !noise; this.eye = eye; this.marks = marks; if (!noise) return;
    const t = noise.loud ? `${this.brief.noise}: they cannot hear you` : 'Quiet: they will hear a shot'; if (this.loudText.textContent !== t) { this.loudText.textContent = t; this.loud.classList.toggle('on', noise.loud); }
    this.loudBar.style.transform = `scaleX(${noise.share.toFixed(3)})`;
  }

  /** Reticle ticks are spaced by true milliradians for the current field of view. */
  frame(dt: number, scoped: boolean, fov: number, range: number | null = null) {
    if (this.subT > 0 && (this.subT -= dt) <= 0) this.sub.classList.remove('on');
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.last = ''; }
    const key = scoped ? `${fov.toFixed(3)} ${innerWidth} ${innerHeight} ${this.hitT > 0} ${this.eye} ${range === null ? '' : Math.round(range)} ${this.marks.map((m) => `${m.x.toFixed(3)},${m.y.toFixed(3)},${m.left.toFixed(2)}`)}` : '';
    if (key === this.last) return; this.last = key;
    const c = this.reticle, g = c.getContext('2d')!, r = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    if (!scoped) return;
    const cx = Math.round(W / 2) + 0.5, cy = Math.round(H / 2) + 0.5, L = H * 0.385, X = Math.min(W * 0.44, H * 0.72), m = pixelsPerMil(fov, H), sub = m > 46 ? 0.2 : m > 20 ? 0.5 : 1;
    // At night the lines are lit, because black ones would be lost.
    const night = !!this.brief.night, ink = night ? 'rgba(255,92,70,.62)' : 'rgba(12,10,8,.86)'; if (night) this.drawLaser(g, W, H, cx, cy, range);
    g.strokeStyle = ink; g.lineWidth = 1; g.beginPath();
    g.moveTo(cx - X, cy); g.lineTo(cx - 5, cy); g.moveTo(cx + 5, cy); g.lineTo(cx + X, cy); g.moveTo(cx, cy - L); g.lineTo(cx, cy - 5); g.moveTo(cx, cy + 5); g.lineTo(cx, cy + L);
    for (let i = 1; i * sub * m < X; i++) { const d = i * sub * m, whole = Math.abs((i * sub) % 1) < 1e-6 || Math.abs((i * sub) % 1) > 1 - 1e-6, t = whole ? 4.5 : 2; for (const s of [-1, 1]) { g.moveTo(cx + s * d, cy - t); g.lineTo(cx + s * d, cy + t); if (d < L) { g.moveTo(cx - t, cy + s * d); g.lineTo(cx + t, cy + s * d); } } }
    g.stroke(); g.lineWidth = 2.4; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(cx + s * X, cy); g.lineTo(cx + s * X * 0.72, cy); } g.moveTo(cx, cy + L); g.lineTo(cx, cy + L * 0.78); g.stroke();
    if (m > 14) { g.fillStyle = night ? ink : 'rgba(12,10,8,.8)'; g.font = '500 11px "Barlow Condensed"'; g.textAlign = 'left'; for (let i = 2; i * m < L * 0.95; i += 2) g.fillText(String(i), cx + 8, cy + i * m + 3.5); }
    if (!night) { g.fillStyle = '#e0231a'; g.beginPath(); g.arc(cx, cy, 1.7, 0, 7); g.fill(); }
    if (this.hitT > 0) { g.strokeStyle = this.hitKill ? '#e0231a' : 'rgba(255,250,240,.9)'; g.lineWidth = 1.6; g.beginPath(); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.moveTo(cx + a * 8, cy + b * 8); g.lineTo(cx + a * 14, cy + b * 14); } g.stroke(); }
    if (this.eye) this.drawEye(g, cx + 34, cy - 30);
    for (const k of this.marks) this.drawMark(g, W, H, k);
  }

  /** The beam from below, the dot where the bullet lands, and the distance. Without a distance there is nothing for the dot to rest on. */
  private drawLaser(g: CanvasRenderingContext2D, W: number, H: number, cx: number, cy: number, range: number | null) {
    const x0 = cx + W * 0.035, b = g.createLinearGradient(x0, H, cx, cy); b.addColorStop(0, 'rgba(255,40,24,.34)'); b.addColorStop(0.75, 'rgba(255,40,24,.13)'); b.addColorStop(1, 'rgba(255,40,24,0)'); g.fillStyle = b; g.beginPath(); g.moveTo(x0 - 3.5, H); g.lineTo(x0 + 3.5, H); g.lineTo(cx + 0.5, cy); g.lineTo(cx - 0.5, cy); g.fill();
    if (range !== null) { const d = g.createRadialGradient(cx, cy, 0, cx, cy, 15); d.addColorStop(0, 'rgba(255,60,36,.85)'); d.addColorStop(0.3, 'rgba(255,40,24,.34)'); d.addColorStop(1, 'rgba(255,30,20,0)'); g.fillStyle = d; g.beginPath(); g.arc(cx, cy, 15, 0, 7); g.fill(); g.fillStyle = '#ffd9cf'; g.beginPath(); g.arc(cx, cy, 1.9, 0, 7); g.fill(); }
    g.font = '600 19px "Barlow Condensed"'; g.textAlign = 'left'; const t = range === null ? 'no range' : `${Math.round(range)} m`; g.lineWidth = 4; g.strokeStyle = 'rgba(6,8,6,.75)'; g.strokeText(t, cx + 26, cy + 34); g.fillStyle = '#ff8a72'; g.fillText(t, cx + 26, cy + 34);
  }
  /** Somebody would see this man fall. */
  private drawEye(g: CanvasRenderingContext2D, x: number, y: number) {
    g.lineWidth = 5; g.strokeStyle = 'rgba(12,10,8,.55)'; for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(x - 13, y); g.quadraticCurveTo(x, y - 13, x + 13, y); g.quadraticCurveTo(x, y + 13, x - 13, y); g.closePath(); g.moveTo(x + 3.6, y); g.arc(x, y, 3.6, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#ffc24d'; }
  }
  /** A ring that runs out over the man who is about to shout, or at the edge of the view in his direction. */
  private drawMark(g: CanvasRenderingContext2D, W: number, H: number, k: Mark) {
    const dx = (k.x * W) / 2, dy = (-k.y * H) / 2, m = Math.min(1, (W * 0.44) / Math.abs(dx || 1), (H * 0.36) / Math.abs(dy || 1)), x = W / 2 + dx * m, y = H / 2 + dy * m - (m < 1 ? 0 : 16);
    g.fillStyle = 'rgba(12,10,8,.6)'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.strokeStyle = '#ff5a3c'; g.lineWidth = 3.4; g.beginPath(); g.arc(x, y, 12.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.01, k.left)); g.stroke();
    g.fillStyle = '#fff3e6'; g.font = '600 18px "Barlow Condensed"'; g.textAlign = 'center'; g.fillText('!', x, y + 6);
    if (m < 1) { const a = Math.atan2(dy, dx); g.fillStyle = '#ff5a3c'; g.beginPath(); for (const [r, o] of [[27, 0], [18, 0.42], [18, -0.42]]) g.lineTo(x + Math.cos(a + o) * r, y + Math.sin(a + o) * r); g.fill(); }
  }

  loading(t: string) { if (this.status) { this.status.textContent = t; return; } this.screen.className = 'screen load on'; this.screen.style.backgroundImage = `url(${ART}${this.brief.art}.webp)`; this.screen.replaceChildren(); el('p', '', this.screen, t); }
  /** The page before a mission of the story. It stands in for the loading screen, and `ready` puts the button on it. */
  storyPage() {
    const p = page(this.map, this.clues); this.hud.hidden = true; this.screen.className = 'screen page on'; this.screen.style.backgroundImage = `linear-gradient(90deg, rgb(14 9 5 / .88), rgb(14 9 5 / .7) 40%, rgb(14 9 5 / 0) 82%), url(${ART}${this.brief.art}.webp)`; this.screen.replaceChildren(); this.last = 'x';
    const d = el('div', 'panel', this.screen); el('p', 'part', d, `Part ${(CHAPTERS as readonly MapId[]).indexOf(this.map) + 1} of ${CHAPTERS.length}`); el('h2', '', d, p.title); for (const t of p.text) el('p', 'tale', d, t); this.status = el('p', 'status', d, ' '); this.status.setAttribute('role', 'status');
  }
  ready() { const d = this.status?.parentElement; this.status?.remove(); this.status = null; if (d) { this.button(d, 'Begin', () => this.act.start(), true); this.button(d, 'Quit to title', () => this.act.quit()); } }
  /** The Broker's book: 18 names, the saved ones crossed out. `fresh`: the six of this map have just been saved, so their lines are drawn one after another. */
  ledgerPage(fresh = false) {
    const s = this.story, p = this.open('book'), done = complete(s), next = this.inStory ? nextMap(s) : null; this.hud.hidden = true;
    const w = el('div', 'words', p), sheet = el('div', 'sheet', p), first = firstName(s), delay = (e: HTMLElement, t: number) => e.style.setProperty('--wait', `${t}s`);
    el('h2', '', w, 'The ledger'); const said = el('p', 'tale', w), oda = this.face.cloneNode() as HTMLImageElement; const speak = () => { said.replaceChildren(oda, note(this.story, this.map, this.clues)); }; speak();
    const entry = (parent: HTMLElement, name: string, price: string, cls: string) => { const r = el('li', cls, parent); el('span', 'name', r, name); el('span', 'price', r, price); return r; };
    const top = el('ul', 'first', sheet), one = entry(top, first === 'stained' ? '' : 'Oda, Tel Amar', 'paid', first); if (first === 'stained') one.setAttribute('aria-label', 'An older entry that cannot be read. Paid.');
    ledger(s, this.clues).forEach((g) => { el('h3', '', sheet, g.title); const list = el('ul', g.rows[0].state === 'burned' ? 'charred' : '', sheet); g.rows.forEach((r, i) => { const li = entry(list, r.state === 'burned' ? '' : r.name, r.state === 'burned' ? '' : r.price, r.state); if (r.state === 'saved') { const now = fresh && g.map === this.map; li.classList.toggle('now', now); if (now) delay(li, 0.7 + i * 0.38); el('span', 'sr', li, 'saved'); } if (r.state === 'burned') li.setAttribute('aria-label', 'Burned'); }); });
    if (done && first === 'open') { const b = this.button(w, 'Cross out the first name', () => { this.act.close(); one.className = 'crossed now'; delay(one, 0); speak(); b.replaceWith(this.quitButton(w)); }, true); return; }
    if (next) this.button(w, `Next: ${MISSIONS[next].name}`, () => this.act.story(false), true); else if (!done || !this.inStory) this.button(w, 'Play again', () => this.act.restart(), true);
    this.quitButton(w);
  }
  private quitButton(p: HTMLElement) { return this.button(p, 'Quit to title', () => this.act.quit()); }
  play() { this.status = null; this.screen.style.backgroundImage = ''; this.screen.className = 'screen'; this.screen.replaceChildren(); this.hud.hidden = false; }
  private open(cls: string) { this.screen.style.backgroundImage = ''; this.screen.className = `screen ${cls} on`; this.screen.replaceChildren(); this.last = 'x'; return el('div', 'panel', this.screen); }
  private button(p: HTMLElement, t: string, f: () => void, primary = false) { const b = el('button', primary ? 'main' : '', p, t); b.type = 'button'; b.onclick = () => f(); if (primary) setTimeout(() => b.focus({ preventScroll: true }), 30); return b; }
  private controls(p: HTMLElement) { const d = el('dl', 'keys', p); for (const [k, v] of this.brief.night ? [...CONTROLS.slice(0, -1), NIGHT, ...CONTROLS.slice(-1)] : CONTROLS) { el('dt', '', d, k); el('dd', '', d, v); } }
  private settings(p: HTMLElement) {
    const s = el('div', 'set', p);
    const a = el('label', '', s, 'Quality'), q = el('select', '', a); for (const [v, t] of [['low', 'Low'], ['high', 'High'], ['ultra', 'Ultra']]) { const o = el('option', '', q, t); o.value = v; } q.value = this.quality; q.onchange = () => this.act.quality(q.value);
    const b = el('label', '', s, 'Volume'), r = el('input', '', b); r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(this.volume); r.oninput = () => { this.volume = +r.value; this.act.volume(+r.value); };
  }
  menu() {
    // Fetch the result pictures now, so they are ready when the mission ends.
    if (!this.kept.length && this.map === 'desert') this.kept = ['won', 'lost'].map((n) => { const i = new Image(); i.src = `${ART}${n}.webp`; return i; });
    this.hud.hidden = true; const p = this.open('title');
    const next = nextMap(this.story); el('h1', '', p, 'Dead Road'); this.levels(p); const row = el('div', 'tell', p);
    if (next) this.button(row, `Continue story: ${MISSIONS[next].name}`, () => this.act.story(false), true); this.button(row, next ? 'New story' : 'Start story', () => this.act.story(true), !next);
    el('p', 'or', p, 'Or play one mission'); this.missions(p); el('p', 'lead', p, this.brief.lead); this.goals(p, this.bests[this.map].goals);
    this.button(p, 'Start mission', () => this.act.start()); this.controls(p); this.settings(p);
  }
  private levels(p: HTMLElement) {
    const d = el('div', 'levels', p); d.setAttribute('role', 'group'); d.setAttribute('aria-label', 'Level'); const all = Object.entries(LEVELS) as [Level, (typeof LEVELS)[Level]][];
    const picks = all.map(([id, l]) => { const b = el('button', '', d, l.name); b.type = 'button'; b.onclick = () => { this.level = id; this.act.level(id); show(); }; return b; }), text = el('p', '', d);
    const show = () => { all.forEach(([id], i) => picks[i].setAttribute('aria-pressed', String(id === this.level))); text.textContent = LEVELS[this.level].lead; }; show();
  }
  /** The four goals of this mission. `met`: ticked. `fresh`: reached for the first time just now. */
  private goals(p: HTMLElement, met: readonly string[], fresh: readonly string[] = []) {
    const u = el('ul', 'goals', p); u.setAttribute('aria-label', 'Goals');
    for (const g of GOALS[this.map]) { const on = met.includes(g.id), li = el('li', `${on ? 'met' : ''}${fresh.includes(g.id) ? ' new' : ''}`, u, g.text); if (on) el('span', 'sr', li, ', reached'); if (fresh.includes(g.id)) el('b', '', li, 'New'); }
  }
  /** The pictures to choose a mission from. */
  private missions(p: HTMLElement) {
    const d = el('div', 'maps', p); d.setAttribute('role', 'group'); d.setAttribute('aria-label', 'Mission');
    for (const m of Object.values(MISSIONS)) { const b = el('button', 'map', d); b.type = 'button'; b.style.backgroundImage = `linear-gradient(0deg, rgb(14 9 5 / .85), rgb(14 9 5 / 0) 60%), url(${ART}${m.art}.webp)`; b.setAttribute('aria-pressed', String(m.id === this.map)); this.card(b, m.id, m.name); b.onclick = () => { if (m.id !== this.map) this.act.map(m.id); }; }
  }
  /** On each picture: its name, the goals reached so far as four dots, and the best result. */
  private card(b: HTMLElement, m: MapId, name: string) {
    el('span', '', b, name); const best = this.bests[m], n = best.goals.length; if (!best.level) return;
    const d = el('span', 'got', b), dots = el('span', 'dots', d); dots.setAttribute('role', 'img'); dots.setAttribute('aria-label', `${n} of ${GOALS[m].length} goals`); GOALS[m].forEach((_, i) => el('i', i < n ? 'on' : '', dots));
    el('span', '', d, `${LEVELS[best.level].name} ${clock(best.time)}`);
  }
  pause() {
    const p = this.open('paused'); el('h2', '', p, 'Paused'); this.button(p, 'Resume', () => this.act.resume(), true); this.button(p, this.brief.again, () => this.act.again()); this.button(p, 'Restart mission', () => this.act.restart()); this.button(p, 'Quit to title', () => this.act.quit()); this.goals(p, this.bests[this.map].goals); this.controls(p); this.settings(p);
  }
  end(won: boolean, reason: LoseReason | null, s: Stats, a: Award | null) {
    this.hud.hidden = true; const why = this.brief.lost[reason ?? 'killed']!, p = this.open(`result ${this.map === 'desert' ? (won ? 'won' : 'lost') : ''}`);
    el('h2', '', p, won ? this.brief.finish : why.title);
    if (won) {
      const d = el('dl', 'stats', p), row = (a: string, b: string) => { el('dt', '', d, a); el('dd', '', d, b); };
      row('Hostages saved', `${s.saved} of ${HOSTAGES}`); row('Level', LEVELS[this.level].name); row('Time', `${clock(s.time)}${a?.record ? ', new best' : ''}`); row('Accuracy', `${accuracy(s)}%`); row('Longest shot', `${Math.round(s.longest)} m`); row('Headshots', String(s.heads)); if (this.brief.noise) row('Quiet kills', String(s.quiet)); if (this.brief.night) { row('Monkeys', String(s.monkeys)); row('Other animals', String(s.animals)); row('Lights shot out', String(s.lamps)); } if (this.brief.clue && s.clue) row(this.brief.clue.name, this.brief.clue[s.clue]); if (s.search !== null) row('The Broker', s.search > 0 ? `Found in ${Math.max(1, Math.round(s.search))} s` : 'Found early');
      this.goals(p, a?.met ?? [], a?.fresh); const book = isChapter(this.map); if (book) this.button(p, 'Open the ledger', () => this.ledgerPage(true), true); this.button(p, 'Play again', () => this.act.restart(), !book);
    } else {
      el('p', 'lead', p, why.hint);
      this.button(p, 'Try again', () => this.act.again(), true); this.button(p, 'Restart from the beginning', () => this.act.restart());
    }
    this.button(p, 'Quit to title', () => this.act.quit());
  }
}
