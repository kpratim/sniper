import { CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, TextureLoader, Vector3, type PerspectiveCamera, type Texture } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import { atmos, hazeColor } from '../lighting/atmosphere.ts';

const { attribute, varying, uv, vec2, vec3, vec4, float, texture, mix, smoothstep, max, dot, pow, cameraPosition, uniform, cameraProjectionMatrix, cameraViewMatrix, normalize, clamp, Fn, exp, sin, cos } = tsl;

export interface Puff {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; size: number; grow: number; alpha: number;
  /** albedo */ r: number; g: number; b: number;
  /** 0..1 fire temperature at birth and how fast it cools per second */ heat?: number; cool?: number;
  drag?: number; rise?: number; windage?: number; spin?: number; ground?: number; fadeIn?: number;
  /** Drawn this many times larger when seen from the ridge, true to size up close. */ far?: number;
}
const MAX = 1700, STRIDE = 12;

/** Lit smoke, dust and fire: one sorted, premultiplied draw so fire can glow inside smoke. */
export class Particles {
  readonly mesh: Mesh;
  private list: (Puff & { age: number; rot: number; frame: number; ax: number })[] = [];
  private a: InstancedBufferAttribute; private b: InstancedBufferAttribute; private c: InstancedBufferAttribute;
  private geo = new InstancedBufferGeometry();
  readonly wind = new Vector3(2.2, 0, -0.6);
  readonly uFire = uniform(1);

  constructor(atlas: Texture) {
    const quad = new PlaneGeometry(2, 2);
    this.geo.index = quad.index; this.geo.setAttribute('position', quad.attributes.position); this.geo.setAttribute('uv', quad.attributes.uv);
    const mk = () => new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.a = mk(); this.b = mk(); this.c = mk();
    this.geo.setAttribute('pA', this.a); this.geo.setAttribute('pB', this.b); this.geo.setAttribute('pC', this.c);
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, this.material(atlas));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }

  static async loadAtlas(): Promise<Texture> {
    const t = await new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}assets/tex/puffs.png`);
    t.colorSpace = NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true;
    return t;
  }

  private material(atlas: Texture) {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    m.blending = CustomBlending; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
    m.premultipliedAlpha = true; m.toneMapped = false;
    // A: xyz, size   B: rgb, alpha   C: rotation, frame, heat, ground height
    const A = attribute('pA', 'vec4'), B = attribute('pB', 'vec4'), C = attribute('pC', 'vec4');
    const corner = tsl.positionGeometry.xy;
    const cs = cos(C.x), sn = sin(C.x), rc = vec2(corner.x.mul(cs).sub(corner.y.mul(sn)), corner.x.mul(sn).add(corner.y.mul(cs)));
    const right = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x), up = vec3(cameraViewMatrix.element(0).y, cameraViewMatrix.element(1).y, cameraViewMatrix.element(2).y);
    const world = A.xyz.add(right.mul(rc.x).add(up.mul(rc.y)).mul(A.w));
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1));
    const vW = varying(world), vB = varying(B), vC = varying(C), vS = varying(A.w);
    m.colorNode = Fn(() => {
      const f = vC.y.floor(), cell = vec2(f.mod(4), f.div(4).floor());
      const q = uv(), tuv = vec2(q.x.add(cell.x), float(4).sub(cell.y.add(1)).add(q.y)).div(4);
      const t = texture(atlas, tuv).toVar();
      const dir = normalize(vW.sub(cameraPosition)).toVar();
      const toward = max(dot(dir, atmos.uSunDir), 0);
      // Front-lit, sky-lit and back-lit terms. Forward scatter makes dust glow when looking into the sun.
      const lit = atmos.uSunColor.mul(mix(t.r.mul(3.4), t.b.mul(2.2).add(pow(toward, 5).mul(6).mul(t.b)), smoothstep(-0.2, 0.7, dot(dir, atmos.uSunDir)))).add(vec3(0.42, 0.55, 0.78).mul(t.g).mul(0.95)).add(vec3(0.5, 0.33, 0.18).mul(0.35)).mul(atmos.uDay);
      const soft = smoothstep(0, 1, vW.y.sub(vC.w).div(max(vS.mul(0.4), 0.02)));
      const a = clamp(t.a.mul(vB.a).mul(soft).mul(smoothstep(0.5, 3.2, vW.sub(cameraPosition).length())), 0, 0.985).toVar();
      const smoke = vB.rgb.mul(lit).toVar();
      const dist = vW.sub(cameraPosition).length();
      smoke.assign(mix(hazeColor(dir), smoke, exp(dist.mul(atmos.uFogDensity).mul(-0.75))));
      // Fire: hottest in the thick, shadowed core; black-body ramp from deep red to yellow-white.
      const h = clamp(vC.z.mul(1.42).sub(t.g.mul(0.62)).sub(t.r.mul(0.3)).add(t.a.mul(0.12)), 0, 1).toVar();
      const fire = mix(vec3(0.9, 0.075, 0.006), vec3(3.9, 0.95, 0.075), smoothstep(0.12, 0.5, h)).toVar();
      fire.assign(mix(fire, vec3(7.2, 3.3, 0.62), smoothstep(0.55, 1.05, h)));
      const glow = fire.mul(smoothstep(0.03, 0.3, h)).mul(vC.z.greaterThan(0.001).select(1, 0));
      return vec4(mix(smoke, vec3(0), smoothstep(0.1, 0.5, h).mul(0.8)).add(glow).mul(a), a);
    })();
    m.opacityNode = m.colorNode ? (m.colorNode as any).a : float(1);
    // Under this material's blending, zero with zero alpha leaves the motion vectors of whatever is behind untouched.
    (m as any).mrtNode = tsl.mrt({ velocity: vec4(0, 0, 0, 0) });
    return m;
  }

  add(p: Puff) {
    if (this.list.length >= MAX) this.list.shift();
    const ax = Math.random();
    this.list.push({ ...p, age: 0, rot: (Math.random() - 0.5) * 0.9, frame: Math.floor(Math.random() * 16), ax });
  }
  clear() { this.list.length = 0; }
  get count() { return this.list.length; }

  update(dt: number, camera: PerspectiveCamera) {
    const L = this.list;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      const k = Math.exp(-(p.drag ?? 1) * dt), w = p.windage ?? 1;
      p.vx = this.wind.x * w + (p.vx - this.wind.x * w) * k; p.vz = this.wind.z * w + (p.vz - this.wind.z * w) * k;
      p.vy = (p.rise ?? 0) + (p.vy - (p.rise ?? 0)) * k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt * Math.max(0.15, 1 - p.age / p.life);
      p.rot += (p.spin ?? 0.12) * (p.ax - 0.5) * dt;
      L[n++] = p;
    }
    L.length = n;
    // Distance sort, back to front
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (const p of L) (p as any).d = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
    L.sort((q: any, r: any) => r.d - q.d);
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const p = L[i], o = i * 4, t = p.age / p.life, fin = p.fadeIn ?? 0.06;
      A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = p.far ? p.size * (1 + (p.far - 1) * Math.min(1, Math.max(0, (Math.sqrt((p as any).d) - 15) / 150))) : p.size;
      B[o] = p.r; B[o + 1] = p.g; B[o + 2] = p.b; B[o + 3] = p.alpha * Math.min(1, t / fin) * (1 - t) ** 1.25 * 1.25;
      C[o] = p.rot; C[o + 1] = p.frame; C[o + 2] = Math.max(0, (p.heat ?? 0) - (p.cool ?? 1) * p.age); C[o + 3] = p.ground ?? -1e5;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const q of [this.a, this.b, this.c]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
  }
}
void STRIDE;
