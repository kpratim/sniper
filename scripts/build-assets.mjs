// Turns assets-raw/ into runtime assets: simplified LOD meshes (GLB) and packed KTX2 textures.
// Texture packing: <name>_c = albedo rgb + (height | opacity), <name>_n = normal.xy, roughness, occlusion.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import sharp from 'sharp';

const RAW = new URL('../assets-raw/', import.meta.url).pathname;
const OUT = new URL('../public/assets/', import.meta.url).pathname;

const TERRAIN = ['gravelly_sand', 'sandy_gravel', 'sand_01', 'mud_cracked_dry_03', 'gravel_road'];
/** Surfaces of buildings, ships, trucks and clothes. The normal maps ship at half size; cloth needs no colour, because each garment has its own. */
const SURFACES = {
  clay_plaster: { normal: 512 }, hangar_concrete_floor: { normal: 512 }, concrete_wall_007: { normal: 512 }, corrugated_iron_02: { normal: 512 }, wood_planks: { normal: 512 }, asphalt_02: { normal: 512 }, metal_plate: { size: 512 },
  factory_brick: { size: 512 }, bitumen: { size: 512 }, green_metal_rust: { normal: 512 }, hessian_230: { size: 512 }, denim_fabric_03: { size: 512, only: 'n' },
};
// Triangle budget per LOD for each source model; `tex` is the packed texture size.
const MODELS = {
  boulder_01: { lods: [9000, 2200, 500], tex: 1024 },
  namaqualand_boulder_02: { lods: [9000, 2200, 500], tex: 1024 },
  namaqualand_boulder_03: { lods: [12000, 2600, 600], tex: 2048 },
  namaqualand_boulder_05: { lods: [8000, 2000, 450], tex: 1024 },
  namaqualand_boulders_01: { lods: [2600, 600, 160], tex: 1024 },
  namaqualand_rocks_01: { lods: [500, 140], tex: 512 },
  namaqualand_stones_01: { lods: [260, 80], tex: 512 },
  namaqualand_cliff_02: { lods: [22000, 5000, 1100], tex: 2048, normal: 1024 },
  didelta_spinosa: { lods: [9000, 2500], tex: 1024, only: /small|medium/ },
  shrub_02: { lods: [7000, 2000], tex: 1024 },
  shrub_03: { lods: [2400, 900], tex: 1024 },
  shrub_04: { lods: [8000, 2200], tex: 1024 },
  grass_medium_01: { lods: [1400, 500], tex: 1024, only: /(large|mid|tall)/ },
};

const raw = (input, size, ch) => {
  let s = sharp(input).resize(size, size, { fit: 'fill' });
  s = ch === 4 ? s.ensureAlpha() : s.removeAlpha();
  return s.toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
};

/** `normalSize` lets the normal map ship smaller than the colour; `only` rebuilds one of the two files. */
async function pack({ name, size, normalSize = size, only, diff, nor, arm, disp }) {
  const c = await raw(diff, size, 4);
  const n = nor ? await raw(nor, size, 3) : null;
  const a = arm ? await raw(arm, size, 3) : null;
  const d = disp ? await raw(disp, size, 3) : null;
  const px = size * size;
  const outC = Buffer.alloc(px * 4), outN = Buffer.alloc(px * 4);
  const mean = [0, 0, 0]; let w = 0;
  for (let i = 0; i < px; i++) {
    const s = c.info.channels, al = d ? d.data[i * d.info.channels] : c.data[i * s + 3];
    for (let k = 0; k < 3; k++) outC[i * 4 + k] = c.data[i * s + k];
    outC[i * 4 + 3] = al;
    const cover = d ? 1 : al / 255;
    for (let k = 0; k < 3; k++) mean[k] += ((c.data[i * s + k] / 255) ** 2.2) * cover;
    w += cover;
    outN[i * 4] = n ? n.data[i * n.info.channels] : 128;
    outN[i * 4 + 1] = n ? n.data[i * n.info.channels + 1] : 128;
    outN[i * 4 + 2] = a ? a.data[i * a.info.channels + 1] : 220;
    outN[i * 4 + 3] = a ? a.data[i * a.info.channels] : 255;
  }
  const { encodeToKTX2 } = await import('ktx2-encoder');
  const enc = async (buf, srgb, to = size) => {
    let img = sharp(buf, { raw: { width: size, height: size, channels: 4 } });
    // Packed channels are independent, so shrink them without treating the last one as opacity.
    if (to !== size) img = sharp(shrink(buf, size, to), { raw: { width: to, height: to, channels: 4 } });
    const png = await img.png({ compressionLevel: 1 }).toBuffer();
    return encodeToKTX2(new Uint8Array(png), {
      isUASTC: true, isKTX2File: true, generateMipmap: true, needSupercompression: true,
      enableRDO: true, rdoQualityLevel: size >= 2048 ? (srgb ? 4 : 2.5) : srgb ? 1.5 : 1, uastcLDRQualityLevel: 1,
      isSetKTX2SRGBTransferFunc: srgb, isPerceptual: srgb, isNormalMap: false,
      imageDecoder: async (b) => {
        const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        return { width: info.width, height: info.height, data: new Uint8Array(data) };
      },
    });
  };
  if (only !== 'n') await writeFile(`${OUT}tex/${name}_c.ktx2`, await enc(outC, true));
  if (only !== 'c') await writeFile(`${OUT}tex/${name}_n.ktx2`, await enc(outN, false, normalSize));
  return { name, mean: mean.map((v) => +(v / w).toFixed(4)) };
}

/** Box filter by a whole factor. */
function shrink(buf, from, to) {
  const f = from / to, out = Buffer.alloc(to * to * 4);
  for (let y = 0; y < to; y++) for (let x = 0; x < to; x++) for (let c = 0; c < 4; c++) {
    let s = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += buf[((y * f + j) * from + x * f + i) * 4 + c];
    out[(y * to + x) * 4 + c] = Math.round(s / (f * f));
  }
  return out;
}

async function model({ id }) {
  const cfg = MODELS[id];
  const { NodeIO, Document } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { weld } = await import('@gltf-transform/functions');
  const { MeshoptSimplifier } = await import('meshoptimizer');
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const src = await io.read(`${RAW}models/${id}/${id}.gltf`);
  await src.transform(weld());
  const out = new Document();
  const buf = out.createBuffer(), scene = out.createScene();
  const mats = src.getRoot().listMaterials();
  const texJobs = mats.map((m, i) => ({
    name: mats.length > 1 ? `${id}_${i}` : id, size: cfg.tex, normalSize: cfg.normal ?? cfg.tex, only: process.env.ONLY,
    diff: m.getBaseColorTexture() && Buffer.from(m.getBaseColorTexture().getImage()),
    nor: m.getNormalTexture() && Buffer.from(m.getNormalTexture().getImage()),
    arm: (m.getMetallicRoughnessTexture() ?? m.getOcclusionTexture()) && Buffer.from((m.getMetallicRoughnessTexture() ?? m.getOcclusionTexture()).getImage()),
  }));
  const parts = [];
  for (const node of src.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || (cfg.only && !cfg.only.test(node.getName().replace(/_LOD0$/, '')))) continue;
    const prims = mesh.listPrimitives();
    const total = prims.reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
    const mw = node.getWorldMatrix();
    prims.forEach((p) => {
      const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0');
      const n = pos.getCount(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
      const t = [];
      for (let i = 0; i < n; i++) {
        pos.getElement(i, t); P.set([0, 1, 2].map((r) => mw[r] * t[0] + mw[4 + r] * t[1] + mw[8 + r] * t[2] + mw[12 + r]), i * 3);
        nor.getElement(i, t); const v = [0, 1, 2].map((r) => mw[r] * t[0] + mw[4 + r] * t[1] + mw[8 + r] * t[2]);
        const l = Math.hypot(...v) || 1; N.set(v.map((x) => x / l), i * 3);
        uv.getElement(i, t); U.set(t.slice(0, 2), i * 2);
      }
      const I = new Uint32Array(p.getIndices().getArray());
      parts.push({ name: node.getName().replace(/_LOD0$/, ''), mat: mats.indexOf(p.getMaterial()), share: (I.length / 3) / total, P, N, U, I });
    });
  }
  // Every named part is recentred on its own footprint so it can be instanced alone.
  const groups = new Map();
  for (const q of parts) (groups.get(q.name) ?? groups.set(q.name, []).get(q.name)).push(q);
  const single = /crate|ammo|jerrycan/.test(id);
  const sets = single ? [[id, parts.filter((q) => !/crate_.*_b$|lid_b|loop_b|latch_b|cloth_b/.test(q.name))]] : [...groups];
  const info = [];
  for (const [name, list] of sets) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const q of list) for (let i = 0; i < q.P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], q.P[i]); hi[i % 3] = Math.max(hi[i % 3], q.P[i]); }
    const c = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
    for (const q of list) for (let i = 0; i < q.P.length; i++) q.P[i] -= c[i % 3];
    const total = list.reduce((s, q) => s + q.I.length / 3, 0);
    const tris = [];
    cfg.lods.forEach((target, lod) => {
      const m = out.createMesh(`${name}#${lod}`);
      let sum = 0;
      for (const q of list) {
        const want = Math.max(24, Math.floor((target * (q.I.length / 3)) / total)) * 3;
        let I = q.I;
        if (I.length > want) {
          const attrs = new Float32Array((q.P.length / 3) * 5);
          for (let i = 0; i < q.P.length / 3; i++) { attrs.set(q.N.subarray(i * 3, i * 3 + 3), i * 5); attrs.set(q.U.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
          const plant = /shrub|didelta|othonna|rooibos|grass|branches/.test(id);
          [I] = MeshoptSimplifier.simplifyWithAttributes(q.I, q.P, 3, attrs, 5, [0.4, 0.4, 0.4, 0.6, 0.6], null, want, 1);
          // Foliage is thousands of loose leaves that edge collapse can't merge: drop whole islands and widen the rest.
          if (I.length > want * 1.25 && plant) I = thin(q, I, want);
          else if (I.length > want * 1.5) [I] = MeshoptSimplifier.simplifySloppy(q.I, q.P, 3, null, want, 1);
        }
        const map = new Map(), P = [], N = [], U = [], X = [];
        for (const v of I) {
          let k = map.get(v);
          if (k === undefined) { k = map.size; map.set(v, k); P.push(...q.P.subarray(v * 3, v * 3 + 3)); N.push(...q.N.subarray(v * 3, v * 3 + 3)); U.push(...q.U.subarray(v * 2, v * 2 + 2)); }
          X.push(k);
        }
        sum += X.length / 3;
        const A = (type, arr) => out.createAccessor().setType(type).setArray(arr).setBuffer(buf);
        const N16 = Int16Array.from(N, (v) => Math.round(v * 32767));
        m.addPrimitive(out.createPrimitive()
          .setAttribute('POSITION', A('VEC3', new Float32Array(P)))
          .setAttribute('NORMAL', A('VEC3', N16).setNormalized(true))
          .setAttribute('TEXCOORD_0', A('VEC2', new Float32Array(U)))
          .setIndices(A('SCALAR', map.size > 65535 ? new Uint32Array(X) : new Uint16Array(X)))
          .setMaterial(out.getRoot().listMaterials().find((x) => x.getName() === String(q.mat)) ?? out.createMaterial(String(q.mat))));
      }
      tris.push(sum);
      scene.addChild(out.createNode(`${name}#${lod}`).setMesh(m));
    });
    info.push({ name, size: hi.map((v, i) => +(v - lo[i]).toFixed(3)), tris });
  }
  const { KHRMeshQuantization } = await import('@gltf-transform/extensions');
  out.createExtension(KHRMeshQuantization).setRequired(true);
  await writeFile(`${OUT}models/${id}.glb`, await new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(out));
  const means = [];
  for (const j of texJobs) if (j.diff) means.push(await pack(j));
  return { id, parts: info, textures: means };
}

function thin(q, I, want) {
  const parent = new Uint32Array(q.P.length / 3).map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  // Join by position as well as index so UV seams don't split a leaf.
  const key = new Map();
  for (const v of I) {
    const k = `${Math.round(q.P[v * 3] * 5e3)},${Math.round(q.P[v * 3 + 1] * 5e3)},${Math.round(q.P[v * 3 + 2] * 5e3)}`;
    if (key.has(k)) parent[find(v)] = find(key.get(k)); else key.set(k, v);
  }
  for (let i = 0; i < I.length; i += 3) { parent[find(I[i])] = find(I[i + 1]); parent[find(I[i + 1])] = find(I[i + 2]); }
  const isl = new Map();
  for (let i = 0; i < I.length; i += 3) { const r = find(I[i]); (isl.get(r) ?? isl.set(r, []).get(r)).push(I[i], I[i + 1], I[i + 2]); }
  const list = [...isl.values()];
  let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const big = list.filter((l) => l.length > want * 0.15), small = list.filter((l) => l.length <= want * 0.15).map((l) => [rnd(), l]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const res = []; for (const l of big) for (const v of l) res.push(v);
  for (const l of small) { if (res.length >= want) break; for (const v of l) res.push(v); }
  return Uint32Array.from(res);
}

const handlers = {
  model,
  tex: ({ id, size, normalSize, only }) => pack({
    name: id, size, normalSize, only, diff: `${RAW}textures/${id}/diff.jpg`, nor: `${RAW}textures/${id}/nor.jpg`,
    arm: `${RAW}textures/${id}/arm.jpg`, disp: `${RAW}textures/${id}/disp.jpg`,
  }),
};

if (!isMainThread) {
  sharp.concurrency(1);
  parentPort.on('message', async (job) => {
    try { parentPort.postMessage({ ok: await handlers[job.kind](job) }); } catch (e) { parentPort.postMessage({ error: `${job.id}: ${e.stack}` }); }
  });
} else {
  await mkdir(`${OUT}tex`, { recursive: true });
  await mkdir(`${OUT}models`, { recursive: true });
  // An argument builds only the assets whose names match it, e.g. `metal|brick`.
  const filter = process.argv[2] && new RegExp(process.argv[2]);
  const jobs = [
    ...Object.entries(MODELS).map(([id, cfg]) => ({ kind: 'model', id, cfg })),
    ...TERRAIN.map((id) => ({ kind: 'tex', id, size: 2048, normalSize: 1024 })),
    ...Object.entries(SURFACES).map(([id, c]) => ({ kind: 'tex', id, size: c.size ?? 1024, normalSize: c.normal, only: c.only })),
  ].filter((j) => !filter || filter.test(j.id)).sort((a, b) => (b.size ?? b.cfg.tex) - (a.size ?? a.cfg.tex));
  const manifestPath = `${OUT}manifest.json`;
  const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : { models: {}, textures: {} };
  const errors = [];
  await Promise.all(Array.from({ length: 5 }, () => new Promise((done) => {
    const w = new Worker(new URL(import.meta.url));
    let cur;
    const next = () => { cur = jobs.shift(); if (!cur) { w.terminate(); return done(); } w.postMessage({ kind: cur.kind, id: cur.id, size: cur.size, normalSize: cur.normalSize, only: process.env.ONLY ?? cur.only }); };
    w.on('message', (m) => {
      if (m.error) errors.push(m.error);
      else if (m.ok.parts) { manifest.models[m.ok.id] = { parts: m.ok.parts, textures: m.ok.textures.map((t) => t.name) }; for (const t of m.ok.textures) manifest.textures[t.name] = t.mean; }
      else manifest.textures[m.ok.name] = m.ok.mean;
      next();
    });
    w.on('error', (e) => { errors.push(String(e)); done(); });
    next();
  })));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 1));
  for (const [id, m] of Object.entries(manifest.models)) console.log(id, m.parts.map((p) => `${p.name}:${p.size.join('x')}:${p.tris.join('/')}`).join('  '));
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
}
