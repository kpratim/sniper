import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { writeFile, mkdir } from 'node:fs/promises';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Reduces each part of a figure to `k` times its finest budget and drops unused vertices, so later steps work on far less. */
export function compact(g, k = 1.8) {
  const n = g.count, P = new Float32Array(g.P), at = new Float32Array(n * 7), used = new Map(), I = [], parts = [], keep = [];
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) at[i * 7 + c] = g.N[i * 3 + c]; for (let c = 0; c < 4; c++) at[i * 7 + 3 + c] = g.C[i * 4 + c]; }
  for (const q of g.parts) {
    let src = Uint32Array.from(g.I.slice(q.from, q.to)); const goal = Math.floor(q.lods[0] * k);
    if (src.length / 3 > goal) [src] = MeshoptSimplifier.simplifyWithAttributes(src, P, 3, at, 7, [0.5, 0.5, 0.5, 0.8, 0.8, 0.8, 0.3], null, goal * 3, 1, []);
    const from = I.length; for (const v of src) { let i = used.get(v); if (i === undefined) { i = keep.length; used.set(v, i); keep.push(v); } I.push(i); } parts.push({ from, to: I.length, lods: q.lods });
  }
  for (const [key, w] of [['P', 3], ['N', 3], ['C', 4], ['M', 4], ['J', 4], ['W', 4]]) { const o = g[key]; g[key] = keep.flatMap((v) => o.slice(v * w, v * w + w)); }
  g.I = I; g.parts = parts; return g;
}

/** meshes: [{ name, geo, lods: [triangles...], extras }] -> compressed GLB, nodes named name#lod */
export async function writeModel(path, meshes) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
  const summary = [];
  for (const { name, geo, lods = [Infinity], extras } of meshes) {
    const n = geo.P.length / 3, P = new Float32Array(geo.P), src = new Uint32Array(geo.I);
    const at = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) { at.set(geo.N.slice(i * 3, i * 3 + 3), i * 7); at.set(geo.C.slice(i * 4, i * 4 + 4), i * 7 + 3); }
    // Merge identical vertices first so the simplifier sees connected surfaces.
    lods.forEach((target, lod) => {
      const reduce = (from, target) => {
        if (from.length / 3 <= target) return from;
        let [I] = MeshoptSimplifier.simplifyWithAttributes(from, P, 3, at, 7, [0.5, 0.5, 0.5, 0.8, 0.8, 0.8, 0.3], null, Math.floor(target) * 3, 1, lod ? ['Prune'] : []);
        if (I.length / 3 > target * 1.6) [I] = MeshoptSimplifier.simplifySloppy(from, P, 3, null, Math.floor(target) * 3, 1);
        return I;
      };
      // A figure is reduced part by part, so a face keeps its own share of triangles.
      const I = geo.parts ? Uint32Array.from(geo.parts.flatMap((q) => (q.lods[lod] ? [...reduce(src.slice(q.from, q.to), q.lods[lod])] : []))) : reduce(src, target);
      const key = new Map(), order = [], X = [];
      for (const v of I) {
        const k = `${geo.P[v * 3].toFixed(4)},${geo.P[v * 3 + 1].toFixed(4)},${geo.P[v * 3 + 2].toFixed(4)},${geo.N[v * 3].toFixed(2)},${geo.N[v * 3 + 1].toFixed(2)},${geo.N[v * 3 + 2].toFixed(2)},${geo.C[v * 4].toFixed(2)},${geo.C[v * 4 + 3].toFixed(2)},${geo.J ? geo.J[v * 4] : 0}${geo.parts ? geo.M[v * 4 + 3].toFixed(1) : ''}`;
        let i = key.get(k); if (i === undefined) { i = order.length; key.set(k, i); order.push(v); } X.push(i);
      }
      const pick = (A, w, T, f) => { const o = new T(order.length * w); order.forEach((v, i) => { for (let c = 0; c < w; c++) o[i * w + c] = f(A[v * w + c]); }); return o; };
      const acc = (type, arr, norm) => doc.createAccessor().setType(type).setArray(arr).setNormalized(!!norm).setBuffer(buf);
      const u8 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
      const prim = doc.createPrimitive()
        .setAttribute('POSITION', acc('VEC3', pick(geo.P, 3, Float32Array, (v) => v)))
        .setAttribute('NORMAL', acc('VEC3', pick(geo.N, 3, Int16Array, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)), true))
        .setAttribute('COLOR_0', acc('VEC4', pick(geo.C, 4, Uint8Array, (v) => u8(Math.sqrt(Math.max(v, 0)))), true)) // sqrt-encoded for precision in darks
        .setAttribute('_MISC', acc('VEC4', pick(geo.M, 4, Uint8Array, u8), true))
        .setIndices(acc('SCALAR', order.length > 65535 ? new Uint32Array(X) : new Uint16Array(X)));
      if (geo.J) prim.setAttribute('JOINTS_0', acc('VEC4', pick(geo.J, 4, Uint8Array, (v) => v))).setAttribute('WEIGHTS_0', acc('VEC4', pick(geo.W, 4, Uint8Array, u8), true));
      const node = doc.createNode(`${name}#${lod}`).setMesh(doc.createMesh(`${name}#${lod}`).addPrimitive(prim));
      if (extras) node.setExtras(extras);
      scene.addChild(node);
      summary.push(`${name}#${lod}:${X.length / 3}`);
    });
  }
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await mkdir(new URL('.', `file://${path}`), { recursive: true });
  const bin = await io.writeBinary(doc);
  await writeFile(path, bin);
  console.log(`${path.split('/').pop()} ${(bin.length / 1024).toFixed(0)} KB  ${summary.join(' ')}`);
}
