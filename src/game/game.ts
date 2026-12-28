import type { Shove } from './ragdoll.ts';
import { KillCam, pickView, type Stage, type View } from './killcam.ts';
import { Vector3, type Mesh, type PerspectiveCamera, type Scene } from 'three/webgpu';
import type { Audio } from '../audio/audio.ts';
import type { Input } from '../core/input.ts';
import { clamp, lerp } from '../core/math.ts';
import { AMOUNT } from '../fx/blood.ts';
import type { Effects } from '../fx/effects.ts';
import type { Sun } from '../lighting/sun.ts';
import { PeopleKit } from '../models/people.ts';
import { TRUCK_SPEC, type TruckKit } from '../models/truck.ts';
import type { Ui } from '../ui/ui.ts';
import type { Mission as Brief } from '../maps/index.ts';
import { heightAt, roadZ } from '../world/heightfield.ts';
import { RUIN_X, STOP_LINE_X } from '../world/site.ts';
import type { World } from '../world/world.ts';
import { SIGHT_HEIGHT, launchAngle, stepShot, zeroAngle, MUZZLE_SPEED, type Shot } from './ballistics.ts';
import { SIGHT_X, allStopped, escaped } from './convoyModel.ts';
import { Fleet } from './fleet.ts';
import { segBox } from './hits.ts';
import { Hostile, type Battlefield, type Part } from './hostile.ts';
import { HOSTAGES, Halt, Mission, TERRORISTS, crewOf, type Act, type LoseReason } from './mission.ts';
import { FIRST, HANDLING, MAG, Player } from './player.ts';
import { airtime, line, speaker, type LineId } from './script.ts';
import { dread } from './story.ts';
import type { Stack } from '../world/drums.ts';
import { reach } from './drums.ts';
import { blastDamage, bulletHurts } from './harm.ts';
import { NOISE, NOTICE, Notice, noiseAt, sees, swell, untilLoud, type Eyes } from './notice.ts';
import { CLUE_FROM, readClues } from './clues.ts';
import { Evidence, HUNT, MARKSMAN, STARE, OFFICER, WORK, searchTime, snipeChance, type Role } from './roles.ts';
import { LEVELS, type Rules } from './goals.ts';
import { RESCUE, Threat } from './threat.ts';
import { atmos } from '../lighting/atmosphere.ts';
import { CAMP, FIRE, HOMES, LAMPS, WADES, bank } from '../maps/jungle.ts';
import { FRIGHT, Troop, type Monkey } from './monkeys.ts';
import { MonkeyView } from '../world/monkeys.ts';
import { WildView } from '../world/animals.ts';
import type { Zoo } from '../models/puppet.ts';
import { Wild, type Beast } from './animals.ts';
import { LAMP, Lamps } from './lamps.ts';
import { Laser } from '../world/laser.ts';

export interface Stats { time: number; shots: number; hits: number; heads: number; longest: number; saved: number; /** Killed before the alarm. */ quiet: number; /** What became of the ledger or the radio, on a map that has one. */ clue: Evidence['fate']; /** Seconds it took to find the Broker among the crew, 0 if he fell before anyone had to look, null if he is not here. */ search: number | null; /** Times Wren was hit. */ wounds: number; /** Men who had seen something and fell before they could shout. */ stopped: number; /** Shots the marksman fired. */ sniped: number; /** Monkeys, other animals, and lamps shot, on the map that has them. */ monkeys: number; animals: number; lamps: number }
/** `spent`: has already gone through a terrorist, so it can no longer hurt a hostage. */
interface Bullet { s: Shot; from: Vector3; energy: number; age: number; seen: Set<object>; spent: boolean; /** Metres since the last puff of wake. */ trail: number }
interface Pending { t: number; run: () => void }
const DAMAGE = { head: 220, torso: 135, limb: 56 } as const;
const ZERO = zeroAngle();
const _a = new Vector3(), _d = new Vector3();
const R = (a: number, b: number) => a + Math.random() * (b - a);
/** Bullets fly through still air: drift of a hand's width beside a hostage would be a trap nobody could see. */
const CALM = { x: 0, y: 0, z: 0 };
/** Hostages have no protection, so a blast reaches them from further away. */
type Place = [seat: [number, number, number], spot: [number, number]];
/** Hostages under the hauler's canvas, and where on the ridge side each is put once they are down. The first is held as a shield. */
/** On the desert, the men who matter: which truck and seat. The scout truck brings the spotter, the courier the clerk. */
const ROLES: Record<string, Role> = { 'scout:0': 'spotter', 'relic:0': 'officer', 'relic:2': 'marksman', 'courier:0': 'clerk' };
/** Where the clerk may kneel to burn the ledger: in front of his truck, on the ridge side. The first that no bush hides from Wren is used. */
const FIRES: [number, number][] = [[-4.6, 2.7], [-5.4, 2.6], [-3.8, 3], [-6.2, 2.6], [-4.6, 3.8], [-5.8, 3.8], [-7, 2.8], [-7, 4]];
const HAULER_BED: Place[] = [[[-1.95, 0.7, 0.36], [4.3, 2.7]], [[-1.95, 0.7, -0.36], [5.9, 2.3]], [[-1.0, 0.7, 0.36], [2.7, 2.9]], [[-1.0, 0.7, -0.36], [-3.7, 2.5]]];

/** Clicks up to this many seconds too early are kept. */
const EARLY = 0.3;
export class Game {
  mission = new Mission();
  readonly player: Player;
  readonly fleet: Fleet;
  /** Terrorists, hostages, and both together. */ readonly hostiles: Hostile[] = []; readonly hostages: Hostile[] = []; private people: Hostile[] = [];
  readonly threat = new Threat();
  /** What the terrorists have noticed before the alarm. Not used on the desert, where the first shot stops the trucks. */ notice = new Notice();
  stats: Stats = { time: 0, shots: 0, hits: 0, heads: 0, longest: 0, saved: 0, quiet: 0, clue: null, search: null, wounds: 0, stopped: 0, sniped: 0, monkeys: 0, animals: 0, lamps: 0 };
  /** Which aids the scope gives, and how well they shoot. */ level: Rules = LEVELS.normal;
  /** What Wren brought home from earlier missions. */ clues = readClues(null);
  /** The ledger or the radio, if this map has one, and the thing itself. */ private evidence: Evidence | null = null; private paper: Mesh | null = null;
  /** Seconds the terrorists stand about because their officer fell. */ private stun = 0;
  /** Where Wren was when the marksman's scope began to glint. */ private marked = new Vector3(); private trainAt = -1;
  /** Seconds spent looking for the Broker once nobody else is left, or -1. */ hunt = -1;
  /** Lines that can wait until nobody is speaking, and how long somebody still is. */ private talk: LineId[] = []; private air = 0; private met = 0; private stare = 0;
  /** 0 to 1: darkens the view when a hostage is lost. */ veil = 0;
  /** Called once with the result after the closing beat. */
  onEnd: (won: boolean, reason: LoseReason | null, stats: Stats) => void = () => {};
  bullets: Bullet[] = [];
  /** The drivers have been told to stop, and when. */ halt = new Halt(); private stoppedAt = 0; private hostageLost: 'hostage' | 'blast' | null = null;
  private later: Pending[] = [];
  private bf: Battlefield;
  private clock = 0; private endT = -1; private ended = false;
  private said = new Set<LineId>();
  readonly cine = new KillCam();
  /** A shot asked for just before the rifle was ready. */ private queued = false;
  /** Night vision: whether Wren has it on, and how far it has come on, 0 to 1. */ goggles = false; private tube = 0;
  /** Metres to whatever the laser points at, null for the sky or on a map without it. */ range: number | null = null; private laser: Laser | null = null;
  readonly troop: Troop | null = null; private monkeys: MonkeyView | null = null; readonly wild: Wild | null = null; private beasts: WildView | null = null; readonly lamps: Lamps | null = null;
  /** Solid things on this map, if it has no trucks. */ get site() { return this.world.site; }
  /** Everyone killed in the current step. */ private struck: { h: Hostile; shove: Shove | null }[] = [];


  constructor(private scene: Scene, private world: World, private sun: Sun, private post: any, readonly fx: Effects, private audio: Audio, private ui: Ui, trucks: TruckKit | null, kit: PeopleKit, readonly brief: Brief, zoo: Zoo | null = null) {
    const site = world.site, map = site?.map;
    this.player = new Player(kit, world.blockers); if (map) this.player.limits = map.limits; scene.add(this.player.fig.rig);
    this.player.onStep = (run) => { audio.step(run); if (run) fx.kick(this.player.pos.x, this.player.pos.z, 0.1, 0, 0, 0.14, 0.7); };
    if (brief.night) { this.laser = new Laser(this.player.fig.gun); scene.add(this.laser.beam); }
    if (world.roosts && zoo) { this.troop = new Troop(world.roosts); this.monkeys = new MonkeyView(this.troop, zoo); scene.add(this.monkeys.root); this.troop.onSound = (kind, p) => audio.monkey(kind, Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z), this.pan(p.x, p.z)); }
    if (world.jungle) {
      this.lamps = new Lamps(LAMPS, FIRE); this.wild = new Wild(HOMES, WADES, bank); this.beasts = new WildView(this.wild, zoo!, heightAt); scene.add(this.beasts.root);
      this.wild.onSound = (what, b) => { audio.animal(b.kind, what, Math.hypot(b.p.x - this.player.pos.x, b.p.z - this.player.pos.z), this.pan(b.p.x, b.p.z)); if (what === 'splash') fx.impact(new Vector3(b.p.x, 0.02, b.p.z), 'water', new Vector3(0, -1, 0), 0.8); };
    }
    this.fleet = new Fleet(scene, trucks, world.noise, fx);
    this.fleet.onExplode = (i, x, y, z, p) => this.truckBlown(i, x, y, z, p);
    let n = 0;
    const board = (t: number, seat: [number, number, number], part: Part) => { const h = new Hostile(kit, part.spot ? this.hostages.length : n++, t, seat, part); (part.spot ? this.hostages : this.hostiles).push(h); return h; };
    const special = (kind: string, k: number): Part => { const role = ROLES[`${kind}:${k}`]; return role ? { role } : {}; };
    this.fleet.v.forEach((v, t) => {
      const s = TRUCK_SPEC[v.truck.kind], captive = s.crew;
      // The scout's fuel drum is at its tail, so its hostage is kept at the front.
      // The driver sits on the ridge side, where a careful shot can reach him. One rear seat of each crew cab holds a hostage.
      const crew = s.seats.map((seat, k) => board(t, seat, captive && k === 3 ? { spot: v.truck.kind === 'scout' ? [-4.9, 2.6] : [3.4, 2.5] } : { driver: k === 1, ...special(v.truck.kind, k) }));
      s.bed.forEach((seat, k) => board(t, seat, { gunner: !!s.gun, ...special(v.truck.kind, s.seats.length + k) }));
      if (captive) crew[2].hold(crew[3]);
      if (v.truck.kind === 'hauler') crew[0].hold(HAULER_BED.map(([seat, spot], order) => board(t, seat, { spot, order }))[0]);
    });
    if (map) {
      // Hostages first: a man who uses one as a shield needs to know which.
      map.hostages.forEach((post, i) => this.hostages.push(new Hostile(kit, i, -1, [0, 0, 0], { post, captive: true })));
      map.terrorists.forEach((post, i) => { const h = new Hostile(kit, i, -1, [0, 0, 0], { post }); this.hostiles.push(h); if (post.shield !== undefined) h.hold(this.hostages[post.shield]); });
    }
    if (this.hostiles.length !== crewOf(brief.id) || this.hostages.length !== HOSTAGES) throw new Error(`built ${this.hostiles.length} terrorists and ${this.hostages.length} hostages`);
    this.people = [...this.hostiles, ...this.hostages];
    if (CLUE_FROM[brief.id]) { this.paper = kit.prop(map ? 'radio' : 'book', 0); this.paper.receiveShadow = true; scene.add(this.paper); }
    this.bf = { stunned: false, headless: false, order: () => this.order(), glint: (h) => this.glint(h), snipe: (m, d) => this.snipe(m, d), evidence: null, fleet: this.fleet, site, scene, player: new Vector3(), alert: false, located: false, taken: new Set(), fire: (m, d) => this.incoming(m, d), dust: (x, z, s) => fx.kick(x, z, s, 0, 0, 0.3, 1.6) };
    this.restart(false);
  }

  get alive() { return this.hostiles.reduce((n, h) => n + (h.alive ? 1 : 0), 0); }

  /** Starts over: from the beginning, or already on the crest with the convoy coming into view. */
  restart(onCrest: boolean) {
    this.cine.cancel(); this.ui.cinema(false); this.audio.setNear(false); this.fx.glare = 1;
    this.fx.reset(); this.world.drums?.reset(); this.troop?.reset(); this.wild?.reset(); if (this.lamps) { this.lamps.reset(); this.world.jungle!.shine(this.lamps); } if (!onCrest) { this.goggles = false; this.post.night.value = this.tube = 0; } this.range = null; this.bullets = []; this.later = []; this.bf.taken.clear(); this.said.clear();
    this.mission = new Mission(); this.halt = new Halt(); this.hostageLost = null; this.veil = 0;
    this.stats = { time: 0, shots: 0, hits: 0, heads: 0, longest: 0, saved: 0, quiet: 0, clue: null, search: null, wounds: 0, stopped: 0, sniped: 0, monkeys: 0, animals: 0, lamps: 0 }; this.notice = new Notice(); this.layEvidence(); this.watched = false; this.watchT = 0;
    this.stoppedAt = Infinity; this.clock = 0; this.endT = -1; this.ended = false; this.threat.focus = 0.03; this.threat.aim = (this.level.aim * TERRORISTS) / this.hostiles.length; /* more men, each a worse shot: together they are as dangerous as on the other maps */ this.rolling = this.watching = false;
    this.fleet.reset(onCrest ? SIGHT_X + 4 : undefined);
    this.bf.alert = this.bf.located = this.bf.stunned = this.bf.headless = false; this.stun = 0; this.trainAt = -1; this.fx.glint(null, 0); this.hunt = -1; this.talk = []; this.air = this.met = this.stare = 0; this.audio.setTension(0);
    const begin = this.world.site?.map.start ?? [4, 24]; this.player.reset(onCrest ? FIRST : new Vector3(begin[0], 0, begin[1]), onCrest); this.bf.player.copy(this.player.pos);
    this.people.forEach((h) => { h.reset(this.bf); if (h.mark) h.mark.visible = true; });
    this.post.damage.value = 0; this.post.fade.value = 1;
    this.ui.reset(); this.tally();
    if (!onCrest) { this.say('open1', 1.2); this.say('open2', 5); this.say('open3', 9.2); this.ui.objective(this.brief.goals.ridge!); }
  }
  private tally() { this.ui.counter(this.alive, this.hostages.filter((h) => h.alive).length); }

  private after(t: number, run: () => void) { this.later.push({ t, run }); }
  private say(id: LineId, delay = 0) { if (this.said.has(id)) return; this.said.add(id); this.after(delay, () => { this.audio.radio(speaker(id).broker); this.ui.say(id); this.air = airtime(line(this.brief.id, id)) + 0.5; }); }
  /** For lines that tell the story rather than help: each waits until the radio is free and no scope is glinting. */
  private chat(...ids: LineId[]) { this.talk.push(...ids); }
  private converse(dt: number) {
    if ((this.air -= dt) <= 0 && this.talk.length && !this.mission.over && !this.hostiles.some((h) => h.glinting > 0)) { this.air = 0.6; this.say(this.talk.shift()!, 0.3); }
    // The Broker speaks up some time after they have found Wren, or when most of his men are gone.
    if (this.met < 0 || this.mission.over || this.hunt >= 0) return; if (this.bf.located) this.met += dt;
    if (this.met < 5 && this.alive > 4) return; this.met = -1;
    if (this.brief.id === 'warehouse') this.chat('voice', 'known'); else if (this.holder('broker')) this.chat('taunt');
  }

  private enter(act: Act) {
    if (act === 'convoy') {
      this.say('sight1', 0.2); this.ui.objective(this.brief.goals.convoy!); const dark = this.brief.night ? 5 : 0; if (dark && !this.goggles) this.say('goggles', 3.4);
      if (!this.halt.ordered && !this.stats.shots) {
        // The ledger from the desert puts what it says first.
        const known = this.brief.id === 'warehouse' && this.clues.ledger; if (known) this.say('ledger', 3.6);
        this.say('sight2', known ? 11.4 : 3.6 + dark); if (this.site) this.say('watch', known ? 16.4 : 8.4 + dark); if (dark) this.say('laser', 12.4 + dark);
        const aboard = this.brief.id === 'ship'; if (aboard) this.say(this.clues.radio ? 'log' : 'aboard', 12.4);
        if (!known) this.say('spotter', aboard ? 19 : this.site ? 12.4 + (dark && dark + 4.4) : 8.4);
      }
    }
    if (act === 'rescue') this.wild?.scare({ x: 0, z: -580 }, 70); // the shouting and the shooting
    if (act === 'rescue' && this.hunt < 0) {
      this.later = this.later.filter((l) => l.t <= 0);
      this.say(this.notice.alarm === 'seen' ? 'spotted' : 'stopped', 0.6); this.say('green', 4); this.say('shield', 11); this.ui.objective(this.brief.goals.rescue!);
      this.after(17, () => this.fleet.cars.some((_, i) => this.warnFuel(i)));
    }
  }
  /** Oda speaks up once if a truck that can still blow up has a hostage beside it. */
  private warnFuel(i: number) { const c = this.fleet.v[i].truck.position, near = this.mission.act === 'rescue' && !this.fleet.cars[i].wrecked && this.hostages.some((h) => h.alive && Math.hypot(h.pos.x - c.x, h.pos.z - c.z) < 5.1); if (near) this.say('fuel'); return near; }

  private pan(x: number, z: number) { const dx = x - this.player.pos.x, dz = z - this.player.pos.z, a = Math.atan2(-dx, -dz) - this.player.yaw; return clamp(-Math.sin(a), -0.9, 0.9); }
  private heard(p: Vector3, power: number) { const d = p.distanceTo(this.player.pos); this.audio.explosion(d, this.pan(p.x, p.z), power); this.after(d / 343, () => (this.player.shake = Math.max(this.player.shake, clamp(power * (d < 100 ? 0.9 : 0.42))))); }

  private truckBlown(i: number, x: number, y: number, z: number, power: number) {
    this.heard(_a.set(x, y, z), power * 1.2);
    for (const h of this.people) if (h.alive && h.truck === i && h.aboard) this.kill(h, true, false);
    this.blastPeople(x, z, reach(power));
    this.hostiles.forEach((h) => h.alive && Math.abs(h.pos.x - x) < 12 && !h.aboard && h.scatter(this.bf));
    this.fleet.cars.forEach((c, k) => { if (k !== i && Math.abs(c.x - x) < 6.6 * power && !c.wrecked) this.after(R(0.5, 1.1), () => this.fleet.hit(k, { t: 0, zone: 'tank' })); });
  }
  /** Fuel drums burst. Everyone hears it, noise or not. */
  private drumsBlown(s: Stack) {
    if (s.gone) return; const drums = this.world.drums!, near = drums.beside(s); if (this.quiet) this.notice.blast();
    drums.burst(s); this.fx.fuel(s.x, s.y, s.z, s.out.y, s.power, s.covered); this.heard(_a.set(s.x, s.y, s.z), s.power * 1.3);
    this.blastPeople(s.out.x, s.out.z, reach(s.power), s.out);
    for (const h of this.hostiles) h.uncovered(this.bf); for (const o of near) this.after(R(0.25, 0.7), () => this.drumsBlown(o));
  }
  /** `from`: on a map with walls and decks, the middle of the blast. Solid things hold it back there. */
  private blastPeople(x: number, z: number, r: number, from: Vector3 | null = null) {
    for (const h of this.people) {
      if (!h.alive || h.aboard || (h.hostage && this.mission.over)) continue;
      const c = from && h.chest(new Vector3()), d = c ? Math.hypot(h.pos.x - x, h.pos.z - z, c.y - from.y) : Math.hypot(h.pos.x - x, h.pos.z - z), f = c && d < r && !this.site!.clear(from, c) ? 0 : 1 - d / r;
      if (f > 0 && h.damage(blastDamage(d, r, h.hostage))) { const k = (3 + 5 * f) / Math.max(d, 0.5); this.kill(h, true, false, { v: new Vector3((h.pos.x - x) * k, 1.8 + 2.6 * f, (h.pos.z - z) * k), limp: 0.7 }); }
      h.shotNear(x, z);
    }
  }

  private kill(h: Hostile, blown: boolean, head: boolean, shove: Shove | null = null) {
    const drove = h.driver && h.aboard;
    h.die(this.scene, this.bf, blown, shove);
    if (h.hostage) { h.mark!.visible = false; if (!this.mission.over) this.hostageLost ??= blown ? 'blast' : 'hostage'; this.tally(); return; }
    this.struck.push({ h, shove });
    if (this.quiet) this.dropped(h);
    this.lost(h.role);
    if (drove) this.fleet.cars[h.truck].driverDead = true;
    if (head) this.stats.heads++;
    this.tally(); if (this.alive === 3) this.say('three', 1.2);
    if (this.alive === 1 && this.hunt < 0 && !this.mission.over && !this.hostageLost && this.holder('broker')) this.search();
  }
  /** Thirteen have fallen, and the last one looks like the crew. Nobody shoots any more, and everything goes quiet. */
  private search() {
    this.hunt = 0; this.later = []; this.talk = []; this.notice.witnesses.clear(); this.holder('broker')!.mingle(this.bf);
    (['last1', 'last2', 'last3', 'last4', 'last5'] as LineId[]).forEach((id, i) => this.say(id, HUNT[i])); this.after(HUNT[0], () => this.ui.objective('One terrorist is left. Find him.'));
  }

  private holder(r: Role) { return this.hostiles.find((h) => h.role === r && h.alive) ?? null; }
  /** One of the men who matter has fallen. */
  private lost(role: Role | null) {
    if (!role || this.mission.over) return; const early = !this.bf.alert;
    if (role === 'spotter' && !this.bf.located) this.say('spotterDown', early ? 3.4 : 0.8);
    if (role === 'officer') { this.bf.headless = early; if (!early) { this.stun = OFFICER.freeze; this.bf.stunned = true; this.say('officerDown', 0.6); } }
    if (role === 'broker') { this.stats.search = Math.max(0, this.hunt); if (this.hunt < 0 && this.alive > 0) this.say('early', early ? 3.4 : 0.8); return; }
    if (role === 'marksman') { this.fx.glint(null, 0); if (this.said.has('glint')) this.say('marksmanDown', 0.6); }
    if (role === 'clerk' && this.evidence?.clerkFell()) { this.bf.evidence!.open = false; this.say(this.site ? 'radioSaved' : 'bookSaved', early ? 3.4 : 0.8); }
  }
  /** Puts the ledger or the radio back as it was. */
  private layEvidence() {
    const m = this.paper; this.evidence = null; this.bf.evidence = null; if (!m) return; const c = this.site?.map.clue, burns = !c;
    this.evidence = new Evidence(); this.bf.evidence = { open: true, burns, place: (t) => this.fireplace(t), work: (h, dt, blow) => this.destroy(h, dt, blow) };
    m.visible = !burns; m.rotation.set(0, 0, 0); m.scale.setScalar(1); if (c) { m.position.set(c.x, c.y, c.z); m.rotation.y = -0.12; }
  }
  private fireplace(truck: number) {
    const eye = this.player.pos.clone(); eye.y += 0.4; const all = FIRES.map(([dx, dz]) => { const at = this.fleet.beside(truck, dx, dz, new Vector3()); return { at, gap: this.world.scatter.gap(eye, at.clone().setY(at.y + 0.75)) }; });
    return (all.find((o) => o.gap > 0.45) ?? all.sort((a, b) => b.gap - a.gap)[0]).at;
  }
  /** The clerk at work: a page into the fire, or a blow on the radio. */
  private destroy(h: Hostile, dt: number, blow: boolean) {
    const e = this.evidence!, m = this.paper!, s = Math.sin(h.facing), c = Math.cos(h.facing), site = this.site; if (this.mission.over) return;
    if (!e.begun) { this.say(site ? 'smashing' : 'burning', 0.4); if (!site) { m.visible = true; m.position.set(h.pos.x + s * 0.5 + c * 0.42, 0, h.pos.z + c * 0.5 - s * 0.42); m.position.y = heightAt(m.position.x, m.position.z) + 0.01; m.rotation.y = h.facing + Math.PI - 0.3; } }
    const gone = e.work(dt);
    if (!site) this.fx.ember(dt, h.pos.x + s * 0.62, h.pos.y + 0.03, h.pos.z + c * 0.62);
    else if (blow) { const p = new Vector3(m.position.x, m.position.y + 0.28, m.position.z); this.fx.sparks.burst(p, _d.set(0, -1, 0.1).normalize(), 9); this.fx.chips(p); this.audio.impact(p.distanceTo(this.player.pos), 'metal', this.pan(p.x, p.z)); m.rotation.z = R(-0.06, 0.06); m.scale.y = 1 - 0.25 * (1 - e.left / WORK); }
    if (gone) { this.bf.evidence!.open = false; this.say(site ? 'radioLost' : 'bookLost', 0.8); if (site) { m.rotation.z = 0.16; m.scale.y = 0.62; } else m.visible = false; }
  }
  /** The officer sends every man in cover somewhere else. */
  private order() { this.say('officer', 0.4); for (const h of this.hostiles) h.relocate(this.bf); }
  private glint(_h: Hostile) { this.marked.copy(this.player.pos); this.audio.glint(); if (this.said.has('glint')) { this.said.delete('again'); this.say('again'); } else this.say('glint'); }
  /** The marksman's one shot. Moving is what saves Wren. */
  private snipe(muzzle: Vector3, dir: Vector3) {
    const p = this.player; if (this.mission.over || p.dead) return; this.stats.sniped++;
    const d = muzzle.distanceTo(p.pos), hit = Math.random() < this.level.aim * snipeChance(p.pos.distanceTo(this.marked)), a = R(0, 6.283), r = hit ? 0.15 : R(0.7, 1.8), to = new Vector3(p.pos.x + Math.cos(a) * r, 0, p.pos.z + Math.sin(a) * r); to.y = heightAt(to.x, to.z) + (hit ? 0.5 : 0.05);
    this.fx.muzzle(muzzle, dir, true); this.fx.tracer(muzzle, to, 850);
    this.after(d / 850, () => { this.audio.incoming(r, d, this.pan(to.x, to.z)); if (hit) { p.shake = Math.max(p.shake, 0.5); this.wound(MARKSMAN.damage * this.level.harm); } else this.fx.impact(to, this.world.site?.hard(to.x, to.z) ?? 'sand', dir, 1.1); });
  }
  /** Each frame: how long they stay without orders, the glint, and the call before each train. */
  private stir(dt: number) {
    if (this.stun > 0 && (this.stun -= dt) <= 0) this.bf.stunned = false;
    const m = this.holder('marksman'); if (m && m.glinting > 0 && this.bf.located) this.fx.glint(m.lens(_a), 1 - 0.6 * (m.glinting / MARKSMAN.glint)); else this.fx.glint(null, 0);
    if (!this.quiet || !this.watching || this.brief.id !== 'warehouse' || !this.clues.ledger) return;
    // The ledger holds the timetable: Oda calls every train but the first a few seconds ahead.
    const s = untilLoud(this.notice.time), n = Math.floor((this.notice.time + s - NOISE.first + 0.5) / (NOISE.loud + NOISE.quiet)); if (n > 0 && s > 0 && s < 5 && n !== this.trainAt) { this.trainAt = n; this.said.delete('train'); this.say('train'); }
  }

  /** They know where Wren is. */ get located() { return this.bf.located; }

  /** Before the alarm, on a map where Wren can kill quietly. */
  get quiet() { return !!this.site && !this.notice.alarm && !this.mission.over; }
  private eyes = (): Eyes[] => this.hostiles.filter((h) => h.calm).map((h) => { const v = h.head(new Vector3()); return { id: h.index, x: v.x, y: v.y, z: v.z, yaw: h.facing }; });
  private bodies = () => this.hostiles.filter((h) => h.down).map((h) => { const v = h.middle(new Vector3()); v.y += 0.25; return v; });
  private clear = (a: Shot['pos'], b: Shot['pos']) => this.site!.clear(a, b);
  private saw(ids: number[]) { for (const i of ids) this.hostiles[i].notice(this.notice.witnesses.get(i)!.at); if (ids.length) this.say('seen', 0.1); }
  private dropped(h: Hostile) {
    this.stats.quiet++; if (this.notice.witnesses.has(h.index)) this.stats.stopped++; const ids = this.notice.fell(h.index, h.chest(new Vector3()), this.eyes(), this.clear, this.sight(h)); this.saw(ids);
    if (!this.notice.witnesses.size) this.say('unheard', 0.9);
  }
  /** How far away it is noticed when this man falls: less where the lamps are out. */
  private sight(h: Hostile) { return this.lamps?.dark(h.pos) ? LAMP.dim : NOTICE.fall; }
  /** Who would see it if this man fell now. */
  watchers(h: Hostile): number[] { const at = h.chest(new Vector3()), reach = this.sight(h); return this.eyes().filter((o) => o.id !== h.index && sees(o, at, reach, this.clear)).map((o) => o.id); }
  /** Whether another man would see it if the man in the crosshair fell. */ watched = false; private watchT = 0;
  private lookOut(dt: number) {
    if ((this.watchT -= dt) > 0) return; this.watchT = 0.1; this.watched = false; const p = this.player; if (!this.quiet || !p.scoped) return;
    const e = p.eye(new Vector3()), c = new Vector3(); let best: Hostile | null = null, top = 0.9;
    for (const h of this.hostiles) { if (!h.calm) continue; h.chest(c); const d = Math.hypot(c.x - e.x, c.z - e.z), off = Math.hypot(Math.atan2(-(c.x - e.x), -(c.z - e.z)) - p.aim.yaw, Math.atan2(c.y + 0.1 - e.y, d) - p.aim.pitch) * d; if (off < top) { top = off; best = h; } }
    this.watched = !!best && this.watchers(best).length > 0;
  }
  /** During the search: the Broker feels the scope on him. Aiming elsewhere for a while calms him again. */
  private faceOff(dt: number) {
    const b = this.holder('broker'), p = this.player; if (this.hunt < 0 || !b?.mingled) return;
    const e = p.eye(new Vector3()), c = b.chest(new Vector3()), d = Math.hypot(c.x - e.x, c.z - e.z), off = Math.hypot(Math.atan2(-(c.x - e.x), -(c.z - e.z)) - p.aim.yaw, Math.atan2(c.y - e.y, d) - p.aim.pitch) * d;
    this.stare = clamp(this.stare + (p.scoped && off < STARE.near ? dt : -dt * 0.5), 0, STARE.time * 2); b.drawn = this.stare > (b.drawn ? 0 : STARE.time);
  }
  /** What the scope shows about it: the noise, and every man about to shout. */
  private signs(cam: PerspectiveCamera) {
    const on = this.quiet && this.watching && this.player.scoped && this.hunt < 0, marks = on ? [...this.notice.witnesses].map(([i, w]) => { const v = this.hostiles[i].head(new Vector3()); v.y += 0.35; v.project(cam); return { x: v.x, y: v.y, left: w.left / NOTICE.shout }; }) : [];
    this.ui.signs(on ? noiseAt(this.notice.time) : null, on && this.level.eye && this.watched, marks);
  }

  private reload() { this.player.reload(); this.audio.reload(HANDLING.reload); }
  /** Starts a new magazine as soon as the old one is empty, and fires a shot that was asked for a moment too early. */
  private handle() {
    const p = this.player; if (p.dead || this.mission.over || !p.scoped) this.queued = false; if (p.dead || this.mission.over) return;
    if (p.mag <= 0 && p.bolt <= 0 && p.reloading <= 0) this.reload();
    if (this.queued && p.canFire) this.fire();
  }

  /** Fires along the sight line. */
  fire(): boolean {
    const p = this.player;
    // A click just before the rifle is ready still counts.
    if (!p.canFire) { if (p.scoped && Math.max(p.bolt, p.reloading) <= EARLY) this.queued = true; return false; }
    this.queued = false;
    const { yaw, pitch } = p.aim, eye = p.eye(new Vector3()); if (this.laser) this.measure();
    const e = this.range === null ? pitch + ZERO : launchAngle(this.range, pitch);
    const dir = new Vector3(-Math.sin(yaw) * Math.cos(e), Math.sin(e), -Math.cos(yaw) * Math.cos(e));
    eye.y -= SIGHT_HEIGHT;
    this.bullets.push({ s: { pos: { x: eye.x, y: eye.y, z: eye.z }, vel: { x: dir.x * MUZZLE_SPEED, y: dir.y * MUZZLE_SPEED, z: dir.z * MUZZLE_SPEED }, t: 0 }, from: eye.clone(), energy: 1, age: 0, seen: new Set(), spent: false, trail: 0 });
    p.fired(); this.stats.shots++; this.threat.shotFired(); if (this.quiet) this.notice.shot(); this.audio.rifle(); this.audio.bolt(HANDLING.bolt);
    this.fx.muzzle(_a.copy(eye).addScaledVector(dir, 1.6), dir, true); for (let i = 0; i < 5; i++) this.fx.kick(p.pos.x + dir.x * (1.5 + i * 0.3), p.pos.z + dir.z * (1.5 + i * 0.3), 0.3, R(-2, 2), dir.z * 2, 0.35, 2);
    return true;
  }

  /** What the laser rests on: a person, an animal, a lamp, something solid or the ground. */
  private measure() {
    const p = this.player, { yaw, pitch } = p.aim, eye = p.eye(new Vector3()), dir = new Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), at = (d: number) => eye.clone().addScaledVector(dir, d), a = at(60); let far = 1500;
    for (let d = 60; d < far; ) { const v = at(d), gap = v.y - heightAt(v.x, v.z); if (gap <= 0) { let lo = d - 25, hi = d; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, w = at(m); if (w.y < heightAt(w.x, w.z)) hi = m; else lo = m; } far = hi; break; } d += clamp(gap, 0.6, 25); }
    const open = far >= 1500, near = (t: number, from: number, to: number) => { if (t >= 0) far = Math.min(far, from + (to - from) * t); };
    for (const h of this.people) { if (!h.alive) continue; const d = h.chest(_a).distanceTo(eye); if (d < far + 3) near(h.test(at(d - 3), at(d + 3))?.t ?? -1, d - 3, d + 3); }
    const b = at(Math.min(far, 800)), len = Math.min(far, 800); near(this.world.site?.strike(a, b)?.t ?? -1, 60, len); near(this.troop?.test(a, b)?.t ?? -1, 60, len); near(this.wild?.test(a, b)?.t ?? -1, 60, len); near(this.lamps?.test(a, b)?.t ?? -1, 60, len);
    this.range = open && far >= 1500 ? null : far * Math.cos(pitch);
  }

  /** A bullet through a monkey. While they howl, the others get louder over it. */
  private monkeyShot(m: Monkey, v: Vector3, dir: Vector3, dist: number) {
    this.stats.hits++; this.stats.monkeys++; this.ui.hit(true); this.audio.confirm(); this.audio.impact(dist, 'cloth'); this.fx.impact(v, 'cloth', dir, 0.4); this.fx.blood.strike(v, dir, 0.5); this.troop!.shot(m, dir); if (this.quiet) this.notice.longer(FRIGHT.more); this.say('monkey', 1);
  }

  private beastShot(o: Beast, v: Vector3, dir: Vector3, dist: number) {
    this.stats.hits++; this.stats.animals++; this.ui.hit(true); this.audio.confirm(); this.audio.impact(dist, 'cloth'); this.fx.impact(v, 'cloth', dir, 0.4); this.fx.blood.strike(v, dir, 0.5); this.wild!.shot(o, dir); this.say('beast', 1);
  }
  /** A lamp goes out. The men take it for a lamp that failed; what they hear of the shot is another matter. */
  private lampShot(i: number, v: Vector3, dist: number) {
    this.stats.hits++; this.stats.lamps++; this.lamps!.break(i); this.world.jungle!.shine(this.lamps!); this.ui.hit(true); this.fx.lampOut(v); this.audio.glass(dist, this.pan(v.x, v.z)); if (this.quiet) this.say('dark', 1);
  }

  private stepBullet(b: Bullet, dt: number): boolean {
    const p = _a.copy(b.s.pos as Vector3).clone();
    stepShot(b.s, dt, CALM); b.age += dt;
    const q = new Vector3(b.s.pos.x, b.s.pos.y, b.s.pos.z);
    if (b.age > 3 || q.z < -2400) return false;
    if (Math.hypot(q.x - b.from.x, q.z - b.from.z) < 70) return true;
    if ((b.trail += p.distanceTo(q)) > 16) { b.trail = 0; this.fx.wake(q.x, q.y, q.z); }
    const dir = _d.copy(q).sub(p).normalize().clone(), at = (t: number) => new Vector3().lerpVectors(p, q, t), dist = (v: Vector3) => v.distanceTo(b.from);
    interface H { t: number; go: () => void }
    const hits: H[] = [];
    // Everything the segment touches, nearest first; the bullet loses energy to each.
    if (q.z < -540 && p.z > -680) {
      for (const h of this.people) {
        if (!h.alive || b.seen.has(h) || !bulletHurts(h.hostage, b.spent) || (h.hostage && this.mission.over)) continue;
        const r = h.test(p, q); if (!r) continue;
        hits.push({ t: r.t, go: () => {
          if (!bulletHurts(h.hostage, b.spent)) return;
          b.seen.add(h); const v = at(r.t), d = DAMAGE[r.zone] * b.energy, shove = { v: dir.clone().multiplyScalar(r.zone === 'limb' ? 1.6 : 2.2), at: v, limp: r.zone === 'head' ? 1 : 0.4 };
          this.fx.impact(v, 'cloth', dir, h.hostage ? 1 : 0.45); this.audio.impact(dist(v), 'cloth');
          if (h.hostage) { b.energy = 0; this.hostageLost ??= 'hostage'; if (h.damage(d)) this.kill(h, false, false, shove); return; }
          b.spent = true; b.energy -= 0.55; this.stats.hits++;
          const size = r.zone === 'head' ? 1.25 : r.zone === 'torso' ? 1 : 0.6; h.wound(v, dir, 0.1 * AMOUNT * size); this.fx.blood.strike(v, dir, size);
          const dead = h.damage(d); this.ui.hit(dead); this.fx.blood.bleed(h, dead, size); this.audio.confirm();
          if (dead) { this.stats.longest = Math.max(this.stats.longest, dist(v)); this.kill(h, false, r.zone === 'head', shove); }
          else if (this.quiet && h.calm) { this.notice.hurt(h.index, v); h.notice(this.player.pos); }
        } });
      }
      this.fleet.v.forEach((v, i) => { for (const z of this.fleet.test(i, p, q)) {
        const key = v.truck.uuid + z.zone + (z.wheel ?? ''); if ([...b.seen].some((o: any) => o.key === key)) continue;
        hits.push({ t: z.t, go: () => {
          b.seen.add({ key }); const w = at(z.t);
          this.fx.impact(w, 'metal', dir); if (z.zone !== 'glass' && z.zone !== 'tyre') this.fx.holes.add(v.truck.chassis, v.truck.skins, w, dir); this.audio.impact(dist(w), 'metal'); this.scare(w);
          if (b.energy > 0.3 && !this.fleet.cars[i].wrecked && z.zone !== 'body' && z.zone !== 'glass') { this.stats.hits++; this.fleet.hit(i, z); this.ui.hit(false); if (z.zone === 'tank' || z.zone === 'cargo') this.warnFuel(i); }
          b.energy -= { engine: 1, tyre: 0.3, glass: 0.08, drum: 1, tank: 0.6, cargo: 0.7, body: 0.45 }[z.zone];
        } });
      } });
      const ape = this.troop?.test(p, q); if (ape) hits.push({ t: ape.t, go: () => { b.energy = 0; const v = at(ape.t); this.monkeyShot(ape.m, v, dir, dist(v)); } });
      const beast = this.wild?.test(p, q); if (beast) hits.push({ t: beast.t, go: () => { b.energy = 0; const v = at(beast.t); this.beastShot(beast.b, v, dir, dist(v)); } });
      const lamp = this.lamps?.test(p, q); if (lamp) hits.push({ t: lamp.t, go: () => { b.energy = 0; this.lampShot(lamp.i, at(lamp.t), dist(at(lamp.t))); } });
      const site = this.world.site, wall = site?.strike(p, q);
      if (wall) hits.push({ t: wall.t, go: () => {
        const w = at(wall.t), hard = wall.block.hard, fuel = b.energy > 0.3 ? this.world.drums!.struck(wall.block, w, dir) : null; b.energy = 0; this.fx.impact(w, hard, dir); this.audio.impact(dist(w), hard);
        if (fuel) { this.stats.hits++; this.ui.hit(false); this.drumsBlown(fuel); return; }
        this.scare(w, b.spent); if (wall.block.look === 'fire') { this.fx.sparks.burst(w, new Vector3(0, -1, 0), 22); this.fx.sparks.burst(w, new Vector3(0.3, -1, 0), 14); }
        if (hard === 'metal') this.fx.holes.mark(this.world.root, w, new Vector3(wall.n.x, wall.n.y, wall.n.z));
      } });
      const rz = roadZ(RUIN_X) - 15, t = site ? -1 : segBox(p, q, [RUIN_X - 13, -5, rz - 4.8], [RUIN_X + 8, heightAt(RUIN_X, rz) + 2.6, rz + 5]); if (t >= 0) hits.push({ t, go: () => { b.energy = 0; this.fx.impact(at(t), 'rock', dir); } });
    }
    hits.sort((x, y) => x.t - y.t);
    for (const h of hits) { if (b.energy <= 0.02) break; h.go(); }
    if (b.energy <= 0.02) return false;
    if (q.y < heightAt(q.x, q.z)) {
      let lo = 0, hi = 1; for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2, v = at(m); if (v.y < heightAt(v.x, v.z)) hi = m; else lo = m; }
      const v = at(hi), kind = this.world.site?.hard(v.x, v.z) ?? 'sand'; this.fx.impact(v, kind, dir, 1.25); this.audio.impact(dist(v), kind, 0); this.scare(v, b.spent);
      return false;
    }
    return true;
  }

  /** A bullet has landed. One that went through a man first upsets nobody: they notice him. */
  private scare(p: Vector3, spent = true) { this.troop?.scare(p); this.wild?.scare(p); for (const h of this.people) h.shotNear(p.x, p.z); if (!spent && this.quiet) this.saw(this.notice.missed(p, this.eyes())); }

  /** A terrorist has fired toward Wren: outcome is decided by the threat model, then shown. */
  private incoming(muzzle: Vector3, dir: Vector3) {
    if (this.mission.over || this.player.dead) return;
    const p = this.player, d = muzzle.distanceTo(p.pos);
    this.fx.muzzle(muzzle, dir);
    const hit = Math.random() < this.threat.hitChance(p.prone, p.speed), spread = lerp(16, 2.4, Math.sqrt(this.threat.focus)), a = R(0, 6.283), r = hit ? 0.2 : R(0.9, 1) * R(1, spread);
    const to = new Vector3(p.pos.x + Math.cos(a) * r, 0, p.pos.z + Math.sin(a) * r); to.y = heightAt(to.x, to.z) + (hit ? 0.5 : 0.05);
    if (Math.random() < 0.3) this.fx.tracer(muzzle, to);
    this.after(d / 760, () => {
      this.audio.incoming(r, d, this.pan(to.x, to.z));
      if (hit) this.wound(RESCUE.damage * this.level.harm); else this.fx.impact(to, this.world.site?.hard(to.x, to.z) ?? 'sand', dir, 0.8);
    });
  }
  wound(d: number) {
    if (d <= 0 || this.mission.over) return; this.stats.wounds++;
    this.audio.hurt(); this.post.damage.value = Math.min(1, (this.post.damage.value as number) + 0.55);
    if (this.player.hurt(d)) this.audio.thud();
  }
  action(a: string, down: boolean) {
    const p = this.player;
    // Letting go of the scope still counts during the kill camera; nothing else does.
    if (this.cine.active && a !== 'scope') { if (a === 'fire' && down) this.cine.skip(); return; }
    if (this.mission.over || p.dead) return;
    if (a === 'goggles' && down && this.brief.night) { this.goggles = !this.goggles; this.audio.goggles(this.goggles); }
    if (a === 'fire' && down) this.fire();
    if (a === 'reload' && down && p.reloading <= 0 && p.mag < MAG) this.reload();
    if (a === 'prone' && down) { p.prone = !p.prone; if (p.prone) this.audio.thud(); }
    if (a === 'scope') { if (down) { this.scopeAt = this.clock; this.wasScope = p.wantScope; p.wantScope = true; } else if (this.wasScope || this.clock - this.scopeAt > 0.3) p.wantScope = false; }
  }
  private scopeAt = 0; private wasScope = false;

  /** Monkeys, laser and night vision: also while the kill camera runs. */
  /** Shows all animals at every level of detail while the graphics card is prepared. */
  warm(on: boolean) { this.monkeys?.warm(on); this.beasts?.warm(on); }
  private dark(dt: number, cam: PerspectiveCamera) {
    if (this.troop) { this.troop.update(dt, heightAt); this.monkeys!.update((this.apes += dt), cam); }
    if (this.wild) { this.wild.update(dt, heightAt); this.beasts!.update(this.apes, cam); }
    if (this.world.jungle) this.fx.campfire(dt, FIRE.x, CAMP + 0.02, FIRE.z);
    this.tube = clamp(this.tube + (this.goggles ? dt * 2.2 : -dt * 6)); atmos.uWarm.value = this.post.night.value = this.tube; if (!this.laser) return;
    const p = this.player; this.laser.update(!p.dead && !this.cine.active && p.speed < 2.2 && (p.prone || p.wantScope), cam); if (p.scoped) this.measure(); else this.range = null;
  }
  private apes = 0;

  update(dt: number, input: Input | null, cam: PerspectiveCamera, pixelScale: number) {
    this.clock += dt; this.struck.length = 0;
    const due = this.later.filter((l) => (l.t -= dt) <= 0); if (due.length) { this.later = this.later.filter((l) => l.t > 0); due.forEach((l) => l.run()); }
    const p = this.player, m = this.mission;
    p.update(dt, input); this.handle();
    this.bf.player.copy(p.pos); this.bf.player.y += p.prone ? 0.3 : 1;
    // Trucks wait out of sight until Wren is close to the crest.
    this.rolling = this.clock > 0.1 && (this.rolling || p.prone || this.clock > 16 || p.pos.z < 2 || this.stats.shots > 0);
    // Without trucks, the mission is on as soon as Wren looks over the edge, and the first shot is the alarm.
    const site = this.world.site; if (site && !this.watching) this.watching = this.stats.shots > 0 || (p.pos.z < -2 && (p.prone || p.scoped));
    const inSight = site ? this.watching : this.fleet.lead < SIGHT_X;
    if (this.quiet && this.watching) this.saw(this.notice.update(dt, this.bodies, this.eyes, this.clear)); else if (site && this.watching) this.notice.time += dt;
    if (!m.over) this.halt.update(dt, site ? +!!this.notice.alarm : this.stats.shots, inSight);
    this.fleet.update(this.rolling ? dt : 0, this.halt.ordered, cam, pixelScale);
    const stopped = site ? this.halt.ordered : allStopped(this.fleet.cars); if (stopped && this.stoppedAt === Infinity) this.stoppedAt = this.clock;
    const found = this.clock - this.stoppedAt > searchTime(!!this.holder('spotter')) || this.bf.located;
    if (found && !this.bf.located && this.hunt < 0) this.say('found', 0.5);
    this.bf.alert = this.halt.ordered; this.bf.located = found && !m.over && !p.dead; this.stir(dt); this.converse(dt); if (this.hunt >= 0 && !m.over && this.alive) this.hunt += dt;
    this.threat.update(dt, this.bf.located ? m.act : 'convoy', p.speed);
    const n = Math.max(1, Math.round(dt * 240)); this.bullets = this.bullets.filter((b) => { for (let i = 0; i < n; i++) if (!this.stepBullet(b, dt / n)) return false; return true; });
    this.world.drums?.update(dt); for (const h of this.people) h.update(dt, this.bf, cam, pixelScale);

    if (!m.over) {
      let closing = false;
      for (const e of m.update(dt, { alive: this.alive, convoyInSight: inSight || stopped, stopped, truckEscaped: escaped(this.fleet.cars, STOP_LINE_X), playerDead: p.dead, hostageLost: this.hostageLost })) {
        if (e.type === 'act') { this.enter(e.act); continue; }
        this.endT = 0; this.stats.time = m.time; this.stats.saved = this.hostages.filter((h) => h.alive).length; this.stats.clue = this.evidence?.fate ?? null; this.ui.objective('');
        if (e.type === 'lost') { this.say(e.reason, 1.2); continue; }
        closing = true; this.later = []; this.talk = [];
        this.after(1, () => this.hostages.forEach((h) => h.release())); this.after(1.4, () => this.ui.banner(this.brief.finish)); this.say(this.hunt > 0 ? 'endFound' : 'end', 3.4);
      }
      if (!site && m.act === 'convoy' && !this.halt.ordered && this.fleet.lead < -30) this.say('nearRuin');
      this.stats.time = m.time;
      if (closing && this.struck.length) this.rollCine();
    } else {
      this.endT += dt;
      if (this.hostageLost && m.act === 'lost') this.veil = clamp((this.endT - 0.7) / 1.8);
      if (!this.ended && this.endT > (m.act === 'won' ? 7.5 : 4.5)) { this.ended = true; this.onEnd(m.act === 'won', m.reason, this.stats); }
    }

    this.post.damage.value = Math.max(clamp((45 - p.health) / 60) * 0.7, (this.post.damage.value as number) - dt * 0.8);
    if (!p.scoped && p.fly <= 0) this.post.fade.value = Math.max(0, (this.post.fade.value as number) - dt * 0.9);
    this.audio.setBreath(p.strain + (p.scoped ? 0.15 : 0), p.holding, this.clock); this.audio.setWind(p.scoped ? 0.09 : 0.14 + p.speed * 0.008);
    const lead = this.fleet.cars.filter((c) => c.speed > 0.5); this.audio.setEngines(lead.length ? 0.02 + 0.012 * lead.length : 0, clamp((lead[0]?.speed ?? 0) / 8));
    if (site) { this.lookOut(dt); this.faceOff(dt); this.signs(cam); this.audio.setNoise(this.watching && this.hunt < 0 ? swell(this.notice.time) : 0); }
    this.audio.setTension(dread({ over: m.over, hunt: this.hunt >= 0, watching: site ? this.watching : inSight, witness: this.notice.witnesses.size > 0, alert: this.bf.alert, located: this.bf.located, focus: this.threat.focus, health: p.health, glint: this.hostiles.some((h) => h.glinting > 0) }));
    this.ui.weapon(p.mag, p.reloading > 0, p.scoped ? p.breath : null); if (this.brief.night) this.dark(dt, cam);
  }
  private rolling = false; private watching = false;

  /** Starts the kill camera on the kill that won the mission: a falling body if there is one, else a man in his seat, else the burning truck. */
  private rollCine() {
    const seen = this.struck.filter((s) => s.h.shown), hit = seen.find((s) => s.h.falling) ?? seen[0], blast = !!hit && !hit.shove?.at, truck = (hit ?? this.struck[0]).h.truck, focus = new Vector3();
    let view: View;
    const stage = (land: Vector3, marks: Stage['marks'], facing: number | null, near: number, far: number, heights: number[]) => pickView({
      focus, land, marks, facing, near, far, heights, boxes: [...this.fleet.hulls(focus.x, focus.z, 16), ...(this.world.site?.near(focus.x, focus.z, 10) ?? [])], balls: this.world.blockers.filter((b) => Math.hypot(b.x - focus.x, b.z - focus.z) < 16),
      people: this.people.filter((h) => h.shown && h !== hit?.h).map((h) => h.chest(new Vector3())).filter((p) => p.distanceTo(focus) < 14),
      fires: [...this.fleet.v.filter((_, i) => this.fleet.cars[i].wrecked).map((v) => v.truck.position.clone().setY(v.truck.position.y + 1)), ...(this.world.drums?.stacks ?? []).filter((s) => s.gone).map((s) => s.out.clone())].filter((p) => p.distanceTo(focus) > 1.5), sun: this.sun.light.position, ground: heightAt,
    });
    if (hit?.h.falling) {
      hit.h.chest(focus); const [now, half, down] = hit.h.foresee([0, 0.45, 1.3]);
      view = stage(down.hips.clone().lerp(down.head, 0.4), [[0, now.head, 5], [0, focus.clone(), 5], [0, now.hips, 2], [1, half.head, 3], [1, half.hips, 2], [1, down.head, 5], [1, down.hips, 5]], hit.h.yaw, ...((blast ? [10, 5.5] : [2.6, 3.7]) as [number, number]), [0.6, 1.15, 1.8, 2.5]);
    } else if (hit) {
      hit.h.chest(focus); const t = this.fleet.v[truck].truck.chassis, [x, , z] = hit.h.seat, s = Math.sign(z) || 1; t.updateWorldMatrix(true, false);
      view = { from: t.localToWorld(new Vector3(x + 0.25, 1.5, s * 2.1)), to: t.localToWorld(new Vector3(x, 1.55, s * 2.6)) };
    } else {
      focus.copy(this.fleet.v[truck].truck.position); focus.y += 1.3; view = stage(focus.clone(), [[0, focus.clone().setY(focus.y + 1.5), 5]], null, 9.5, 12.5, [1, 1.7, 2.6]);
    }
    const h = hit?.h, t = this.fleet.v[truck]?.truck.position ?? focus, rides = !h || !h.falling || h.isGunner;
    this.cine.start({ view, length: 4, blast: !h || (h.falling && blast), star: h ?? null, ride: rides && this.fleet.cars[truck]?.speed > 0.5, follow: (o) => (h ? (h.falling ? h.middle(o) : h.head(o)) : o.copy(t).setY(t.y + 1.3)) });
    this.fx.glint(null, 0); this.fx.glare = 0.12; this.ui.cinema(true); this.audio.setNear(true); this.audio.slowmo(); this.audio.setBreath(0, true, 0);
  }
  /** One real-time step of the kill camera, in place of `update`. Returns how far the effects should advance. */
  updateCine(dt: number, input: Input | null, cam: PerspectiveCamera, pixelScale: number): number {
    input?.take();
    const c = this.cine, s = c.step(dt);
    this.fleet.show(s, c.sim, cam, pixelScale); this.world.drums?.update(s); if (this.brief.night) this.dark(s, cam);
    for (const h of this.people) { const d = h.shown ? h.worldPos(_a).distanceTo(cam.position) : 99; h.show(s, c.sim, h === c.star || d < 3.2 ? 0 : d < 40 ? 1 : 2); }
    if (c.track(dt, heightAt)) { this.audio.thud(); const p = this.struck.find((k) => k.h.falling)?.h.middle(_a); if (p) this.fx.kick(p.x, p.z, 0.5, 0, 0, 0.3, 2); }
    c.camera(cam, this.post);
    if (!c.active) {
      this.fleet.unshow(); for (const h of this.people) h.unshow();
      c.cancel(); this.fx.glare = 1; this.ui.cinema(false); this.audio.setNear(false);
      // Back to the player's own view at once: the next mission step reads the camera.
      this.player.camera(cam, 0, this.post); this.post.fade.value = 1;
    }
    return s;
  }
}
