// The Jungle map as drawn: the ledge, the forest below it, the river, the camp on its bank, and the hills behind.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, PlaneGeometry, PointLight, Quaternion, Vector3, Vector4, type Material, type PerspectiveCamera, type Texture } from 'three/webgpu';
import type { Assets } from '../core/assets.ts';
import { lerp, noise2, rng, smoothstep } from '../core/math.ts';
import { tsl } from '../core/tsl.ts';
import { atmos } from '../lighting/atmosphere.ts';
import type { Lamps } from '../game/lamps.ts';
import { LampLight } from './lampLight.ts';
import { CAMP, FIRE, LAMPS, TREES, bank, jungle, land, shore } from '../maps/jungle.ts';
import { PERCH, inside } from '../maps/layout.ts';
import type { Site } from '../maps/site.ts';
import type { Roost } from '../game/monkeys.ts';
import { surfaces } from '../materials/buildMaterial.ts';
import { forestFloor, riverMaterial } from '../materials/jungleMaterial.ts';
import { scanMaterial } from '../materials/scanMaterial.ts';
import type { Scans } from '../materials/scans.ts';
import { Drums } from './drums.ts';
import { Kit, contactMap, type RGB } from './kit.ts';
import { dress, type Barrel } from './looks.ts';
import { Mesher, bark, broadleafTexture, bush, crown, curtain, foliage, fronds, frondTexture, giant, grass, grassTexture, instanced, midTree, mossTexture, palm, sprigTexture, type Plant } from './plants.ts';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z), SPAN: [number, number, number, number] = [-58, -642, 116, 66];
/** Every place on a bare limb where a monkey can be. */
export const ROOSTS: Roost[] = TREES.flatMap((t, tree) => t.limbs.map((l) => ({ x: t.x + l.x, y: CAMP + l.y, z: t.z + l.z, tree, hang: !!l.hang })));

/** Highest a plant may reach here without hiding the camp or the river from anywhere on the ledge. */
function ceiling(x: number, z: number) { if (z < -552) return 99; const d = -6 - z, half = 24 + d * 0.075; return Math.abs(x) > half ? 99 : 40.1 - 40.1 * (Math.max(0, d) / 548) - 1.3; }

/** Steps that are small where detail is seen and grow outside. */
function steps(from: number, to: number, size: (v: number) => number) { const out = [from]; while (out[out.length - 1] < to) out.push(Math.min(to, out[out.length - 1] + size(out[out.length - 1]))); return out; }
function terrain(m: Material) {
  const xs = steps(-900, 900, (x) => { const a = Math.abs(x); return a < 58 ? 1.5 : 1.5 + (a - 58) * 0.075; }), zs = steps(-1500, 130, (z) => (z > -34 && z < 40 ? 1 : z > -650 && z < -538 ? 1.3 : z >= 40 ? 3 : z <= -650 ? 1.6 + (-650 - z) * 0.06 : Math.min(9, 1 + Math.min(-34 - z, z + 538) * 0.09)));
  const pos = new Float32Array(xs.length * zs.length * 3), idx: number[] = []; let i = 0; for (const z of zs) for (const x of xs) { pos[i++] = x; pos[i++] = land(x, z); pos[i++] = z; }
  for (let j = 0; j < zs.length - 1; j++) for (let k = 0; k < xs.length - 1; k++) { const a = j * xs.length + k, b = a + xs.length; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const o = new Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; return o;
}

/** The four trees the monkeys live in: thick trunks, and limbs without leaves at the height of the roosts. */
function homes(barkM: Material, leaves: Material, mossM: Material) {
  const T = new Mesher(), C = new Mesher(), root = new Group(), moss: Plant[] = [];
  TREES.forEach((t, n) => {
    const r = rng(300 + n), foot = land(t.x, t.z), fins = 5 + (n & 1), ph = r() * 6, pts = Array.from({ length: 15 }, (_, i) => { const k = (i / 14) ** 1.5; return V(t.x + Math.sin(k * 3 + ph) * 0.16 * k, foot - 0.7 + (t.h - 1) * k, t.z + Math.cos(k * 2.6 + ph) * 0.14 * k); });
    T.tube(pts, 20, (_k, a, i) => { const y = pts[i].y - foot; return 0.55 * (1 - (y / t.h) * 0.5) + Math.exp(-Math.max(0, y) / 1.1) * (0.12 + 0.85 * (0.5 + 0.5 * Math.cos(a * fins + ph)) ** 5); }, { uRep: 3, vScale: 0.22, ao: (k) => lerp(0.6, 0.95, Math.min(1, k * 6)) });
    for (const l of t.limbs) {
      const e = V(t.x + l.x, CAMP + l.y - 0.02, t.z + l.z), out = V(l.x, 0, l.z).normalize(), a = V(t.x, CAMP + l.y - 1.3 - r() * 0.8, t.z), m = a.clone().lerp(e, 0.55).add(V(0, 0.45, 0)), tip = e.clone().addScaledVector(out, 1).add(V(0, 0.18, 0)), end = tip.clone().addScaledVector(out, 0.9).add(V(0.1, 0.5, 0.1));
      T.tube([a, a.clone().lerp(m, 0.5).add(V(0, 0.1, 0)), m, m.clone().lerp(e, 0.6).add(V(0, 0.05, 0)), e, tip, end], 9, (k) => lerp(0.2, 0.045, k ** 0.8), { uRep: 1 }); crown(C, r, { c: end.clone().add(V(0, 0.5, 0)).addScaledVector(out, 0.5), rad: 0.8, n: 9, size: 1.1, sway: 0.1 });
      for (let i = 0; i < 3; i++) { const q = m.clone().lerp(e, r() * 0.5), k = 0.7 + r() * 1.3; moss.push({ m: new Matrix4().makeScale(1, k, 1).setPosition(q.x, q.y - 0.1, q.z), c: [0.9, 1, 0.8] }); }
    }
    for (let i = 0; i < 9; i++) { const a = (i / 8) * 6.283 + r(), d = i === 8 ? 0 : lerp(2.6, 5, r()), e = V(t.x + Math.cos(a) * d, foot + t.h + lerp(-1.6, 1.8, r()), t.z + Math.sin(a) * d), s = pts[13].clone().lerp(pts[11], r()); T.tube([s, s.clone().lerp(e, 0.5).add(V(0, 0.6, 0)), e], 7, (k) => lerp(0.2, 0.04, k)); crown(C, r, { c: e.add(V(0, 0.9, 0)), rad: lerp(2.3, 3.1, r()), n: 34, size: 1.8, low: -0.3 }); }
  });
  const a = new Mesh(T.build(), barkM), b = new Mesh(C.build(), leaves); for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; root.add(m); } root.add(instanced(curtain(9), mossM, moss)); return root;
}

/** Sparks of light that drift and blink, near Wren and over the river bank. */
function fireflies() {
  const list: Matrix4[] = [], r = rng(515); for (let i = 0; i < 90; i++) { const near = i < 46, x = near ? lerp(-26, 26, r()) : lerp(-50, 50, r()), z = near ? lerp(-34, 14, r()) : lerp(-592, -577, r()), y = Math.max(land(x, z), 0) + 0.4 + r() * (near ? 2.6 : 2); list.push(new Matrix4().makeScale(near ? 0.035 : 0.11, near ? 0.035 : 0.11, 1).setPosition(x, y, z)); }
  const { instanceIndex, float, sin, cos, vec3, fract, length, uv, smoothstep: step, positionLocal } = tsl, m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), n = float(instanceIndex), t = atmos.uTime, a = fract(n.mul(0.618)).mul(40);
  m.positionNode = positionLocal.add(vec3(sin(t.mul(0.31).add(a)).mul(0.9), sin(t.mul(0.47).add(a.mul(1.7))).mul(0.35), cos(t.mul(0.27).add(a.mul(1.3))).mul(0.7))); m.colorNode = vec3(1.5, 2.3, 0.35).mul(step(0.5, 0.05, length(uv().sub(0.5)))).mul(step(0.35, 0.95, sin(t.mul(1.15).add(a.mul(5))))).mul(1.6); m.fog = false; (m as any).mrtNode = tsl.mrt({ velocity: tsl.vec4(0, 0, 0, 0) });
  const o = new InstancedMesh(new PlaneGeometry(1, 1), m, list.length); list.forEach((q, i) => o.setMatrixAt(i, q)); o.frustumCulled = false; o.renderOrder = 6; return o;
}

type Kind = 'giant' | 'mid' | 'palm' | 'fern' | 'broad' | 'bushA' | 'bushB' | 'grass';
export class Jungle {
  readonly root = new Group(); readonly drums: Drums;
  /** Plants round Wren, which the scope never shows. */ private close = new Group();
  private fire = new PointLight(0xff8a3a, 0, 46, 1.6);
  /** What glows in each lamp, and the light it gives. */ private lamps: { glow: Group; power: number }[] = []; private light = new LampLight(0xffa04a, 15);

  constructor(noise: Texture, scans: Scans, site: Site) {
    const s = surfaces(noise, scans), k = new Kit(), barrels: Barrel[] = [], r = rng(2207), root = this.root;
    jungle.blocks.forEach((b, i) => dress(k, b, i, barrels)); this.lanterns(k); root.add(k.build(s)); this.drums = new Drums(barrels, s, noise, site);
    root.add(this.drums.root, terrain(forestFloor(noise, scans, contactMap(jungle.blocks, jungle.floor, SPAN), SPAN)));
    const river = new Mesh(new PlaneGeometry(1800, 70).rotateX(-Math.PI / 2), riverMaterial(noise)); river.position.set(0, 0, -562); river.receiveShadow = true; root.add(river);

    const twigA = sprigTexture(1, { leaves: 42, len: 56, wid: 15, lo: 0, hi: 0.75 }), twigB = sprigTexture(2, { leaves: 62, len: 38, wid: 10, lo: 0.25, hi: 1, twigs: 6 }), leafA = foliage(twigA, { through: 0.7 }), leafB = foliage(twigB, { through: 0.75 });
    const barkA = bark(scans.planks!, noise, [0.105, 0.088, 0.066]), barkB = bark(scans.planks!, noise, [0.15, 0.135, 0.11]), fernM = foliage(frondTexture(3, false), { through: 0.6 }), palmM = foliage(frondTexture(4, true), { through: 0.7, rough: 0.5 }), broadM = foliage(broadleafTexture(5), { through: 0.8, rough: 0.4 }), grassM = foliage(grassTexture(6)), mossM = foliage(mossTexture(7), { through: 0.6 });
    root.add(homes(barkA, leafA, mossM), fireflies(), this.close);

    // ---- Planting. Three levels of detail, chosen once: Wren never leaves the ledge.
    const lists = new Map<string, { kind: Kind; lod: number; items: Plant[] }>(), M = new Matrix4(), Q = new Quaternion(), E = new Euler(), P = V(0, 0, 0), S = V(1, 1, 1);
    const put = (kind: Kind, lod: number, x: number, y: number, z: number, sx: number, sy = sx, tilt = 0) => {
      E.set((r() - 0.5) * tilt, r() * 6.283, (r() - 0.5) * tilt); const h = noise2(x * 0.06, z * 0.06) * 0.5 + (r() - 0.5) * 0.35, b = lerp(0.78, 1.18, r()), size = lod === 2 ? 400 : 170, key = z > -130 ? `${kind}${lod}:${z > 4}` : `${kind}${lod}:${Math.floor(x / size + 0.5)}:${Math.floor(z / size)}`;
      (lists.get(key) ?? lists.set(key, { kind, lod, items: [] }).get(key)!).items.push({ m: M.compose(P.set(x, y, z), Q.setFromEuler(E), S.set(sx, sy, sx)).clone(), c: [b * (1 + h * 0.28), b, b * (1 - h * 0.25)] });
    };
    /** A tree no higher than allowed here, or a bush if not even a small one fits. */
    const tree = (x: number, z: number, lod: number, big: number) => {
      const y = land(x, z), room = ceiling(x, z) - y; if (room < 1.2) return; const isGiant = r() < big && room > 17, H = isGiant ? 28 : 14.3;
      if (room < 6) { const k = Math.min(room / 1.7, lerp(1.4, 3, r())); put(r() < 0.6 ? 'bushA' : 'bushB', lod, x, y - 0.2, z, k * 1.15, k); return; }
      const k = Math.min(room / H, lerp(0.8, 1.2, r())); if (lod < 2 && !isGiant && r() < 0.2) { const q = Math.min(room / 11.5, lerp(0.8, 1.2, r())); put('palm', lod, x, y, z, q, q); return; } const wide = Math.max(k * (lod === 2 ? 1.15 : 1), lod === 2 ? 1.15 : 0.7), foot = (isGiant ? 1.7 : 0.4) * wide; put(isGiant ? 'giant' : 'mid', lod, x, Math.min(y, land(x, z + foot), land(x - foot, z), land(x + foot, z)) - 0.3, z, wide, k); // on a slope, down to its lowest root
    };
    const busy = (x: number, z: number, gap: number) => jungle.blocks.some((b) => b.y < CAMP + 0.3 && inside(b, x, z, gap)), scatter = (n: number, x0: number, x1: number, z0: number, z1: number, f: (x: number, z: number) => void) => { for (let i = 0; i < n; i++) f(lerp(x0, x1, r()), lerp(z0, z1, r())); };
    // Ledge and the slope right below it. Nothing grows where it would hide the view of someone lying down.
    const view = (x: number, z: number) => z < 1 && z > -24 && Math.abs(x) < 24, open = (x: number, z: number) => jungle.perch.every(([a, b, q]) => Math.hypot(x - a, z - b) > q + 0.4);
    scatter(1500, -34, 34, -24, 42, (x, z) => { const y = land(x, z); if (!open(x, z) || (x > -3 && x < 7 && z > -10 && z < 30 && r() < 0.75) || noise2(x * 0.21, z * 0.21) + (Math.abs(x) + Math.abs(z - 8)) * 0.018 < 0.1) return; const low = view(x, z); if (y > PERCH - 9) put('grass', 0, x, y - 0.03, z, lerp(0.6, 1.1, r()) * (low ? 0.6 : 1), lerp(0.5, 1.2, r()) * (low ? 0.36 : 1)); });
    scatter(420, -36, 36, -40, 44, (x, z) => { const path = x > -3.5 && x < 7.5 && z > -10 && z < 30, inner = Math.abs(x) < 19.5 && z > -9 && z < 29.5, y = land(x, z); if ((inner && (path || noise2(x * 0.17 + 9, z * 0.17) < 0.12) && !jungle.perch.some(([a, b, q]) => Math.hypot(x - a, z - b) < q + 1)) || (view(x, z) && y > PERCH - 3.5)) return; const q = lerp(0.6, 1.4, r()); put('fern', 0, x, y - 0.05, z, q, q, 0.3); });
    scatter(240, -48, 48, -62, 60, (x, z) => { if ((Math.abs(x) < 21 && z > -9.6 && z < 31) || land(x, z) + 2.4 > ceiling(x, z)) return; const q = lerp(0.8, 1.9, r()), y = land(x, z); if (r() < 0.35) put('broad', 0, x, y - 0.05, z, q, q, 0.2); else put(r() < 0.5 ? 'bushA' : 'bushB', 0, x, y - 0.1, z, q); });
    scatter(130, -64, 64, -70, 85, (x, z) => { if ((Math.abs(x) < 25 && z > -30 && z < 34) || (Math.abs(x) < 16 && z > 0 && z < 44)) return; tree(x, z, 0, 0.3); });
    // Forest between the ledge and the river
    scatter(1050, -1, 1, -540, -62, (q, z) => { const d = -z, half = 70 + d * 0.95; const x = Math.sign(q) * Math.abs(q) ** 1.25 * half; if (z < shore(x) + 3) return; tree(x, z, d < 130 ? 1 : 2, 0.45); });
    scatter(480, -75, 75, -541, -330, (x, z) => { if (z < shore(x) + 1.5) return; const y = land(x, z), room = ceiling(x, z) - y, q = Math.min(room / 1.7, lerp(1.2, 2.6, r())); if (q > 0.5) put(r() < 0.6 ? 'bushA' : 'bushB', z < -500 ? 1 : 2, x, y - 0.2, z, q * 1.1, q); });
    // Round the camp, seen through the scope
    const wild = (x: number, z: number) => Math.abs(x) > 52 || z < -639;
    scatter(230, -130, 130, -700, -582, (x, z) => { if (wild(x, z) && (Math.abs(x) > 55 || z < -642)) tree(x, z, z > -668 ? 0 : 1, 0.42); });
    scatter(420, -84, 84, -664, -579, (x, z) => { if (!wild(x, z) || z > bank(x) - 1.5) return; const y = land(x, z), q = lerp(0.8, 2, r()), v = r(); if (v < 0.3) put('fern', 0, x, y - 0.05, z, q * 1.1, q * 1.1, 0.3); else if (v < 0.5) put('broad', 0, x, y - 0.05, z, q, q * 1.1, 0.2); else put(v < 0.75 ? 'bushA' : 'bushB', 0, x, y - 0.1, z, q); });
    scatter(460, -52, 52, -639, -579.4, (x, z) => { const y = land(x, z), edge = Math.max(smoothstep(38, 51, Math.abs(x)), smoothstep(-630, -638, z), smoothstep(-586, -580, z)); if (z > bank(x) - 0.6 || busy(x, z, 0.12) || r() > 0.2 + edge * 0.8 || jungle.slots.some((q) => Math.hypot(q.x - x, q.z - z) < 1)) return; put('grass', 0, x, y - 0.03, z, lerp(0.6, 1.1, r()), lerp(0.35, 0.75, r()) * (0.5 + edge * 0.8)); });
    for (const b of jungle.blocks) if (b.look === 'hut' || b.look === 'trunk') for (let i = 0; i < 7; i++) { const a = r() * 6.283, x = b.x + Math.cos(a) * (b.w / 2 + 0.7), z = b.z - Math.abs(Math.sin(a)) * (b.d / 2 + 0.6), q = lerp(0.6, 1.1, r()); put(r() < 0.7 ? 'fern' : 'broad', 0, x, land(x, z) - 0.04, z, q, q, 0.25); }
    scatter(200, -100, 100, -583, -574, (x, z) => { if (z < bank(x) - 1.8 || z > bank(x) + 1.4) return; put('grass', 0, x, land(x, z) - 0.05, z, lerp(1, 1.7, r()), lerp(0.7, 1.25, r()) * (Math.abs(x) < 46 ? 0.7 : 1.3)); });
    scatter(150, -110, 110, -548, -533, (x, z) => { if (z < shore(x) + 0.4) return; const y = land(x, z), q = Math.min(lerp(0.8, 1.6, r()), (ceiling(x, z) - y) / 1.5); if (q > 0.3) put(r() < 0.5 ? 'broad' : 'fern', 1, x, y - 0.05, z, q); });
    // The slope right behind the camp is the backdrop of every shot, so it is covered closely.
    scatter(1000, -125, 125, -742, -641, (x, z) => { const y = land(x, z), q = lerp(1, 2.6, r()), v = r(); if (v < 0.2) put('fern', 1, x, y - 0.05, z, q * 1.2, q * 1.2, 0.3); else if (v < 0.36) put('broad', 1, x, y - 0.05, z, q, q * 1.1, 0.2); else put(v < 0.7 ? 'bushA' : 'bushB', 1, x, y - 0.1, z, q); });
    // Hills
    scatter(900, -1, 1, -1150, -664, (q, z) => { const half = 130 + (-640 - z) * 1.15, x = q * half; if (Math.abs(x) < 120 && z > -690) return; tree(x, z, 2, 0.6); }); scatter(420, -640, 640, -720, -585, (x, z) => { if (Math.abs(x) > 105) tree(x, z, 2, 0.5); });

    // ---- Shapes for each kind and level
    const giants = [giant(11, 0), giant(12, 1), giant(11, 2)], mids = [midTree(21, 0), midTree(22, 1), midTree(21, 2)], palms = [palm(31, 0), palm(31, 1)];
    const frond = (n: number, seed: number, o: Parameters<typeof fronds>[2]) => fronds(n, rng(seed), o).build(), ferns = [frond(10, 51, { len: 1, wid: 0.36, up0: 0.65, up1: 1.2, segs: 5, droop: 1.7, sway: 0.1 }), frond(6, 52, { len: 1.05, wid: 0.42, up0: 0.65, up1: 1.1, segs: 2, droop: 1.7, sway: 0.1, fold: 0 })], broads = [frond(9, 53, { len: 1.75, wid: 0.52, up0: 0.8, up1: 1.35, segs: 6, droop: 1.55, sway: 0.13, fold: 0.3 }), frond(6, 54, { len: 1.8, wid: 0.6, up0: 0.8, up1: 1.3, segs: 3, droop: 1.5, sway: 0.13, fold: 0 })];
    const bushes = { bushA: [bush(61, 22, 0.85, 0.85), bush(62, 9, 1.25, 0.85), bush(63, 5, 1.7, 0.9)], bushB: [bush(64, 24, 0.7, 0.75), bush(65, 9, 1.1, 0.75), bush(66, 5, 1.5, 0.8)] }, tuft = grass(71);
    for (const { kind, lod, items } of lists.values()) {
      const near = items[0].m.elements[14] > -130, tall = kind === 'giant' || kind === 'mid' || kind === 'palm', to = near ? this.close : root, sh = lod === 0 && (tall || !near), both = (t: { trunk: BufferGeometry; crown: BufferGeometry }, b: Material, l: Material) => { if (lod < 2) to.add(instanced(t.trunk, b, items, sh)); to.add(instanced(t.crown, l, items, sh)); };
      if (kind === 'giant') both(giants[lod], barkA, leafA); else if (kind === 'mid') both(mids[lod], barkB, leafB); else if (kind === 'palm') both(palms[Math.min(lod, 1)], barkB, palmM);
      else if (kind === 'fern') to.add(instanced(ferns[Math.min(lod, 1)], fernM, items)); else if (kind === 'broad') to.add(instanced(broads[Math.min(lod, 1)], broadM, items, sh)); else if (kind === 'grass') to.add(instanced(tuft, grassM, items)); else to.add(instanced(bushes[kind][lod], kind === 'bushA' ? leafA : leafB, items));
    }
    this.fire.position.set(FIRE.x, CAMP + 1.1, FIRE.z); root.add(this.fire);
    for (const l of LAMPS) {
      const g = l.w ? k.box('lamp', l.x, l.y - l.h! / 2, l.z, l.w, l.h!, 0.02, [0.85, 0.36, 0.085]) : k.rod('lamp', l.x, l.y - 0.12, l.z, 0.075, 0.24, [5.2, 2.3, 0.55], { seg: 10 }), glow = g.build(s, false), power = l.w ? 36 : 23;
      this.light.spots.push(new Vector4(l.x, l.y + (l.w ? 0.2 : 0), l.z + (l.w ? 1.2 : 0.25), power)); root.add(glow); this.lamps.push({ glow, power });
    }
    root.add(this.light);
  }

  /** Shows which lamps still burn. A dead one has no strength left. */
  shine(l: Lamps) { this.lamps.forEach((o, i) => { o.glow.visible = !l.out[i]; this.light.spots[i].w = l.out[i] ? 0 : o.power; }); }

  /** Poles with the frames of their lanterns, and a few boards. */
  private lanterns(k: Kit) {
    const pole: RGB = [0.1, 0.075, 0.05], iron: RGB = [0.05, 0.05, 0.05]; k.at();
    for (const { x, y, z, foot } of LAMPS) {
      if (!foot) continue; const top = y + 0.31; k.bar('wood', [foot.x, foot.y - 0.2, z], [foot.x + 0.04, top, z], 0.045, pole, 7); k.bar('wood', [foot.x + 0.03, top - 0.1, z], [x + 0.05, top - 0.02, z], 0.026, pole);
      k.rod('dark', x, y - 0.18, z, 0.1, 0.06, iron); k.rod('dark', x, y + 0.12, z, 0.11, 0.08, iron, { top: 0.04 }); k.rod('dark', x, y + 0.2, z, 0.012, 0.1, iron); for (const a of [0.8, 2.4, 3.9, 5.5]) k.bar('dark', [x + Math.cos(a) * 0.088, y - 0.13, z + Math.sin(a) * 0.088], [x + Math.cos(a) * 0.088, y + 0.13, z + Math.sin(a) * 0.088], 0.007, iron, 4);
    }
    for (const [x, z, t] of [[-4.4, -580.6, 0.4], [-2.6, -580.2, 0.32]]) { k.at(x, CAMP - 0.72, z, t); k.box('wood', 0, 0.05, 0, 0.36, 0.05, 4.6, [0.13, 0.1, 0.065]); } k.at();
  }

  /** Scanned boulders for the ledge, with moss on top. */
  async rocks(assets: Assets, noise: Texture) {
    const ids = ['boulder_01', 'namaqualand_boulder_02', 'namaqualand_boulder_03'], parts = await Promise.all(ids.map((id) => assets.model(id))), r = rng(88);
    const shapes = parts.map((p) => { const sub = p[0].lods[0][0], g = sub.geometry; g.computeBoundingBox(); const b = g.boundingBox!, m = scanMaterial(assets.tex.get(sub.tex)!, { tint: [0.105, 0.108, 0.098], tintAmount: 0.8, mute: 0.45, dust: 0.75, dustColor: [0.035, 0.055, 0.016], noise }); return { g, m, w: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2, h: b.max.y - b.min.y, y: b.min.y }; });
    const lay = (i: number, x: number, z: number, rad: number, high: number, to: Group) => { const q = shapes[i % 3], m = new Mesh(q.g, q.m), k = rad / q.w, v = (high / q.h); m.scale.set(k, v, k); m.position.set(x, land(x, z) - q.y * v - high * 0.16, z); m.rotation.y = r() * 6.283; m.castShadow = m.receiveShadow = true; to.add(m); };
    jungle.perch.forEach(([x, z, q], i) => lay(i, x, z, q * 1.06, q * lerp(1, 1.4, r()), this.close)); for (let i = 0; i < 26; i++) { const x = lerp(-30, 30, r()), z = lerp(-26, -13, r()); lay(i, x, z, lerp(0.8, 2.6, r()), lerp(0.7, 2, r()), this.close); }
    for (let i = 0; i < 22; i++) { const x = lerp(-90, 90, r()), z = bank(x) + lerp(-0.4, 2.2, r()); lay(i, x, z, lerp(0.4, 1.3, r()), lerp(0.4, 0.95, r()), this.root); }
  }

  /** Flames flicker; plants near Wren are left out in the scope. */
  update(camera: PerspectiveCamera) { const t = atmos.uTime.value; this.close.visible = camera.near < 10 && camera.position.z > -200; this.fire.intensity = 150 * (0.82 + 0.1 * Math.sin(t * 11.3) + 0.08 * Math.sin(t * 17.9 + 1.3) * Math.sin(t * 5.1)); }
}
