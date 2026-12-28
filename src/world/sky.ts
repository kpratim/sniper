import { BackSide, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, RepeatWrapping, RGBAFormat, Scene, SphereGeometry, PMREMGenerator } from 'three/webgpu';
import type { WebGPURenderer } from 'three/webgpu';
import { tsl, type N } from '../core/tsl.ts';
import { atmos, hazeColor, indoors, staticVelocity } from '../lighting/atmosphere.ts';
import { dither, hallLight, hasHall, skyLight } from '../lighting/panorama.ts';
import { rng } from '../core/math.ts';

const { vec3, float, mix, min, smoothstep, normalize, positionWorld, cameraPosition, mrt, pmremTexture } = tsl;

/** Tileable 4-channel fractal noise, reused by terrain, paint, sea and smoke. */
export function makeNoiseTexture(size = 256): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const r = rng(91 + c * 17), acc = new Float32Array(size * size);
    let amp = 1;
    for (let cells = c === 3 ? 32 : 4 << (c % 2); cells <= size / 2; cells *= 2) {
      const g = Float32Array.from({ length: cells * cells }, () => r());
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, fy = (y / size) * cells, xi = Math.floor(fx), yi = Math.floor(fy);
        let u = fx - xi, v = fy - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const x1 = (xi + 1) % cells, y1 = (yi + 1) % cells;
        acc[y * size + x] += amp * ((g[yi * cells + xi] * (1 - u) + g[yi * cells + x1] * u) * (1 - v) + (g[y1 * cells + xi] * (1 - u) + g[y1 * cells + x1] * u) * v);
      }
      amp *= 0.52;
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of acc) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < acc.length; i++) data[i * 4 + c] = ((acc[i] - lo) / (hi - lo)) * 255;
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** The photographed sky; below the horizon the colour of the ground, which lights things from beneath. */
const surroundings = (dir: N, blur: N): N => { const y = normalize(dir).y; return mix(mix(skyLight(dir, blur), hazeColor(dir), smoothstep(0.03, 0.0, y).mul(0.85)), atmos.uGround, smoothstep(0.0, -0.06, y)); };

export class Sky {
  readonly mesh: Mesh;
  private pmrem: PMREMGenerator;

  constructor(renderer: WebGPURenderer) {
    const mat = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
    mat.colorNode = dither(surroundings(positionWorld.sub(cameraPosition), float(0)));
    (mat as any).mrtNode = mrt({ velocity: staticVelocity });
    this.mesh = new Mesh(new SphereGeometry(12500, 32, 20), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.pmrem = new PMREMGenerator(renderer);
  }

  private light(color: N) { const m = new MeshBasicNodeMaterial({ side: BackSide, fog: false }), s = new Scene(); m.colorNode = color; s.add(new Mesh(new SphereGeometry(50, 32, 20), m)); return this.pmrem.fromScene(s, 0, 0.1, 100).texture; }
  /** Turns the panoramas into light and reflections for everything in the scene. */
  capture(scene: Scene) {
    // The sun disc is a separate light with shadows, so keep it out of here.
    const sky = this.light(min(surroundings(positionWorld, float(2)), vec3(3.2)));
    if (hasHall()) (scene as any).environmentNode = mix(pmremTexture(sky), pmremTexture(this.light(min(hallLight(positionWorld), vec3(6)))), indoors);
    else scene.environment = sky;
  }
}
