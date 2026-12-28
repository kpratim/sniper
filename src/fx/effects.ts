import { AdditiveBlending, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry, MeshStandardNodeMaterial, PointLight, Quaternion, Vector3, type PerspectiveCamera, type Texture } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import { scorch } from '../materials/terrainMaterial.ts';
import { heightAt } from '../world/heightfield.ts';
import { Blood } from './blood.ts';
import { Holes } from './holes.ts';
import { Particles } from './particles.ts';
import { Sparks } from './sparks.ts';

const R = (a: number, b: number) => a + Math.random() * (b - a);
type RGB = [number, number, number];
const SAND: RGB = [0.5, 0.365, 0.235];
/** Colour of what flies off each kind of surface. */
const DUST: Record<string, RGB> = { cloth: [0.42, 0.33, 0.24], rock: [0.46, 0.36, 0.26], concrete: [0.44, 0.43, 0.41], wood: [0.4, 0.3, 0.19], water: [0.78, 0.84, 0.88], sand: SAND, soil: [0.17, 0.125, 0.08] };
export type Struck = 'sand' | 'metal' | 'cloth' | 'rock' | 'concrete' | 'wood' | 'water' | 'soil';
export interface Emitter { x: number; y: number; z: number; t: number; next: number; life: number; power: number; /** Burning fuel on the ground, and whether its smoke must stay under a roof. */ pool?: 'open' | 'roof' }
interface Chunk { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; s: Vector3; rest: boolean; smoke: number; age: number }
interface Tracer { p: Vector3; v: Vector3; life: number }

const _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(), _z = new Vector3(0, 0, 1), _d = new Vector3();

/** Everything that burns, drifts or flies: built from the shared particle system plus debris, tracers and two fire lights. */
export class Effects {
  readonly root = new Group();
  readonly particles: Particles;
  readonly blood: Blood; readonly holes: Holes; readonly sparks = new Sparks();
  private burning: Emitter[] = [];
  private chunks: Chunk[] = [];
  private debris: InstancedMesh;
  private tracers: Tracer[] = [];
  private tracerMesh: InstancedMesh;
  private lights: { l: PointLight; peak: number; age: number; life: number }[] = [];
  private flare: Mesh; private flareK = 0; private emberT = 0;
  private scorchNext = 0;
  /** Dust on the ground of this map: its colour, and how much there is of it. */ dust: RGB = SAND; dusty = 1;
  /** Strength of light from fires. Set for the view from 600 m, it blinds a camera a few metres away. */ glare = 1;

  /** `fires`: things on this map can burn, so it needs lights for that. */
  constructor(atlas: Texture, noise: Texture, fires = true) {
    this.particles = new Particles(atlas); this.blood = new Blood(this.particles, noise); this.holes = new Holes(noise);
    const { texture, positionWorld, vec3, mix, float, uv } = tsl;
    const dm = new MeshStandardNodeMaterial();
    const n = texture(noise, positionWorld.xz.mul(1.3));
    dm.colorNode = mix(vec3(0.02, 0.017, 0.015), vec3(0.16, 0.075, 0.04), n.x); dm.roughnessNode = float(0.85); dm.metalnessNode = float(0.2);
    this.debris = new InstancedMesh(new BoxGeometry(1, 1, 1), dm, 160);
    this.debris.castShadow = true; this.debris.frustumCulled = false; this.debris.count = 0;
    const tm = new MeshBasicNodeMaterial(); tm.colorNode = vec3(14, 5.2, 1.3); tm.fog = false;
    this.tracerMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), tm, 24);
    this.tracerMesh.frustumCulled = false; this.tracerMesh.count = 0;
    // Sun on a scope lens: a hot point with four thin rays.
    const gm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), c = uv().sub(0.5).mul(2).abs(), away = c.length().oneMinus().max(0);
    const ray = away.pow(3).mul(float(0.012).div(c.x.mul(c.y).add(0.012))); gm.colorNode = vec3(7, 6.6, 5.6).mul(away.pow(9).mul(1.6).add(ray.mul(0.8))); gm.fog = false;
    this.flare = new Mesh(new PlaneGeometry(1, 1), gm); this.flare.frustumCulled = false; this.flare.renderOrder = 5; this.flare.scale.setScalar(1e-4); this.root.add(this.flare);
    // Lights exist from the start: adding one later would recompile every material mid-fight.
    for (let i = 0; i < 2; i++) { const l = new PointLight(0xff8a3a, 0, 90, 1.7); l.visible = fires; this.root.add(l); this.lights.push({ l, peak: 0, age: 1, life: 1 }); }
    this.root.add(this.blood.root, this.sparks.mesh, this.particles.mesh, this.debris, this.tracerMesh);
  }

  reset() { this.flareK = 0; this.particles.clear(); this.blood.reset(); this.holes.reset(); this.sparks.reset(); this.burning = []; this.chunks = []; this.tracers = []; for (const l of this.lights) { l.peak = 0; l.l.intensity = 0; } for (const s of scorch) s.value.set(0, 0, 0, 0); this.scorchNext = 0; }

  private flash(x: number, y: number, z: number, peak: number, life: number) {
    const s = this.lights.reduce((a, b) => (a.peak * (1 - a.age / a.life) < b.peak * (1 - b.age / b.life) ? a : b));
    s.l.position.set(x, y, z); s.peak = peak; s.age = 0; s.life = life;
  }

  explosion(x: number, y: number, z: number, power = 1): Emitter {
    const P = this.particles, g = heightAt(x, z), k = 1.55 * Math.cbrt(power);
    this.flash(x, y + 3 * k, z, 2600 * power, 1.3);
    // Fireball: a fast inner burst and slower rolling lobes that cool into black smoke
    for (let i = 0; i < 60 * power; i++) {
      const a = R(0, 6.283), u = Math.random(), sp = R(4, 17) * k * (1 - u * 0.4);
      P.add({ x: x + R(-1.4, 1.4) * k, y: y + R(-0.2, 1.1) * k, z: z + R(-0.9, 0.9) * k, vx: Math.cos(a) * sp, vy: R(1.5, 13) * k, vz: Math.sin(a) * sp * 0.7, life: R(1.6, 3.6), size: R(0.8, 1.7) * k, grow: R(1.8, 3.4) * k, alpha: 0.95, r: 0.035, g: 0.031, b: 0.028, heat: R(0.75, 1.12), cool: R(0.42, 0.95), drag: R(2.0, 3.2), rise: R(2.2, 4.4), windage: 0.7, ground: g, fadeIn: 0.012, spin: 0.9 });
    }
    // Rising column
    for (let i = 0; i < 24 * power; i++) P.add({ x: x + R(-1, 1) * k, y: y + R(0.5, 2.5) * k, z: z + R(-0.7, 0.7) * k, vx: R(-1.5, 1.5), vy: R(5, 13) * k, vz: R(-1, 1), life: R(5, 11), size: R(1.2, 2.1) * k, grow: R(0.9, 1.6) * k, alpha: 0.85, r: 0.045, g: 0.041, b: 0.038, heat: R(0.3, 0.8), cool: 0.5, drag: 0.9, rise: R(1.6, 3.2), ground: g, fadeIn: 0.03, spin: 0.5 });
    this.dustRing(x, z, 4 * k, 26);
    this.throwDebris(x, y, z, Math.round(28 * power), 7.5 * k);
    for (let i = 0; i < 34; i++) { const a = R(0, 6.283), s = R(9, 30) * k; P.add({ x, y, z, vx: Math.cos(a) * s, vy: R(3, 20) * k, vz: Math.sin(a) * s, life: R(0.35, 1.1), size: R(0.05, 0.13), grow: 0, alpha: 1, r: 0.1, g: 0.05, b: 0.02, heat: 1.2, cool: 0.7, drag: 0.7, rise: -9, windage: 0, ground: g - 1, fadeIn: 0.001 }); }
    scorch[this.scorchNext++ % scorch.length].value.set(x, y, z, 5 * k);
    return this.ignite(x, y, z, 75 * power, power);
  }

  /** Fuel drums going up: a quick ball of fire that rolls upward, burning drops, and a short fire on the ground at `foot`. `covered`: under a roof, where the smoke must stay low. */
  fuel(x: number, y: number, z: number, foot: number, power: number, covered: boolean) {
    const P = this.particles, g = heightAt(x, z, foot), k = 1.5 * Math.cbrt(power), up = covered ? 0.55 : 1;
    this.flash(x, y + 1.5 * k, z, 1500 * power, 0.9);
    for (let i = 0; i < 90 * power; i++) { const a = R(0, 6.283), s = R(2.5, 11) * k; P.add({ x: x + R(-0.7, 0.7) * k, y: y + R(-0.4, 0.5) * k, z: z + R(-0.4, 0.4) * k, vx: Math.cos(a) * s, vy: R(1, 11) * k * up, vz: Math.sin(a) * s * 0.7, life: R(0.8, 2), size: R(0.55, 1.15) * k, grow: R(1.1, 2.2) * k, alpha: 0.95, r: 0.04, g: 0.034, b: 0.03, heat: R(0.8, 1.15), cool: R(0.6, 1.2), drag: R(2.4, 3.6), rise: R(1.6, 3.4) * up, windage: 0.6, ground: g, fadeIn: 0.01, spin: 1 }); }
    for (let i = 0; i < 26 * power; i++) P.add({ x: x + R(-0.6, 0.6) * k, y: y + R(0.2, 1.2) * k, z: z + R(-0.5, 0.5) * k, vx: R(-1, 1), vy: R(3, 7) * k * up, vz: R(-0.8, 0.8), life: covered ? R(1.8, 3.4) : R(4, 8), size: R(0.7, 1.3) * k, grow: R(0.7, 1.2) * k, alpha: covered ? 0.6 : 0.8, r: 0.045, g: 0.041, b: 0.038, heat: R(0.3, 0.75), cool: 0.6, drag: 1.1, rise: covered ? 0.8 : R(1.5, 2.8), ground: g, fadeIn: 0.03, spin: 0.5 });
    for (let i = 0; i < 40; i++) { const a = R(0, 6.283), s = R(4, 15) * k; P.add({ x, y, z, vx: Math.cos(a) * s, vy: R(2, 12) * k * up, vz: Math.sin(a) * s, life: R(0.5, 1.3), size: R(0.04, 0.12), grow: 0, alpha: 1, r: 0.1, g: 0.05, b: 0.02, heat: 1.2, cool: 0.55, drag: 0.7, rise: -9, windage: 0, ground: g - 0.5, fadeIn: 0.001 }); }
    if (this.dusty > 0.01) this.dustRing(x, z, 3 * k, 14, this.dust); this.throwDebris(x, y - 0.3, z, Math.round(22 * power), 4.2 * k);
    this.ignite(x, foot - 0.65, z, covered ? 9 : 14, power).pool = covered ? 'roof' : 'open';
  }

  dustRing(x: number, z: number, r: number, n: number, tint = SAND) {
    const g = heightAt(x, z);
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R(-0.1, 0.1), s = R(5, 13) * (r / 5); this.particles.add({ x: x + Math.cos(a) * r * 0.25, y: g + 0.25, z: z + Math.sin(a) * r * 0.25, vx: Math.cos(a) * s, vy: R(0.4, 1.8), vz: Math.sin(a) * s, life: R(2.5, 6), size: R(0.6, 1.2) * (r / 5), grow: R(1, 1.8) * (r / 5), alpha: 0.5, r: tint[0], g: tint[1], b: tint[2], drag: 2.4, rise: 0.12, windage: 0.6, ground: g }); }
  }

  /** Persistent fire with a drifting smoke column. */
  ignite(x: number, y: number, z: number, life: number, power = 1): Emitter { const e = { x, y, z, t: 0, next: 0, life, power }; this.burning.push(e); return e; }

  /** The glint of a scope at `p`, `k` from 0 to 1. Null puts it out. */
  glint(p: Vector3 | null, k: number) { this.flareK = p ? k : 0; if (p) this.flare.position.copy(p); }
  /** A small fire of paper, for as long as this is called: low flames, a thread of smoke, and ash going up. */
  ember(dt: number, x: number, y: number, z: number) {
    for (this.emberT += dt; this.emberT > 0; this.emberT -= 0.04) {
      this.particles.add({ x: x + R(-0.16, 0.16), y: y + 0.05, z: z + R(-0.1, 0.1), vx: R(-0.1, 0.1), vy: R(0.5, 1.2), vz: R(-0.1, 0.1), life: R(0.3, 0.7), size: R(0.11, 0.22), grow: 0.05, alpha: 0.95, r: 0.06, g: 0.04, b: 0.03, heat: R(0.8, 1.15), cool: 0.85, drag: 1, rise: 1.3, windage: 0.4, fadeIn: 0.05, spin: 1 });
      if (Math.random() < 0.34) this.particles.add({ x: x + R(-0.08, 0.08), y: y + 0.4, z, vx: R(-0.12, 0.12), vy: R(0.9, 1.5), vz: R(-0.12, 0.12), life: R(3.5, 6.5), size: R(0.16, 0.26), grow: 0.36, alpha: 0.62, r: 0.1, g: 0.095, b: 0.09, drag: 0.5, rise: 1, fadeIn: 0.12, spin: 0.4 });
      if (Math.random() < 0.12) this.particles.add({ x, y: y + 0.3, z, vx: R(-0.4, 0.4), vy: R(0.8, 1.8), vz: R(-0.4, 0.4), life: R(1.5, 3), size: R(0.015, 0.035), grow: 0, alpha: 0.95, r: 0.03, g: 0.03, b: 0.03, drag: 0.8, rise: 0.3, fadeIn: 0.05, spin: 3 });
    }
  }
  /** A camp fire, for as long as this is called: flames, sparks and thin smoke. */
  campfire(dt: number, x: number, y: number, z: number) {
    for (this.campT += dt; this.campT > 0; this.campT -= 0.045) {
      const o = R(-1, 1); this.particles.add({ x: x + o * 0.24, y: y + 0.12, z: z + R(-0.16, 0.16), vx: -o * 0.25, vy: R(1, 2.5) * (1.15 - Math.abs(o) * 0.7), vz: R(-0.1, 0.1), life: R(0.4, 0.95), size: R(0.2, 0.42), grow: -0.12, alpha: 0.95, r: 0.06, g: 0.04, b: 0.03, heat: R(0.8, 1.15), cool: 0.8, drag: 0.9, rise: 1.5, windage: 0.3, fadeIn: 0.06, spin: 1 });
      if (Math.random() < 0.1) this.particles.add({ x: x + R(-0.15, 0.15), y: y + 0.4, z, vx: R(-0.4, 0.4), vy: R(1.2, 3), vz: R(-0.4, 0.4), life: R(0.8, 2.2), size: R(0.015, 0.035), grow: 0, alpha: 1, r: 0.1, g: 0.05, b: 0.02, heat: 1.2, cool: 0.45, drag: 0.6, rise: 0.8, windage: 0.2, fadeIn: 0.02 });
      if (Math.random() < 0.14) this.particles.add({ x, y: y + 0.9, z, vx: R(-0.15, 0.15), vy: R(0.9, 1.5), vz: R(-0.15, 0.15), life: R(4, 7), size: R(0.2, 0.34), grow: 0.4, alpha: 0.28, r: 0.09, g: 0.085, b: 0.08, drag: 0.4, rise: 0.9, fadeIn: 0.15, spin: 0.4 });
    }
  }
  private campT = 0;
  /** A lantern shot to pieces: glass, sparks, and a last lick of burning oil. */
  lampOut(p: Vector3) {
    this.chips(p); this.chips(p); this.sparks.burst(p, new Vector3(0, -1, 0), 10);
    for (let i = 0; i < 12; i++) this.particles.add({ x: p.x + R(-0.08, 0.08), y: p.y + R(-0.1, 0.1), z: p.z + R(-0.08, 0.08), vx: R(-0.9, 0.9), vy: R(-0.4, 1.4), vz: R(-0.9, 0.9), life: R(0.25, 0.7), size: R(0.08, 0.2), grow: 0.15, alpha: 0.9, r: 0.06, g: 0.04, b: 0.03, heat: R(0.8, 1.1), cool: 1, drag: 1.2, rise: -1.5, windage: 0.2, fadeIn: 0.02, spin: 1 });
    for (let i = 0; i < 4; i++) this.particles.add({ x: p.x, y: p.y, z: p.z, vx: R(-0.2, 0.2), vy: R(0.3, 0.8), vz: R(-0.2, 0.2), life: R(1.5, 3), size: R(0.12, 0.22), grow: 0.3, alpha: 0.3, r: 0.1, g: 0.095, b: 0.09, drag: 0.6, rise: 0.5, fadeIn: 0.1, spin: 0.4 });
  }
  /** Bits of plastic and glass off a radio being beaten. */
  chips(p: Vector3) { for (let i = 0; i < 9; i++) this.particles.add({ x: p.x + R(-0.12, 0.12), y: p.y, z: p.z, vx: R(-1.6, 1.6), vy: R(0.8, 2.8), vz: R(-1.2, 1.2), life: R(0.5, 1), size: R(0.012, 0.03), grow: 0, alpha: 1, r: 0.07, g: 0.075, b: 0.05, drag: 0.5, rise: -9, windage: 0, fadeIn: 0.001 }); }

  throwDebris(x: number, y: number, z: number, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      if (this.chunks.length >= 160) this.chunks.shift();
      const a = R(0, 6.283), s = R(0.3, 1) * speed, big = Math.random() < 0.25;
      this.chunks.push({ p: new Vector3(x, y + 0.4, z), v: new Vector3(Math.cos(a) * s, R(4, 14) * (speed / 9), Math.sin(a) * s), q: new Quaternion().random(), w: new Vector3(R(-9, 9), R(-9, 9), R(-9, 9)), s: big ? new Vector3(R(0.3, 0.8), 0.025, R(0.25, 0.6)) : new Vector3(R(0.05, 0.22), R(0.03, 0.09), R(0.05, 0.2)), rest: false, smoke: big && Math.random() < 0.6 ? 1 : 0, age: 0 });
    }
  }

  /** Bullet strikes. `n` points away from the surface. */
  impact(p: Vector3, kind: Struck, dir: Vector3, scale = 1) {
    const P = this.particles, g = heightAt(p.x, p.z, p.y);
    if (kind === 'metal') {
      this.sparks.burst(p, dir);
      P.add({ x: p.x - dir.x * 0.05, y: p.y, z: p.z - dir.z * 0.05, vx: 0, vy: 0, vz: 0, life: 0.05, size: 0.09, grow: 0.5, alpha: 0.9, r: 0.1, g: 0.06, b: 0.03, heat: 1.1, cool: 2, windage: 0, fadeIn: 0.001 });
      // Flakes of paint and rust.
      for (let i = 0; i < 12; i++) P.add({ x: p.x, y: p.y, z: p.z, vx: -dir.x * R(0.5, 3) + R(-1.5, 1.5), vy: R(-0.5, 2.5), vz: -dir.z * R(0.5, 3) + R(-1, 1), life: R(0.4, 0.9), size: R(0.008, 0.02), grow: 0, alpha: 1, r: 0.24, g: 0.13, b: 0.08, drag: 0.8, rise: -9, windage: 0.1, fadeIn: 0.001 });
      for (let i = 0; i < 4; i++) P.add({ x: p.x, y: p.y, z: p.z, vx: -dir.x * 2 + R(-1, 1), vy: R(0.3, 1.5), vz: -dir.z * 2, life: R(0.5, 1.1), size: 0.12, grow: 0.6, alpha: 0.4, r: 0.36, g: 0.3, b: 0.24, drag: 3 });
      return;
    }
    if (kind === 'water') return this.splash(p);
    const c = DUST[kind], loose = kind === 'sand' || kind === 'soil', n = loose ? 11 : 6, k = (kind === 'cloth' ? 0.5 : kind === 'wood' ? 0.6 : 1) * scale;
    for (let i = 0; i < n; i++) { const jet = i < n * 0.45; P.add({ x: p.x + R(-0.05, 0.05), y: p.y + 0.05, z: p.z + R(-0.05, 0.05), vx: R(-1, 1) * (jet ? 0.5 : 1.7) * k, vy: (jet ? R(3, 8.5) : R(0.6, 2.4)) * k, vz: R(-1, 1) * (jet ? 0.5 : 1.7) * k, life: R(0.7, jet ? 1.6 : 3.2), size: R(0.08, 0.2) * k, grow: R(0.5, 1.15) * k, alpha: jet ? 0.75 : 0.5, r: c[0], g: c[1], b: c[2], drag: jet ? 3 : 2.2, rise: jet ? -0.8 : 0.1, windage: 0.6, ground: loose ? g - 0.03 : undefined, fadeIn: 0.01 }); }
    if (kind === 'cloth') return;
    // A shallow hit skips dust on ahead of it, and throws grains and small stones.
    for (let i = 0; i < 7; i++) P.add({ x: p.x + dir.x * 0.15 * i, y: p.y + 0.06, z: p.z + dir.z * 0.15 * i, vx: dir.x * R(2, 9) * k + R(-0.5, 0.5), vy: R(0.4, 2.2) * k, vz: dir.z * R(2, 9) * k + R(-0.5, 0.5), life: R(1.2, 3), size: R(0.08, 0.16) * k, grow: R(0.45, 0.95) * k, alpha: 0.42, r: c[0], g: c[1], b: c[2], drag: 3.2, rise: 0.08, windage: 0.7, ground: g - 0.03, fadeIn: 0.02 });
    for (let i = 0; i < 16; i++) { const a = R(0, 6.283), s = R(0.4, 2.6) * k; P.add({ x: p.x, y: p.y + 0.03, z: p.z, vx: Math.cos(a) * s + dir.x * 1.6, vy: R(2, 7.5) * k, vz: Math.sin(a) * s + dir.z * 1.6, life: R(0.5, 1.2), size: R(0.012, 0.035), grow: 0, alpha: 0.95, r: c[0] * 0.62, g: c[1] * 0.58, b: c[2] * 0.55, drag: 0.35, rise: -9, windage: 0.05, ground: g - 0.05, fadeIn: 0.001 }); }
    if (loose) this.blood.crater(p, dir);
  }

  /** A bullet into the sea: a thin white column. */
  private splash(p: Vector3) {
    const [r, g, b] = DUST.water;
    for (let i = 0; i < 26; i++) this.particles.add({ x: p.x + R(-0.08, 0.08), y: 0.05, z: p.z + R(-0.08, 0.08), vx: R(-0.5, 0.5), vy: R(2, 11), vz: R(-0.5, 0.5), life: R(0.6, 1.5), size: R(0.06, 0.16), grow: R(0.15, 0.5), alpha: 0.75, r, g, b, drag: 1, rise: -7, windage: 0.1, ground: -0.05, fadeIn: 0.01 });
    for (let i = 0; i < 10; i++) { const a = R(0, 6.283); this.particles.add({ x: p.x, y: 0.08, z: p.z, vx: Math.cos(a) * 1.6, vy: 0.3, vz: Math.sin(a) * 1.6, life: R(1, 2.2), size: 0.2, grow: 0.6, alpha: 0.4, r, g, b, drag: 2, rise: 0, windage: 0.1, ground: -0.05 }); }
  }

  /** The faint wake a spotter sees behind a bullet. */
  wake(x: number, y: number, z: number) { this.particles.add({ x, y, z, vx: R(-0.3, 0.3), vy: R(-0.2, 0.3), vz: 0, life: R(0.28, 0.5), size: 0.07, grow: 0.55, alpha: 0.075, r: 0.62, g: 0.62, b: 0.64, drag: 1, fadeIn: 0.1 }); }

  muzzle(p: Vector3, dir: Vector3, big = false) {
    const k = big ? 1.8 : 1;
    for (let i = 0; i < 4; i++) this.particles.add({ x: p.x + dir.x * 0.18 * i * k, y: p.y + dir.y * 0.18 * i * k, z: p.z + dir.z * 0.18 * i * k, vx: dir.x * 6, vy: dir.y * 6, vz: dir.z * 6, life: R(0.05, 0.09), size: (0.24 - i * 0.04) * k, grow: 1, alpha: 1, r: 0.1, g: 0.06, b: 0.03, heat: 1.35, cool: 2, drag: 2, windage: 0, fadeIn: 0.001 });
    this.particles.add({ x: p.x, y: p.y, z: p.z, vx: dir.x * 3, vy: 0.4, vz: dir.z * 3, life: 0.9, size: 0.15 * k, grow: 0.7 * k, alpha: 0.25, r: 0.4, g: 0.36, b: 0.31, drag: 3 });
  }
  tracer(from: Vector3, to: Vector3, speed = 780) { _d.copy(to).sub(from); const l = _d.length(); if (this.tracers.length < 24) this.tracers.push({ p: from.clone(), v: _d.clone().multiplyScalar(speed / l), life: (l / speed) * 1.04 }); }

  /** Wheels, feet and falling bodies kicking up sand. */
  kick(x: number, z: number, size: number, vx = 0, vz = 0, alpha = 0.35, life = 3) {
    if ((alpha *= this.dusty) < 0.01) return; const g = heightAt(x, z), SAND = this.dust;
    this.particles.add({ x: x + R(-0.2, 0.2) * size, y: g + size * 0.35, z: z + R(-0.2, 0.2) * size, vx: vx + R(-0.5, 0.5), vy: R(0.2, 0.9) * Math.sqrt(size), vz: vz + R(-0.5, 0.5), life: life * R(0.7, 1.3), size, grow: size * 0.75, alpha, r: SAND[0], g: SAND[1], b: SAND[2], drag: 1.7, rise: 0.12, windage: 0.75, ground: g - 0.05, fadeIn: 0.1 });
  }
  /** Thin grey smoke from a holed radiator or engine. */
  steam(x: number, y: number, z: number, dark: number) { const c = 0.42 - dark * 0.36; this.particles.add({ x, y, z, vx: R(-0.4, 0.4), vy: R(1.2, 2.2), vz: R(-0.4, 0.4), life: R(2, 4.5), size: 0.3, grow: 0.75, alpha: 0.3 + dark * 0.35, r: c, g: c * 0.96, b: c * 0.9, drag: 0.9, rise: 1.5, fadeIn: 0.15 }); }

  update(dt: number, camera: PerspectiveCamera, scoped: boolean) {
    const P = this.particles;
    this.burning = this.burning.filter((e) => {
      e.t += dt; e.next -= dt;
      const left = 1 - e.t / e.life;
      if (left <= 0) return false;
      while (e.next <= 0) {
        e.next += 0.085 / Math.sqrt(e.power);
        const g = heightAt(e.x, e.z, e.y + 0.5), s = Math.sqrt(e.power) * (0.45 + 0.55 * left);
        if (e.pool) {
          for (let i = 0; i < 3; i++) { const o = R(-1, 1); P.add({ x: e.x + o * 1.7 * s, y: e.y + R(0, 0.12), z: e.z + R(-0.7, 0.7) * s, vx: R(-0.15, 0.15), vy: R(0.5, 1.6) * (1.2 - Math.abs(o)), vz: R(-0.15, 0.15), life: R(0.35, 0.85), size: R(0.35, 0.7) * s, grow: 0.12, alpha: 0.9, r: 0.05, g: 0.04, b: 0.03, heat: R(0.7, 1.1), cool: 0.75, drag: 0.8, rise: 1.6, windage: 0.5, ground: g, fadeIn: 0.08, spin: 1 }); }
          const roof = e.pool === 'roof'; if (Math.random() < 0.45) P.add({ x: e.x + R(-0.8, 0.8) * s, y: e.y + 0.8, z: e.z + R(-0.4, 0.4) * s, vx: R(-0.3, 0.3), vy: R(1, 2), vz: R(-0.3, 0.3), life: roof ? R(2, 3.6) : R(4, 7), size: R(0.5, 0.9) * s, grow: 0.65, alpha: (roof ? 0.45 : 0.65) * left, r: 0.04, g: 0.037, b: 0.035, drag: 0.7, rise: roof ? 1 : 2, ground: g, fadeIn: 0.05, spin: 0.35 });
          continue;
        }
        if (Math.random() < 0.72) P.add({ x: e.x + R(-1.5, 1.5) * s, y: e.y + R(-0.3, 0.5), z: e.z + R(-0.6, 0.6) * s, vx: R(-0.4, 0.4), vy: R(1.5, 3.5), vz: R(-0.4, 0.4), life: R(0.6, 1.35), size: R(0.45, 0.95) * s, grow: 0.5, alpha: 0.85, r: 0.05, g: 0.04, b: 0.03, heat: R(0.65, 1.05), cool: 0.62, drag: 1, rise: 3.2, windage: 0.8, ground: g, fadeIn: 0.1, spin: 1 });
        if (Math.random() < 0.62) P.add({ x: e.x + R(-0.9, 0.9) * s, y: e.y + R(0.8, 1.8) * s, z: e.z + R(-0.5, 0.5) * s, vx: R(-0.4, 0.4), vy: R(3, 5), vz: R(-0.4, 0.4), life: R(7, 13) * (0.5 + 0.5 * left), size: R(0.7, 1.2) * s, grow: R(0.85, 1.4), alpha: 0.95 * (0.4 + 0.6 * left), r: 0.026, g: 0.024, b: 0.023, heat: 0.3, cool: 0.5, drag: 0.55, rise: 2.5, ground: g, fadeIn: 0.015, spin: 0.35 });
      }
      return true;
    });
    // One light follows the freshest fire
    for (const s of this.lights) { s.age += dt; const f = Math.max(0, 1 - s.age / s.life); s.l.intensity = this.glare * s.peak * f * f * (0.85 + 0.15 * Math.sin(s.age * 47)); }
    const fire = this.burning[this.burning.length - 1], sp = this.lights[1];
    if (fire && sp.age > sp.life) { sp.l.position.set(fire.x, fire.y + 1.6, fire.z); sp.l.intensity = this.glare * 85 * fire.power * (1 - fire.t / fire.life) * (0.8 + 0.2 * Math.sin(fire.t * 21) * Math.sin(fire.t * 13.7)); }

    let n = 0;
    for (const c of this.chunks) {
      c.age += dt;
      if (!c.rest) {
        c.v.y -= 9.81 * dt; c.v.multiplyScalar(1 - 0.12 * dt); c.p.addScaledVector(c.v, dt);
        const g = heightAt(c.p.x, c.p.z) + c.s.y * 0.5;
        if (c.p.y < g) { c.p.y = g; if (Math.abs(c.v.y) < 1.2) c.rest = true; else { if (c.s.x > 0.25) this.kick(c.p.x, c.p.z, 0.35, 0, 0, 0.3, 1.4); c.v.set(c.v.x * 0.45, -c.v.y * 0.28, c.v.z * 0.45); c.w.multiplyScalar(0.5); } }
        c.q.premultiply(_q.set(c.w.x * dt * 0.5, c.w.y * dt * 0.5, c.w.z * dt * 0.5, 1).normalize()).normalize();
        if (c.smoke && c.age < 1.8 && Math.random() < dt * 30) P.add({ x: c.p.x, y: c.p.y, z: c.p.z, vx: 0, vy: 0.4, vz: 0, life: R(0.8, 2), size: 0.18, grow: 0.5, alpha: 0.6, r: 0.06, g: 0.055, b: 0.05, heat: 0.5, cool: 1.6, drag: 1 });
      }
      this.debris.setMatrixAt(n++, _m.compose(c.p, c.q, c.s));
    }
    this.debris.count = n; this.debris.instanceMatrix.needsUpdate = true; this.debris.visible = n > 0;

    // A fixed size on the screen, so it can be seen without the scope.
    const f = this.flare, away = f.position.distanceTo(camera.position); f.quaternion.copy(camera.quaternion);
    f.scale.setScalar(this.flareK > 0 ? Math.max(0.5, (away * 2 * Math.tan((camera.fov * Math.PI) / 360) * (scoped ? 74 : 64)) / 1080) * this.flareK * R(0.8, 1.1) : 1e-4);
    this.tracers = this.tracers.filter((t) => (t.life -= dt) > 0);
    // About three pixels wide at any distance and zoom: a fixed width would fill the scope as a tracer comes close.
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / 1080;
    this.tracers.forEach((t, i) => { t.p.addScaledVector(t.v, dt); const far = t.p.distanceTo(camera.position), w = Math.min(0.02 + far * 0.0004, 3 * pixel * far); this.tracerMesh.setMatrixAt(i, _m.compose(t.p, _q.setFromUnitVectors(_z, _d.copy(t.v).normalize()), _s.set(w, w, 7))); });
    this.tracerMesh.count = this.tracers.length; this.tracerMesh.visible = this.tracers.length > 0; this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.blood.update(dt, camera.position); this.sparks.update(dt, scoped);
    P.update(dt, camera);
  }
}
