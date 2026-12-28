import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import { pixelsPerMil } from '../game/ballistics.ts';
import type { Stats } from '../game/game.ts';
import { HOSTAGES, type LoseReason } from '../game/mission.ts';
import { MISSIONS, type MapId } from '../maps/index.ts';
import { line, type LineId } from '../game/script.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.append(e); return e; };
export interface MenuActions { start: () => void; resume: () => void; restart: () => void; again: () => void; quit: () => void; quality: (q: string) => void; map: (m: MapId) => void; volume: (v: number) => void }
const CONTROLS: [string, string][] = [['W A S D', 'Move'], ['Shift', 'Sprint'], [/Mac/.test(navigator.platform) ? 'C or Ctrl' : 'C', 'Go prone or stand'], ['Right mouse', 'Scope: click to toggle, or hold'], ['Left mouse', 'Fire through the scope'], ['Wheel', 'Zoom 6x to 64x'], ['Space', 'Hold breath'], ['R', 'Reload'], ['Esc', 'Pause']];

const ART = `${import.meta.env.BASE_URL}assets/art/`;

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
  private cine = el('div', 'cine', this.root);
  private screen = el('div', 'screen', this.root);
  private subT = 0; private hitT = 0; private hitKill = false; private last = '';
  private act!: MenuActions;
  private face = new Image();
  private kept: HTMLImageElement[] = [];
  quality = 'high'; volume = 0.8; map: MapId = 'desert';
  private get brief() { return MISSIONS[this.map]; }

  constructor() { this.sub.setAttribute('aria-live', 'polite'); el('i', '', this.air); this.hud.hidden = true; el('p', '', this.cine, 'Click to skip'); this.face.src = `${ART}oda.webp`; this.face.alt = ''; this.face.className = 'face'; }
  bind(a: MenuActions) { this.act = a; }

  reset() { this.sub.textContent = ''; this.ban.classList.remove('on'); this.obj.classList.remove('on'); this.hitT = 0; }
  counter(terrorists: number, hostages: number) {
    this.count.replaceChildren(); if (terrorists <= 0) return;
    const some = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`; this.count.append(some(terrorists, 'terrorist')); el('span', 'ours', this.count, some(hostages, 'hostage'));
  }
  say(id: LineId) { const text = line(this.map, id); this.sub.replaceChildren(this.face); el('span', 'who', this.sub, 'Oda'); this.sub.append(text); this.sub.classList.add('on'); this.subT = 1.6 + text.length * 0.055; }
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

  /** Reticle ticks are spaced by true milliradians for the current field of view. */
  frame(dt: number, scoped: boolean, fov: number) {
    if (this.subT > 0 && (this.subT -= dt) <= 0) this.sub.classList.remove('on');
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.last = ''; }
    const key = scoped ? `${fov.toFixed(3)} ${innerWidth} ${innerHeight} ${this.hitT > 0}` : '';
    if (key === this.last) return; this.last = key;
    const c = this.reticle, g = c.getContext('2d')!, r = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    if (!scoped) return;
    const cx = Math.round(W / 2) + 0.5, cy = Math.round(H / 2) + 0.5, L = H * 0.385, X = Math.min(W * 0.44, H * 0.72), m = pixelsPerMil(fov, H), sub = m > 46 ? 0.2 : m > 20 ? 0.5 : 1;
    g.strokeStyle = 'rgba(12,10,8,.86)'; g.lineWidth = 1; g.beginPath();
    g.moveTo(cx - X, cy); g.lineTo(cx - 5, cy); g.moveTo(cx + 5, cy); g.lineTo(cx + X, cy); g.moveTo(cx, cy - L); g.lineTo(cx, cy - 5); g.moveTo(cx, cy + 5); g.lineTo(cx, cy + L);
    for (let i = 1; i * sub * m < X; i++) { const d = i * sub * m, whole = Math.abs((i * sub) % 1) < 1e-6 || Math.abs((i * sub) % 1) > 1 - 1e-6, t = whole ? 4.5 : 2; for (const s of [-1, 1]) { g.moveTo(cx + s * d, cy - t); g.lineTo(cx + s * d, cy + t); if (d < L) { g.moveTo(cx - t, cy + s * d); g.lineTo(cx + t, cy + s * d); } } }
    g.stroke(); g.lineWidth = 2.4; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(cx + s * X, cy); g.lineTo(cx + s * X * 0.72, cy); } g.moveTo(cx, cy + L); g.lineTo(cx, cy + L * 0.78); g.stroke();
    if (m > 14) { g.fillStyle = 'rgba(12,10,8,.8)'; g.font = '500 11px "Barlow Condensed"'; g.textAlign = 'left'; for (let i = 2; i * m < L * 0.95; i += 2) g.fillText(String(i), cx + 8, cy + i * m + 3.5); }
    g.fillStyle = '#e0231a'; g.beginPath(); g.arc(cx, cy, 1.7, 0, 7); g.fill();
    if (this.hitT > 0) { g.strokeStyle = this.hitKill ? '#e0231a' : 'rgba(255,250,240,.9)'; g.lineWidth = 1.6; g.beginPath(); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.moveTo(cx + a * 8, cy + b * 8); g.lineTo(cx + a * 14, cy + b * 14); } g.stroke(); }
  }

  loading(t: string) { this.screen.className = 'screen load on'; this.screen.style.backgroundImage = `url(${ART}${this.brief.art}.webp)`; this.screen.replaceChildren(); el('p', '', this.screen, t); }
  play() { this.screen.style.backgroundImage = ''; this.screen.className = 'screen'; this.screen.replaceChildren(); this.hud.hidden = false; }
  private open(cls: string) { this.screen.style.backgroundImage = ''; this.screen.className = `screen ${cls} on`; this.screen.replaceChildren(); this.last = 'x'; return el('div', 'panel', this.screen); }
  private button(p: HTMLElement, t: string, f: () => void, primary = false) { const b = el('button', primary ? 'main' : '', p, t); b.type = 'button'; b.onclick = () => f(); if (primary) setTimeout(() => b.focus({ preventScroll: true }), 30); return b; }
  private controls(p: HTMLElement) { const d = el('dl', 'keys', p); for (const [k, v] of CONTROLS) { el('dt', '', d, k); el('dd', '', d, v); } }
  private settings(p: HTMLElement) {
    const s = el('div', 'set', p);
    const a = el('label', '', s, 'Quality'), q = el('select', '', a); for (const [v, t] of [['low', 'Low'], ['high', 'High'], ['ultra', 'Ultra']]) { const o = el('option', '', q, t); o.value = v; } q.value = this.quality; q.onchange = () => this.act.quality(q.value);
    const b = el('label', '', s, 'Volume'), r = el('input', '', b); r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(this.volume); r.oninput = () => { this.volume = +r.value; this.act.volume(+r.value); };
  }
  menu() {
    // Fetch the result pictures now, so they are ready when the mission ends.
    if (!this.kept.length && this.map === 'desert') this.kept = ['won', 'lost'].map((n) => { const i = new Image(); i.src = `${ART}${n}.webp`; return i; });
    this.hud.hidden = true; const p = this.open('title');
    el('h1', '', p, 'Dead Road'); this.missions(p); el('p', 'lead', p, this.brief.lead);
    this.button(p, 'Start mission', () => this.act.start(), true); this.controls(p); this.settings(p);
  }
  /** Three pictures to choose a mission from. */
  private missions(p: HTMLElement) {
    const d = el('div', 'maps', p); d.setAttribute('role', 'group'); d.setAttribute('aria-label', 'Mission');
    for (const m of Object.values(MISSIONS)) { const b = el('button', 'map', d); b.type = 'button'; b.style.backgroundImage = `linear-gradient(0deg, rgb(14 9 5 / .85), rgb(14 9 5 / 0) 60%), url(${ART}${m.art}.webp)`; b.setAttribute('aria-pressed', String(m.id === this.map)); el('span', '', b, m.name); b.onclick = () => { if (m.id !== this.map) this.act.map(m.id); }; }
  }
  pause() {
    const p = this.open('paused'); el('h2', '', p, 'Paused'); this.button(p, 'Resume', () => this.act.resume(), true); this.button(p, this.brief.again, () => this.act.again()); this.button(p, 'Restart mission', () => this.act.restart()); this.button(p, 'Quit to title', () => this.act.quit()); this.controls(p); this.settings(p);
  }
  end(won: boolean, reason: LoseReason | null, s: Stats) {
    this.hud.hidden = true; const why = this.brief.lost[reason ?? 'killed']!, p = this.open(`result ${this.map === 'desert' ? (won ? 'won' : 'lost') : ''}`);
    el('h2', '', p, won ? this.brief.finish : why.title);
    if (won) {
      const d = el('dl', 'stats', p), row = (a: string, b: string) => { el('dt', '', d, a); el('dd', '', d, b); };
      row('Hostages saved', `${s.saved} of ${HOSTAGES}`); row('Time', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`); row('Accuracy', s.shots ? `${Math.min(100, Math.round((s.hits / s.shots) * 100))}%` : '0%'); row('Longest shot', `${Math.round(s.longest)} m`); row('Headshots', String(s.heads));
      this.button(p, 'Play again', () => this.act.restart(), true);
    } else {
      el('p', 'lead', p, why.hint);
      this.button(p, 'Try again', () => this.act.again(), true); this.button(p, 'Restart from the beginning', () => this.act.restart());
    }
    this.button(p, 'Quit to title', () => this.act.quit());
  }
}
