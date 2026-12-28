import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { fbm, noise2, smoothstep } from '../core/math.ts';
import { tsl } from '../core/tsl.ts';
import { hazeColor, staticVelocity } from '../lighting/atmosphere.ts';

/** Two rings of eroded ranges on the horizon; haze does most of the work on them. */
export function buildMountains(): Mesh {
  const seg = 1500, rows = 34;
  const pos: number[] = [], idx: number[] = [];
  for (const [r0, depth, amp, seed] of [[7400, 1500, 260, 3], [9200, 2300, 560, 11]] as const) {
    const base = pos.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, r = r0 + (j / rows) * depth;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      let ridge = 0, f = 0.00062, w = 1, sum = 0;
      const wx = x + 420 * noise2(x * 0.0009, z * 0.0009 + seed), wz = z + 420 * noise2(x * 0.0009 + 40, z * 0.0009);
      for (let o = 0; o < 8; o++) { const n = 1 - Math.abs(noise2(wx * f + seed, wz * f - seed)); ridge += n * n * w; sum += w; w *= 0.55; f *= 2.13; }
      const env = 0.62 + 0.38 * smoothstep(-0.3, 0.4, fbm(Math.cos(a) * 3.1 + seed, Math.sin(a) * 3.1, 3));
      const prof = smoothstep(0, 0.62, j / rows);
      pos.push(x, -12 + (ridge / sum) ** 1.7 * amp * env * prof * 1.35, z);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
      const p = base + j * (seg + 1) + i;
      idx.push(p, p + 1, p + seg + 1, p + 1, p + seg + 2, p + seg + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new MeshStandardNodeMaterial({ color: 0x5f5a5c, roughness: 1, side: 2 });
  // Distant ranges sit deep in the haze whatever the basin fog is doing.
  const { mix, output, vec4, normalize, positionWorld, cameraPosition, clamp, float } = tsl;
  m.fog = false;
  m.outputNode = vec4(mix(output.rgb, hazeColor(normalize(positionWorld.sub(cameraPosition))), clamp(float(0.93).sub(positionWorld.y.div(1500)), 0.7, 0.97)), 1);
  (m as any).mrtNode = tsl.mrt({ velocity: staticVelocity });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
