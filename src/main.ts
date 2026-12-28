import './core/style.css';
import { Matrix4, NoToneMapping, PerspectiveCamera, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import { Audio } from './audio/audio.ts';
import { Assets } from './core/assets.ts';
import { Input } from './core/input.ts';
import { Effects } from './fx/effects.ts';
import { Particles } from './fx/particles.ts';
import { afterMission, readClues } from './game/clues.ts';
import { loadZoo } from './models/puppet.ts';
import { Game } from './game/game.ts';
import { LEVELS, award, isLevel, readBests, type Level } from './game/goals.ts';
import { FIRST } from './game/player.ts';
import { CHAPTERS, afterChapter, newStory, nextMap, readStory } from './game/story.ts';
import { MISSIONS, isMap, type MapId } from './maps/index.ts';
import { loadPanorama } from './lighting/panorama.ts';
import { atmos } from './lighting/atmosphere.ts';
import { Post } from './lighting/post.ts';
import { QUALITY, type Quality } from './lighting/quality.ts';
import { Sun } from './lighting/sun.ts';
import { PeopleKit } from './models/people.ts';
import { TruckKit } from './models/truck.ts';
import { Ui } from './ui/ui.ts';
import { heightAt } from './world/heightfield.ts';
import { World } from './world/world.ts';

const params = new URLSearchParams(location.search);
const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
const pick = params.get('q') ?? stored('deadroad.quality') ?? 'high';
const quality = (pick in QUALITY ? pick : 'high') as Quality;
const wanted = params.get('map') ?? stored('deadroad.map'), map = isMap(wanted) ? wanted : 'desert', brief = MISSIONS[map];
/** Set just before the page reloads for the next map of the story, and used up by that load. */
const TELL = 'deadroad.tell', telling = (() => { try { const v = sessionStorage.getItem(TELL) === map; sessionStorage.removeItem(TELL); return v; } catch { return false; } })();
type Mode = 'menu' | 'play' | 'pause' | 'end' | 'free';

async function boot() {
  const ui = new Ui();
  ui.quality = quality; ui.map = map; ui.volume = Number(stored('deadroad.volume') ?? 0.8);
  ui.story = readStory(stored('deadroad.story')); ui.clues = readClues(stored('deadroad.clues')); ui.inStory = telling; if (telling) ui.storyPage();
  { const l = stored('deadroad.level'); if (isLevel(l)) ui.level = l; } ui.bests = readBests(stored('deadroad.best'));
  ui.loading('Starting the renderer');
  const renderer = new WebGPURenderer({ antialias: false, forceWebGL: params.has('webgl') } as any);
  await renderer.init();
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  document.getElementById('app')!.append(renderer.domElement);
  ui.loading(brief.loading);
  // Animals are sculpted on other threads while everything else loads.
  const taming = brief.night ? loadZoo() : Promise.resolve(null); taming.catch(() => undefined);
  await loadPanorama(map);
  const scene = new Scene(), camera = new PerspectiveCamera(50, 16 / 9, 0.12, 14500);
  const sun = new Sun(scene, QUALITY[quality].shadow), world = new World(scene, renderer, map, sun), assets = new Assets(renderer), audio = new Audio(map);
  audio.volume = ui.volume;
  await assets.init();
  await world.build(assets);
  ui.loading(world.site ? 'Loading the people' : 'Loading trucks and crews');
  const trucks = world.site ? null : new TruckKit(), people = new PeopleKit(world.noise);
  const [, , atlas] = await Promise.all([trucks?.load(assets), people.load(assets), Particles.loadAtlas()]);
  const fx = new Effects(atlas, world.noise, !world.site || !!brief.night); scene.add(fx.root); if (world.mood) { fx.dust = world.mood.dust; fx.dusty = world.mood.dusty; }
  const post = new Post(renderer, scene, camera, quality, map, people.marks);
  const input = new Input(renderer.domElement);
  const game = new Game(scene, world, sun, post.u, fx, audio, ui, trucks, people, brief, await taming); game.clues = ui.clues;
  const setLevel = (l: Level) => { ui.level = l; game.level = LEVELS[l]; post.u.solid.value = LEVELS[l].through ? 0 : 1; }; setLevel(ui.level);

  let size: [number, number] | null = null, mode: Mode = 'menu', scopedWas: boolean | null = null, fovWas = 0;
  const lens = (force = false) => {
    const scoped = camera.near > 10;
    if (force || camera.fov !== fovWas || scoped !== scopedWas) {
      camera.updateProjectionMatrix();
      // Cascades depend on near and fov; refitting on tiny changes would make shadows crawl.
      if (force || scoped !== scopedWas || Math.abs(camera.fov - fovWas) > 0.002) sun.refit(scoped);
      if (scoped !== scopedWas) post.lens(scoped);
      fovWas = camera.fov; scopedWas = scoped;
    }
  };
  const resize = () => {
    const [w, h] = size ?? [Math.max(1, innerWidth), Math.max(1, innerHeight)];
    const ratio = post.fit(devicePixelRatio); renderer.setPixelRatio(size ? 1 : ratio);
    renderer.setSize(w, h);
    camera.aspect = w / h; post.u.aspect.value = camera.aspect; lens(true);
  };
  addEventListener('resize', resize);
  const cur = new Matrix4();
  let time = 0;
  const pixelScale = () => renderer.domElement.clientHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const render = (dt: number) => {
    time += dt; atmos.uTime.value = time;
    lens(); sun.stagger(); camera.updateMatrixWorld();
    atmos.uPrevVP.value.copy(cur); cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); atmos.uCurVP.value.copy(cur);
    post.outline((warming || mode !== 'menu') && camera.near > 10 && !game.cine.active); people.syncMarks();
    world.update(camera, pixelScale()); fx.update(dt, camera, camera.near > 10); post.render();
  };
  const look = (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 50, near = 0.12) => {
    camera.position.set(px, heightAt(px, pz) + py, pz); camera.fov = fov; camera.near = near; camera.lookAt(tx, heightAt(tx, tz) + ty, tz);
    post.u.scope.value = near > 10 ? 1 : 0; post.u.dof.value = 0; post.u.fade.value = 0; lens(true);
  };
  let bot: { update: (dt: number) => Set<string>; after: () => void } | null = null;
  /** One simulation step. The display never advances the world by more than 1/20 s at once. */
  const simulate = (dt: number): number => {
    if (game.cine.active) return game.updateCine(dt, input, camera, pixelScale());
    if (bot) { const k = bot.update(dt); input.keys.clear(); k.forEach((c) => input.keys.add(c)); }
    game.update(dt, input, camera, pixelScale());
    bot?.after();
    const fig = game.player.fig, body = game.player.fly < 0.62;
    fig.rig.visible = !game.player.scoped; fig.rig.lods.forEach((m, i) => (m.visible = body && i === 0)); fig.strips.visible = body;
    game.player.camera(camera, dt, post.u);
    if (game.veil > 0) post.u.fade.value = Math.max(post.u.fade.value, game.veil);
    return dt;
  };
  const frame = (dt: number) => {
    // Effects run on simulated time, which the kill camera slows down.
    let fxDt = dt;
    if (mode === 'play' || mode === 'end') { fxDt = simulate(dt); const film = game.cine.active; ui.frame(film ? 0 : dt, mode === 'play' && game.player.scoped && !film, camera.fov, game.range); }
    else if (mode === 'menu') { menuT += dt; look(3.1 + Math.sin(menuT * 0.07) * 0.5, 1.25, -1.6, 1.4, world.site ? 38.6 : 1.9, -30, 44); }
    if (mode !== 'pause') render(fxDt);
  };
  let menuT = 0, warming = true;

  const play = () => { mode = 'play'; ui.play(); input.release(); input.enabled = true; input.lock(); audio.start(); audio.pause(false); };
  const start = (onCrest: boolean) => { game.restart(onCrest); play(); };
  const pause = () => { if (mode !== 'play') return; mode = 'pause'; input.enabled = false; input.unlock(); audio.pause(true); ui.pause(); };
  const title = () => { ui.inStory = false; game.restart(false); input.enabled = false; input.unlock(); audio.pause(true); stageMenu(); mode = 'menu'; ui.menu(); };
  const stageMenu = () => { const p = game.player; p.reset(new Vector3(FIRST.x, 0, FIRST.z), true); p.pos.set(4.1, world.site ? heightAt(4.1, -5.4) : 0, -5.4); p.update(0, null); };
  const keep = () => { game.clues = ui.clues; store('deadroad.clues', JSON.stringify(ui.clues)); store('deadroad.story', JSON.stringify(ui.story)); };
  const travel = (m: MapId) => { store('deadroad.map', m); const u = new URL(location.href); u.searchParams.delete('map'); if (u.href === location.href) location.reload(); else location.href = u.href; };
  /** Goes to a chapter: at once if this is its map, otherwise the page is loaded again with that map. */
  const tell = (fresh: boolean) => {
    if (fresh) { ui.story = newStory(0); ui.clues = readClues(null); keep(); }
    const to = nextMap(ui.story) ?? CHAPTERS[0]; if (to === map) { title(); ui.inStory = true; ui.storyPage(); ui.ready(); return; }
    try { sessionStorage.setItem(TELL, to); } catch { /* private window: the title screen offers to continue */ } travel(to);
  };
  ui.bind({
    story: tell, close: () => { ui.story = { ...ui.story, closed: true }; keep(); },
    start: () => start(false), resume: play, restart: () => start(false), again: () => start(true), quit: title,
    quality: (q) => { store('deadroad.quality', q); const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.href; },
    map: travel, level: (l) => { setLevel(l); store('deadroad.level', l); },
    volume: (v) => { store('deadroad.volume', String(v)); audio.setVolume(v); },
  });
  input.onAction = (a, down) => { if (a === 'pause') pause(); else if (mode === 'play') game.action(a, down); };
  input.onUnlock = pause;
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  game.onEnd = (won, reason, stats) => { ui.clues = afterMission(ui.clues, map, won, stats.clue); ui.story = afterChapter(ui.story, map, won, ui.inStory); keep(); mode = 'end'; input.enabled = false; input.unlock();
    /* Read again: another tab may have stored a result since this one was opened. */ const had = stored('deadroad.best'), got = won ? award(had === null ? ui.bests : readBests(had), map, ui.level, stats) : null; if (got) { ui.bests = got.bests; store('deadroad.best', JSON.stringify(got.bests)); } ui.end(won, reason, stats, got?.award ?? null);
  };

  // Compile every pipeline before play: fire, smoke, both lenses, every truck and figure.
  ui.loading('Warming up shaders');
  resize();
  const there = world.site ? new Vector3(0, 1 + heightAt(2, -613), -613) : new Vector3(330, heightAt(330, -612) + 1, -612);
  game.warm(true);
  for (const near of [0.12, 250]) {
    if (near < 1) look(0, 3, 9, 0, 0, -100); else look(0, 1, -6, there.x, 1, there.z, 4, 250);
    if (!world.site) { fx.explosion(0, heightAt(0, -30), -30, 0.4); fx.explosion(330, heightAt(330, -612), -612, 0.4); } fx.tracer(new Vector3(0, 40, -20), new Vector3(0, 40, -600));
    for (const p of [new Vector3(0, heightAt(0, -30) + 1, -30), there]) { const way = new Vector3(0, -0.06, -1).normalize(); fx.blood.strike(p, way, 1); fx.blood.crater(p, way); fx.impact(p, 'metal', way); }
    { const t = game.fleet.v[0]?.truck; if (t) { const c = t.position; fx.holes.add(t.chassis, t.skins, new Vector3(c.x, c.y + 0.8, c.z + 1), new Vector3(0, 0, -1)); } else { fx.holes.mark(world.root, there, new Vector3(0, 0, 1)); world.drums?.warm(there); } }
    // The kill camera is the only view that shows fighters at full detail, so their first use is here.
    for (let i = 0; i < 4; i++) { [...game.hostiles, ...game.hostages].forEach((h) => h.rig.setLod(near > 1 ? 2 : i < 2 ? 0 : 1)); render(1 / 60); await new Promise((r) => setTimeout(r, 0)); }
  }
  warming = false; game.warm(false); fx.reset(); if (telling) { title(); ui.inStory = true; ui.storyPage(); ui.ready(); } else title();

  let last = performance.now();
  const stats = { n: 0, sum: 0, worst: 0 };
  const loop = (t: number) => { const real = t - last; last = t; stats.n++; stats.sum += real; stats.worst = Math.max(stats.worst, real); if (mode !== 'pause' && !game.cine.active && post.adapt(real, devicePixelRatio)) resize(); frame(Math.min(0.05, Math.max(0.001, real / 1000))); };
  renderer.setAnimationLoop(loop);

  if (import.meta.env.DEV) {
    const { Bot, SKILLS } = await import('./game/bot.ts');
    const dbg: any = ((window as any).dbg = { renderer, scene, camera, sun, world, post, atmos, look, game, fx, ui, audio, input, stats });
    dbg.mode = (m?: Mode) => { if (m) mode = m; return mode; };
    dbg.bot = (idle: string | null = null, skill: keyof typeof SKILLS = 'steady') => (bot = new Bot(game, idle, SKILLS[skill])); dbg.noBot = () => (bot = null);
    dbg.level = (l: Level) => setLevel(l);
    dbg.start = (onCrest = false) => start(onCrest);
    const { lineup, falls } = await import('./game/lineup.ts');
    dbg.lineup = (pose?: string, turn?: number) => { mode = 'free'; ui.play(); return lineup(scene, game, pose, turn); };
    dbg.falls = (seconds: number, how?: any, pose?: string) => { mode = 'free'; ui.play(); falls(scene, game, seconds, how, pose); };
    /** Runs the mission without drawing. Returns when it ends or time is up. */
    dbg.run = (seconds: number, dt = 1 / 60, until?: () => boolean) => { let t = 0; while (t < seconds && mode === 'play' && !until?.()) { const film = game.cine.active, s = simulate(dt); fx.update(s, camera, camera.near > 10); if (!film) t += dt; } const g = game; return { t: +t.toFixed(1), mode, act: g.mission.act, saved: g.hostages.filter((h) => h.alive).length, reason: g.mission.reason, alive: g.alive, hp: Math.round(g.player.health), focus: +g.threat.focus.toFixed(2), cars: g.fleet.cars.map((c) => `${c.x.toFixed(0)}${c.wrecked ? 'W' : c.halted ? 'H' : ''}`).join(' '), stats: g.stats }; };
    /** Renders settled frames at a fixed size and saves the last through the dev server. */
    dbg.shot = async (name: string, w = 1280, h = 720, frames = 40, live = false) => {
      renderer.setAnimationLoop(null); size = [w, h]; resize(); (renderer as any).frameAutoUpdate = false;
      for (let i = 0; i < frames; i++) { (renderer as any).updateFrame(1 / 60); if (live) frame(1 / 60); else render(1 / 60); /* WebGL clears the canvas once it has been shown, so the last frame is read at once. */ if (i < frames - 1) await new Promise((r) => setTimeout(r, 0)); }
      const blob: Blob = await new Promise((r) => renderer.domElement.toBlob((b) => r(b!), 'image/jpeg', 0.92));
      await fetch(`/__shot?name=${name}`, { method: 'POST', body: blob });
      (renderer as any).frameAutoUpdate = true; size = null; resize(); last = performance.now(); renderer.setAnimationLoop(loop);
      return name;
    };
    // ?act=rescue starts with the convoy just stopped in the middle of the road; ?shot=ridge|road frames a repeatable view.
    if (params.get('act') === 'rescue') { start(true); if (!world.site) { game.fleet.cars.forEach((c, i) => { c.x = 20 + i * 15; c.speed = 0; }); game.halt.ordered = true; } }
    const views: Record<string, number[]> = { ridge: [0, 3, 9, 0, -3, -100, 50], road: [0, 1, -6, 0, 1.2, -620, 8, 250] };
    const v = views[params.get('shot') ?? '']; if (v) { mode = 'free'; ui.play(); look(...(v as [number, number, number, number, number, number])); }
    dbg.ready = true;
  }
}
boot().catch((e) => {
  console.error(e);
  const p = document.createElement('p'); p.style.cssText = 'position:fixed;inset:0;margin:auto;height:6em;max-width:34em;padding:0 1em'; p.textContent = `Dead Road could not start: ${String(e?.message ?? e)}. It needs a browser with WebGPU or WebGL 2.`;
  document.getElementById('ui')!.replaceChildren(p);
});
