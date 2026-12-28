// What each place sounds like, worked out sample by sample: echoes, sea and wind. No audio device needed.
import { rng } from '../core/math.ts';
import type { MapId } from '../maps/layout.ts';

export type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
const pair = (n: number): Stereo => [new Float32Array(n), new Float32Array(n)];

/** Echo of a loud sound outdoors, as heard from where Wren lies. */
export function outdoors(map: MapId, rate: number, random: () => number = Math.random): Stereo {
  const out = pair(Math.round(rate * 3.2)), bump = (t: number, at: number, w: number) => Math.exp(-(((t - at) / w) ** 2));
  // Desert: sparse late reflections off the far ranges. Warehouse: slaps off the buildings of the town, close together. Ship: only the steel of the platform; the sea sends nothing back.
  const shape: Record<MapId, (t: number, ch: number) => number> = {
    desert: (t, ch) => bump(t, 0.42 + ch * 0.03, 0.09) + 0.6 * bump(t, 0.95 - ch * 0.05, 0.2) + 0.32 * bump(t, 1.7, 0.4) + 0.12 * Math.exp(-t * 1.6),
    warehouse: (t, ch) => 0.9 * bump(t, 0.16 + ch * 0.02, 0.025) + 0.8 * bump(t, 0.31 - ch * 0.03, 0.04) + 0.6 * bump(t, 0.55 + ch * 0.04, 0.07) + 0.42 * bump(t, 0.9, 0.13) + 0.26 * bump(t, 1.4, 0.25) + 0.2 * Math.exp(-t * 2.1),
    // Jungle: no hard echo, only the leaves scattering it, and one soft return off the hills across the river.
    jungle: (t, ch) => 0.55 * bump(t, 0.07 + ch * 0.015, 0.05) + 0.34 * bump(t, 0.3 - ch * 0.03, 0.14) + 0.3 * bump(t, 3.0 / 1.02, 0.3) * 0.4 + 0.26 * Math.exp(-t * 3.4),
    ship: (t, ch) => 0.8 * bump(t, 0.035 + ch * 0.012, 0.01) + 0.5 * bump(t, 0.085 - ch * 0.01, 0.018) + 0.3 * Math.exp(-t * 9) + 0.035 * Math.exp(-t * 1.5),
  };
  out.forEach((d, ch) => { let low = 0; for (let i = 0; i < d.length; i++) { const t = i / rate; low += (random() * 2 - 1 - low) * (0.3 / (1 + t * 2.2)); d[i] = low * shape[map](t, ch); } });
  return out;
}

/** Echo inside the storage hall: first the floor, roof and walls one by one, then a long wash that loses its highs. `seconds` until it has dropped by 60 dB. */
export function hall(rate: number, seconds = 2.8, seed = 5): Stereo {
  const out = pair(Math.round(rate * (seconds + 0.2))), r = rng(seed);
  out.forEach((d, ch) => {
    let low = 0; for (let i = 0; i < d.length; i++) { const t = i / rate, open = Math.min(1, t / 0.07); low += (r() * 2 - 1 - low) * (0.62 / (1 + t * 3.2)); d[i] = low * open * Math.exp((-6.9 * t) / seconds) * 0.5; }
    // The end walls are 72 m apart, so the sound also bounces between them.
    for (const [ms, a] of [[17, 0.9], [29, -0.7], [43, 0.62], [61, -0.5], [84, 0.5], [112, 0.4], [210, 0.42], [420, 0.24], [630, 0.13]]) { const at = Math.round(((ms * (1 + (ch ? 0.06 : -0.04))) / 1000) * rate); for (let k = 0; k < rate * 0.0016; k++) d[at + k] += a * (r() * 0.6 + 0.4) * Math.exp(-k / (rate * 0.0005)); }
  });
  return out;
}

/** Noise that repeats without a seam: every filter below runs over it twice, so that it ends the way it begins. */
const ring = (n: number, r: () => number) => Float32Array.from({ length: n }, () => r() * 2 - 1);
function twice(n: number, step: (i: number) => number, d: Float32Array) { for (let i = 0; i < n; i++) step(i); for (let i = 0; i < n; i++) d[i] = step(i); }

/** Swell washing round the legs of the platform, to be played in a loop. */
export function sea(rate: number, seconds = 24, seed = 11): Stereo {
  const n = Math.round(rate * seconds), out = pair(n), r = rng(seed), waves: { at: number; size: number; pan: number }[] = [];
  for (let at = 0; at < seconds - 2.5; at += 3.2 + r() * 2.6) waves.push({ at, size: 0.55 + r() * 0.45, pan: r() });
  out.forEach((d, ch) => {
    const swell = new Float32Array(n), foam = new Float32Array(n);
    for (const w of waves) { const side = 0.55 + 0.45 * (ch ? w.pan : 1 - w.pan); for (let k = 0; k < rate * 7; k++) { const t = k / rate, i = (Math.round(w.at * rate) + k) % n; swell[i] += w.size * side * Math.min(1, t / 1.7) ** 2 * Math.exp(-Math.max(0, t - 1.7) / 1.3); if (t > 1.3) foam[i] += w.size * side * Math.min(1, (t - 1.3) / 0.5) * Math.exp(-(t - 1.3) / 1.15); } }
    const white = ring(n, r), a = 1 - Math.exp((-6.283 * 230) / rate), b = 1 - Math.exp((-6.283 * 2600) / rate), c = 1 - Math.exp((-6.283 * 700) / rate); let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
    twice(n, (i) => { const x = white[i]; l1 += (x - l1) * a; l2 += (l1 - l2) * a; h1 += (x - h1) * b; h2 += (h1 - h2) * c; return l2 * (0.9 + 2.6 * swell[i]) + (h1 - h2) * (0.012 + 0.2 * foam[i]); }, d);
  });
  return out;
}

/** Goods train behind the hall: a deep rumble, and wheels over the rail joints. To be played in a loop. */
export function train(rate: number, joints = 18, seed = 31): Stereo {
  const gap = 0.66, n = Math.round(rate * gap * joints), out = pair(n), r = rng(seed), hits: { at: number; a: number }[] = [];
  for (let j = 0; j < joints; j++) for (const [d, a] of [[0, 1], [0.11, 0.8], [0.3, 0.55], [0.41, 0.45]]) hits.push({ at: j * gap + d + r() * 0.012, a: a * (0.75 + r() * 0.5) });
  out.forEach((d, ch) => {
    const beat = new Float32Array(n), white = ring(n, r), a = 1 - Math.exp((-6.283 * 95) / rate), b = 1 - Math.exp((-6.283 * 900) / rate), c = 1 - Math.exp((-6.283 * 260) / rate); let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
    for (const h of hits) for (let k = 0; k < rate * 0.4; k++) beat[(Math.round(h.at * rate) + k) % n] += h.a * Math.min(1, k / (rate * 0.004)) * Math.exp(-k / (rate * 0.05));
    twice(n, (i) => { const x = white[i]; l1 += (x - l1) * a; l2 += (l1 - l2) * a; h1 += (x - h1) * b; h2 += (h1 - h2) * c; return l2 * (2.2 + 3.4 * beat[i]) + (h1 - h2) * (0.05 + (ch ? 0.3 : 0.36) * beat[i]); }, d);
  });
  return out;
}

/** Pump in the hold of the freighter: a slow diesel, and water falling into the sea. To be played in a loop. */
export function pump(rate: number, seconds = 10, seed = 47): Stereo {
  const n = Math.round(rate * seconds), out = pair(n), r = rng(seed), beats = Math.round(seconds * 5.2), size = Array.from({ length: beats }, () => 0.8 + r() * 0.35);
  out.forEach((d, ch) => {
    const white = ring(n, r), a = 1 - Math.exp((-6.283 * 420) / rate), b = 1 - Math.exp((-6.283 * 3400) / rate), c = 1 - Math.exp((-6.283 * 1100) / rate); let l = 0, h1 = 0, h2 = 0;
    twice(n, (i) => {
      const t = i / n, k = t * beats, s = Math.exp(-(k % 1) * 4.2) * size[Math.floor(k) % beats], x = white[i]; l += (x - l) * a; h1 += (x - h1) * b; h2 += (h1 - h2) * c;
      const hum = Math.sin(6.283185307 * Math.round(52 * seconds) * t) + 0.55 * Math.sin(6.283185307 * Math.round(104 * seconds) * t + 0.6) + 0.3 * Math.sin(6.283185307 * Math.round(156 * seconds) * t + ch * 0.4);
      return hum * (0.05 + 0.2 * s) + l * 0.45 * s + (h1 - h2) * 0.07;
    }, d);
  });
  return out;
}

/** Howler monkeys: deep roars from several throats, near and far, answering each other. To be played in a loop. */
export function howlers(rate: number, seconds = 14, seed = 61): Stereo {
  const n = Math.round(rate * seconds), out = pair(n), r = rng(seed);
  for (let at = 0; at < seconds; at += 0.42 + r() * 0.35) {
    const long = 1.3 + r() * 1.7, pan = r(), far = r(), size = (0.5 + r() * 0.5) * (1 - 0.55 * far), base = 84 + r() * 46, top = 480 + r() * 260, beat = 5 + r() * 4, len = Math.round(long * rate); let ph = 0, l1 = 0, b1 = 0, l2 = 0, b2 = 0, dull = 0;
    for (let k = 0; k < len; k++) {
      const t = k / len, swell = Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 0.7 * (0.72 + 0.28 * Math.sin((6.283 * beat * k) / rate)), open = Math.sin(Math.PI * t); ph += (base * (1 + 0.35 * open) * (1 + (r() - 0.5) * 0.25)) / rate;
      // A rough voice through two resonances of a very large throat.
      const x = (2 * (ph % 1) - 1) * 0.6 + (r() * 2 - 1) * 0.55, f1 = 2 * Math.sin((Math.PI * (260 + 130 * open)) / rate), f2 = 2 * Math.sin((Math.PI * top * (0.7 + 0.4 * open)) / rate); l1 += f1 * b1; b1 += f1 * (x - l1 - 0.22 * b1); l2 += f2 * b2; b2 += f2 * (x - l2 - 0.2 * b2);
      dull += (b1 * 0.8 + b2 * 0.55 - dull) * (0.75 - 0.5 * far); const v = dull * swell * size * 0.5, i = (Math.round(at * rate) + k) % n; out[0][i] += v * (0.35 + 0.65 * (1 - pan)); out[1][i] += v * (0.35 + 0.65 * pan);
    }
  }
  return out;
}

/** The jungle at night: a carpet of insects, crickets, tree frogs, and now and then an owl. To be played in a loop. */
export function insects(rate: number, seconds = 21, seed = 73): Stereo {
  const n = Math.round(rate * seconds), out = pair(n), r = rng(seed);
  out.forEach((d, ch) => { const white = ring(n, r), a = 1 - Math.exp((-6.283 * 6200) / rate), b = 1 - Math.exp((-6.283 * 3300) / rate); let h1 = 0, h2 = 0; twice(n, (i) => { const x = white[i], t = i / n; h1 += (x - h1) * a; h2 += (h1 - h2) * b; return (h1 - h2) * 0.05 * (0.8 + 0.2 * Math.sin(6.283185 * 3 * t + ch)); }, d); });
  const note = (at: number, long: number, gain: number, pan: number, wave: (t: number, k: number) => number) => { const len = Math.round(long * rate); for (let k = 0; k < len; k++) { const v = wave(k / rate, k / len) * gain, i = (Math.round(at * rate) + k) % n; out[0][i] += v * (0.3 + 0.7 * (1 - pan)); out[1][i] += v * (0.3 + 0.7 * pan); } };
  for (const [hz, gap, pan, gain] of [[4350, 0.62, 0.12, 0.034], [4800, 0.81, 0.85, 0.026], [3900, 1.07, 0.55, 0.018]]) for (let at = r() * gap; at < seconds; at += gap * (0.94 + r() * 0.12)) for (let p = 0; p < 3; p++) note(at + p * 0.042, 0.03, gain, pan, (t, k) => Math.sin(6.283 * hz * t) * Math.sin(Math.PI * k));
  for (let at = 0.5; at < seconds; at += 1.3 + r() * 2.4) { const hz = 480 + r() * 700, pan = r(), count = 2 + Math.floor(r() * 5), g = 0.03 + r() * 0.05; for (let p = 0; p < count; p++) note(at + p * 0.105, 0.07, g, pan, (t, k) => { const q = (hz * (1 + 0.35 * k) * t) % 1; return (4 * Math.abs(q - 0.5) - 1) * Math.sin(Math.PI * k) ** 0.6; }); }
  for (const at of [6.1, 6.62, 15.4, 15.95]) note(at, 0.4, 0.075, 0.78, (t, k) => Math.sin(6.283 * (415 * t - 70 * t * t)) * Math.sin(Math.PI * k) ** 0.8);
  return out;
}

/** Sea wind: gusts, and a faint whistle in the railings that rises with them. To be played in a loop. */
export function gale(rate: number, seconds = 19, seed = 23): Stereo {
  const n = Math.round(rate * seconds), out = pair(n), r = rng(seed), turns = [1, 2, 3, 5, 8].map((k) => ({ k, a: 1 / Math.sqrt(k), p: r() * 6.283 }));
  out.forEach((d, ch) => {
    const white = ring(n, r), a = 1 - Math.exp((-6.283 * 480) / rate); let l1 = 0, l2 = 0, low = 0, band = 0;
    twice(n, (i) => {
      let g = 0; for (const w of turns) g += w.a * Math.sin((6.283185307 * w.k * i) / n + w.p + ch * 0.5); g = Math.min(1, Math.max(0, 0.5 + g * 0.27));
      const x = white[i]; l1 += (x - l1) * a; l2 += (l1 - l2) * a; const f = 2 * Math.sin((3.14159 * (430 + 420 * g + ch * 35)) / rate); low += f * band; band += f * (x - low - 0.07 * band);
      return l2 * (0.5 + 1.9 * g * g) + band * 0.012 * g ** 3;
    }, d);
  });
  return out;
}
