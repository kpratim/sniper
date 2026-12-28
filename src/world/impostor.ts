import { Color, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, OrthographicCamera, PlaneGeometry, RenderTarget, Scene, UnsignedByteType, type WebGPURenderer } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';
import type { PackedTex, SubMesh } from '../core/assets.ts';
import { atmos, staticVelocity } from '../lighting/atmosphere.ts';

const { texture, uv, vec3, float, mrt, normalWorld, pow, max, dot, normalize, cameraPosition, positionWorld, cameraViewMatrix, vec4 } = tsl;

/**
 * Renders a plant to a card facing the ridge. The far field is only ever seen from there,
 * so one view per plant is enough.
 */
export function bakeCard(renderer: WebGPURenderer, subs: SubMesh[], tex: (n: string) => PackedTex, tint: [number, number, number], amount: number) {
  const size = 256;
  const g0 = subs[0].geometry; g0.computeBoundingBox();
  const b = g0.boundingBox!;
  const h = b.max.y * 1.04, w = Math.max(b.max.x, b.max.z, -b.min.x, -b.min.z) * 2.05;
  const cam = new OrthographicCamera(-w / 2, w / 2, h, 0, 0.01, 40);
  cam.position.set(0, 0.35, 10); cam.rotation.x = -0.035; cam.updateMatrixWorld();
  const make = (kind: 'c' | 'n') => {
    const rt = new RenderTarget(size, size, { type: kind === 'c' ? HalfFloatType : UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    const scene = new Scene();
    for (const s of subs) {
      const t = tex(s.tex), m = new MeshBasicNodeMaterial({ side: DoubleSide });
      const c = texture(t.c, uv());
      m.colorNode = kind === 'c' ? c.rgb.mul(vec3(...tint.map((v, i) => 1 + (v / t.mean[i] - 1) * amount))) : normalWorld.mul(0.5).add(0.5);
      m.opacityNode = c.a; m.alphaTest = 0.4;
      scene.add(new Mesh(s.geometry, m));
    }
    const prev = renderer.getRenderTarget(), clear = renderer.getClearColor(new Color() as any).clone(), alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(kind === 'c' ? new Color(...tint).multiplyScalar(0.8) : new Color(0.5, 0.75, 0.9), 0);
    renderer.clear(); renderer.render(scene, cam);
    renderer.setRenderTarget(prev); renderer.setClearColor(clear, alpha);
    return rt.texture;
  };
  const c = make('c'), n = make('n');
  const m = new MeshStandardNodeMaterial({ side: DoubleSide });
  // Coarse mips average leaves and gaps into one solid value that passes the alpha test, which would turn
  // distant cards and card shadows into filled rectangles. Stop before that happens.
  const { fwidth, clamp, log2 } = tsl;
  const foot = fwidth(uv()).mul(size);
  const lod = clamp(log2(max(foot.x, foot.y)), 0, 2.5);
  const s = texture(c, uv()).level(lod);
  m.colorNode = s.rgb;
  m.opacityNode = s.a;
  m.alphaTest = 0.32;
  // Card normals are stored in world space; the card never turns.
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(texture(n, uv()).level(lod).xyz.mul(2).sub(1), 0)).xyz);
  m.emissiveNode = s.rgb.mul(vec3(1, 0.78, 0.5)).mul(pow(max(dot(normalize(cameraPosition.sub(positionWorld)), atmos.uSunDir.negate()), 0), 3).mul(0.9).add(0.1));
  m.roughnessNode = float(0.95);
  (m as any).mrtNode = mrt({ velocity: staticVelocity });
  const geo = new PlaneGeometry(w, h); geo.translate(0, h / 2, 0);
  return { geometry: geo, material: m };
}
