import type { MapId } from '../maps/layout.ts';
import { gale, hall, outdoors, sea, type Stereo } from './places.ts';

/** All sound is synthesised. Distant events arrive late, at the speed of sound, and lose their highs on the way. */
const C = 343;
/** Samples per second of the ready-made loops. */
const LOOP_RATE = 24000;
/** Loudness of the sea and of the sea wind, how much of the open wind reaches the town, how much of the hall is heard in a sound from inside it, and in everything while the camera is in there. */
export const PLACE = { sea: 0.17, gale: 0.16, town: 0.4, hall: 5.5, inside: 1.6 };
export class Audio {
  /** The loops take a moment to work out, so that happens here, while the map loads. */ private loops: { sea: Stereo; gale: Stereo } | null;
  constructor(readonly map: MapId = 'desert') { this.loops = map === 'ship' ? { sea: sea(LOOP_RATE), gale: gale(LOOP_RATE) } : null; }
  private ctx: BaseAudioContext | null = null;
  /** Echo of the storage hall, and how much of everything goes through it. */ private room: ConvolverNode | null = null; private inside: GainNode | null = null;
  private sea: GainNode | null = null; private gale: GainNode | null = null; private near = false; private air = 0.14;
  private out!: GainNode; private bus!: GainNode; private echo!: ConvolverNode;
  private noise!: AudioBuffer; private brown!: AudioBuffer;
  private wind: GainNode | null = null; private engine: { g: GainNode; o: OscillatorNode[]; f: BiquadFilterNode } | null = null; private breath: GainNode | null = null;
  volume = 0.8;
  private paused = false;

  /** `offline` is a context to record into, for checks. */
  start(offline?: OfflineAudioContext) {
    if (this.ctx) { void (this.ctx as AudioContext).resume(); return; }
    const Ctx = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!Ctx) return;
    const c = (this.ctx = offline ?? new Ctx()), len = c.sampleRate * 3;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.22;
    this.out = c.createGain(); this.out.gain.value = this.volume; this.out.connect(comp).connect(c.destination);
    this.bus = c.createGain(); this.bus.connect(this.out);
    this.noise = c.createBuffer(1, len, c.sampleRate); this.brown = c.createBuffer(1, len, c.sampleRate);
    const n = this.noise.getChannelData(0), b = this.brown.getChannelData(0); let q = 0;
    for (let i = 0; i < len; i++) { n[i] = Math.random() * 2 - 1; q = (q + 0.02 * n[i]) / 1.02; b[i] = q * 3.4; }
    this.echo = c.createConvolver(); this.echo.buffer = this.buffer(outdoors(this.map, c.sampleRate)); const eg = c.createGain(); eg.gain.value = 0.8; this.echo.connect(eg).connect(this.out);
    this.wind = this.loop(this.brown, 420, 0.13);
    if (this.loops) { this.sea = this.surround(this.loops.sea); this.gale = this.surround(this.loops.gale); this.loops = null; }
    if (this.map === 'warehouse') { this.room = c.createConvolver(); this.room.buffer = this.buffer(hall(c.sampleRate)); this.room.connect(this.out); this.inside = c.createGain(); this.inside.gain.value = 0; this.bus.connect(this.inside).connect(this.room); }
    this.setWind(this.air);
    this.breath = this.loop(this.noise, 900, 0, 'bandpass');
    const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 160; f.connect(g).connect(this.bus);
    const o = [41, 62.4, 83].map((hz, i) => { const x = c.createOscillator(); x.type = i ? 'sawtooth' : 'square'; x.frequency.value = hz; const k = c.createGain(); k.gain.value = 0.3 / (i + 1); x.connect(k).connect(f); x.start(); return x; });
    this.engine = { g, o, f };
  }
  private loop(buf: AudioBuffer, hz: number, gain: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = hz; g.gain.value = gain; s.connect(f).connect(g).connect(this.bus); s.start(); return g;
  }
  private buffer(s: Stereo, rate = this.ctx!.sampleRate) { const b = this.ctx!.createBuffer(2, s[0].length, rate); s.forEach((d, ch) => b.copyToChannel(d, ch)); return b; }
  /** Stereo loop that is always there. */
  private surround(s: Stereo) { const c = this.ctx!, n = c.createBufferSource(), g = c.createGain(); n.buffer = this.buffer(s, LOOP_RATE); n.loop = true; g.gain.value = 0; n.connect(g).connect(this.bus); n.start(0, Math.random() * n.buffer.duration); return g; }
  setVolume(v: number) { this.volume = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  pause(p: boolean) { this.paused = p; if (this.ctx) void (p ? (this.ctx as AudioContext).suspend() : (this.ctx as AudioContext).resume()); }

  /** Shaped noise burst. */
  private burst(o: { at?: number; dur: number; gain: number; hz: number; hz2?: number; type?: BiquadFilterType; q?: number; pan?: number; echo?: number; /** Comes from where the people are. */ there?: boolean; brown?: boolean; attack?: number }) {
    const c = this.ctx; if (!c || this.paused) return;
    const t = c.currentTime + (o.at ?? 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = o.brown ? this.brown : this.noise; s.loop = true; f.type = o.type ?? 'lowpass'; f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.hz, t); if (o.hz2) f.frequency.exponentialRampToValueAtTime(o.hz2, t + o.dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(o.gain, 0.0002), t + (o.attack ?? 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    p.pan.value = o.pan ?? 0; s.connect(f).connect(g).connect(p); p.connect(this.bus);
    if (o.echo) { const e = c.createGain(); e.gain.value = o.echo; p.connect(e).connect(this.echo); }
    if (o.there && this.room && !this.near) { const e = c.createGain(); e.gain.value = PLACE.hall; p.connect(e).connect(this.room); }
    s.start(t, Math.random() * 2); s.stop(t + o.dur + 0.05);
  }
  private tone(o: { at?: number; dur: number; gain: number; hz: number; hz2?: number; type?: OscillatorType; pan?: number }) {
    const c = this.ctx; if (!c || this.paused) return;
    const t = c.currentTime + (o.at ?? 0), s = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(o.hz, t); if (o.hz2) s.frequency.exponentialRampToValueAtTime(o.hz2, t + o.dur);
    g.gain.setValueAtTime(o.gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur); p.pan.value = o.pan ?? 0; s.connect(g).connect(p).connect(this.bus); s.start(t); s.stop(t + o.dur + 0.02);
  }

  rifle() {
    this.burst({ dur: 0.05, gain: 1.6, hz: 9000, hz2: 2500, echo: 0.5 }); this.burst({ dur: 0.34, gain: 1.3, hz: 2400, hz2: 140, echo: 1 }); this.burst({ dur: 1.5, gain: 0.55, hz: 420, hz2: 60, brown: true, echo: 0.7 });
    this.tone({ dur: 0.22, gain: 0.95, hz: 118, hz2: 34 });
  }
  /** Four clicks and a slide, fitted into `time` seconds. */
  bolt(time: number) { const s = time / 1.15, k = (at: number, hz: number, g = 0.16) => { this.burst({ at: at * s, dur: 0.045, gain: g, hz, type: 'bandpass', q: 3 }); this.tone({ at: at * s, dur: 0.05, gain: g * 0.25, hz: hz * 0.7, type: 'triangle' }); }; k(0.38, 2600); k(0.52, 1900); this.burst({ at: 0.54 * s, dur: 0.14 * s, gain: 0.05, hz: 3500, type: 'bandpass' }); k(0.8, 2200); k(0.93, 3100, 0.2); this.tone({ at: 0.7 * s, dur: 0.25 * s, gain: 0.03, hz: 5200 }); }
  /** Magazine out, magazine in, bolt closed, within `time` seconds. */
  reload(time: number) { const s = time / 2.7, k = (at: number, hz: number, g = 0.2) => this.burst({ at: at * s, dur: 0.06, gain: g, hz, type: 'bandpass', q: 2.5 }); k(0.25, 1300); k(0.4, 900, 0.12); k(1.45, 1000); k(1.6, 1700, 0.26); k(2.1, 2500); k(2.25, 3100, 0.22); }
  explosion(dist: number, pan = 0, power = 1) {
    const at = dist / C, k = power / (1 + dist / 170);
    if (dist < 220) this.burst({ at, dur: 0.12, gain: 1.4 * k, hz: 5000, hz2: 600, pan });
    this.burst({ at, dur: 2.9, gain: 3.4 * k, hz: 900 / (1 + dist / 500), hz2: 45, brown: true, pan, echo: 0.7 }); this.tone({ at, dur: 1.1, gain: 1.5 * k, hz: 62, hz2: 21, pan });
    this.burst({ at: at + 0.25, dur: 2.6, gain: 0.35 * k, hz: 1600, hz2: 200, pan });
  }
  impact(dist: number, kind: string, pan = 0) {
    const at = dist / C, k = 1 / (1 + dist / 260);
    if (kind === 'metal') { this.tone({ at, dur: 0.38, gain: 0.3 * k, hz: 1500 + Math.random() * 700, hz2: 900, type: 'triangle', pan }); this.burst({ at, dur: 0.1, gain: 0.6 * k, hz: 3800, type: 'bandpass', pan, echo: 0.3, there: true }); }
    else this.burst({ at, dur: kind === 'cloth' ? 0.12 : 0.22, gain: (kind === 'cloth' ? 0.55 : 0.4) * k, hz: kind === 'cloth' ? 420 : 900, hz2: 150, pan, there: true });
  }
  /** Incoming fire: supersonic crack beside the ear, then the report rolling in from the road. */
  incoming(miss: number, dist: number, pan: number) {
    if (miss < 14) { this.burst({ dur: 0.035, gain: 1.1 / (1 + miss * 0.35), hz: 7500, type: 'highpass', pan, echo: 0.25 }); this.burst({ at: 0.012, dur: 0.16, gain: 0.35 / (1 + miss * 0.4), hz: 3200, hz2: 900, type: 'bandpass', q: 2, pan }); }
    this.burst({ at: dist / C - dist / 760, dur: 0.22, gain: 0.16, hz: 700, hz2: 90, pan: pan * 0.4, echo: 0.3, there: true });
  }
  step(run: boolean) { this.burst({ dur: 0.09, gain: run ? 0.17 : 0.08, hz: 900 + Math.random() * 500, hz2: 260 }); this.burst({ at: 0.02, dur: 0.11, gain: run ? 0.08 : 0.03, hz: 3600, type: 'bandpass' }); }
  thud() { this.burst({ dur: 0.25, gain: 0.5, hz: 260, hz2: 60, brown: true }); this.burst({ at: 0.03, dur: 0.3, gain: 0.12, hz: 2400, type: 'bandpass' }); }
  /** Time slows: the desert drops away under a falling low note. */
  slowmo() { this.tone({ dur: 1.5, gain: 0.55, hz: 92, hz2: 30 }); this.burst({ dur: 1.3, gain: 0.5, hz: 520, hz2: 60, brown: true, attack: 0.05 }); }
  hurt() { this.tone({ dur: 0.18, gain: 0.5, hz: 130, hz2: 50 }); this.burst({ dur: 0.12, gain: 0.5, hz: 600 }); }
  radio() { this.burst({ dur: 0.07, gain: 0.07, hz: 2200, type: 'bandpass', q: 5 }); this.tone({ at: 0.05, dur: 0.06, gain: 0.035, hz: 1180 }); this.burst({ at: 0.1, dur: 0.3, gain: 0.014, hz: 1900, type: 'bandpass', q: 2 }); }
  confirm() { this.tone({ dur: 0.09, gain: 0.05, hz: 880, type: 'triangle' }); }
  /** strain 0..1 */ setBreath(strain: number, holding: boolean, t: number) { if (this.ctx && this.breath) this.breath.gain.setTargetAtTime(holding ? 0 : (0.004 + 0.05 * strain) * (0.5 + 0.5 * Math.sin(t * (1.7 + strain * 3.4))) ** 2, this.ctx.currentTime, 0.05); }
  setWind(g: number) {
    this.air = g; if (!this.ctx || !this.wind) return; const t = this.ctx.currentTime, quiet = Math.min(1, g / 0.14), { near } = this;
    this.wind.gain.setTargetAtTime(this.map === 'warehouse' ? g * PLACE.town * (near ? 0.35 : 1) : g, t, 0.4);
    this.sea?.gain.setTargetAtTime(PLACE.sea * (near ? 1.5 : quiet), t, 0.4); this.gale?.gain.setTargetAtTime(PLACE.gale * (near ? 0.8 : quiet), t, 0.4);
  }
  /** The camera is with the people instead of with Wren: in the hall everything echoes, on the ship the sea is closer. */
  setNear(on: boolean) { if (on === this.near) return; this.near = on; this.setWind(this.air); if (this.ctx) this.inside?.gain.setTargetAtTime(on ? PLACE.inside : 0, this.ctx.currentTime, 0.03); }
  setEngines(level: number, revs: number) { if (!this.ctx || !this.engine) return; const t = this.ctx.currentTime; this.engine.g.gain.setTargetAtTime(level, t, 0.3); this.engine.f.frequency.setTargetAtTime(110 + revs * 130, t, 0.3); this.engine.o.forEach((o, i) => o.frequency.setTargetAtTime([41, 62.4, 83][i] * (0.75 + revs * 0.5), t, 0.3)); }
}
