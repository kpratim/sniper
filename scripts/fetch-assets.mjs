// Downloads the CC0 source assets from Poly Haven into assets-raw/ and verifies MD5 checksums.
// `node scripts/fetch-assets.mjs hdri` fetches the panoramas only; any other names fetch just those textures.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, normalize } from 'node:path';

const ROOT = new URL('../assets-raw/', import.meta.url).pathname;
const MODELS = {
  boulder_01: '1k', namaqualand_boulder_02: '2k', namaqualand_boulder_03: '2k', namaqualand_boulder_05: '2k',
  namaqualand_boulders_01: '2k', namaqualand_rocks_01: '1k', namaqualand_stones_01: '1k', namaqualand_cliff_02: '2k',
  didelta_spinosa: '1k', shrub_02: '1k', shrub_03: '1k', shrub_04: '1k',
  grass_medium_01: '1k',
};
const TEXTURES = {
  gravelly_sand: '2k', sandy_gravel: '2k', sand_01: '2k', mud_cracked_dry_03: '2k', gravel_road: '2k',
  clay_plaster: '1k',
  // Walls, floors, metal, wood and cloth for the Warehouse, the Ship and the people
  hangar_concrete_floor: '1k', concrete_wall_007: '1k', corrugated_iron_02: '1k', wood_planks: '1k', asphalt_02: '1k', metal_plate: '1k', factory_brick: '1k', bitumen: '1k', denim_fabric_03: '1k', green_metal_rust: '1k', hessian_230: '1k',
};

/** Panoramas for sky and light. */
const HDRIS = { qwantani_late_afternoon_puresky: '4k', kloofendal_48d_partly_cloudy_puresky: '4k', table_mountain_2_puresky: '4k', empty_warehouse_01: '4k' };
const ONLY = process.argv[2], NAMED = process.argv.slice(2).filter((n) => n in TEXTURES);

const api = async (id) => {
  const r = await fetch(`https://api.polyhaven.com/files/${id}`, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${id}: HTTP ${r.status}`);
  return r.json();
};
const jobs = [];
const failures = [];
const safe = (dir, p) => {
  const full = normalize(join(dir, p));
  if (!full.startsWith(dir)) throw new Error(`unsafe path ${p}`);
  return full;
};
const queue = (file, out) => jobs.push({ ...file, out });

await Promise.all([
  ...Object.entries(NAMED.length ? {} : HDRIS).map(async ([id, res]) => {
    const f = (await api(id)).hdri?.[res]?.hdr;
    if (f) queue(f, join(ROOT, 'sky', `${id}.hdr`)); else failures.push(`${id}: no hdr at ${res}`);
  }),
  ...Object.entries(ONLY === 'hdri' || NAMED.length ? {} : MODELS).map(async ([id, res]) => {
    const g = (await api(id)).gltf?.[res]?.gltf;
    if (!g) return failures.push(`${id}: no gltf at ${res}`);
    const dir = join(ROOT, 'models', id);
    queue(g, join(dir, `${id}.gltf`));
    for (const [p, f] of Object.entries(g.include ?? {})) queue(f, safe(dir, p));
  }),
  ...Object.entries(ONLY === 'hdri' ? {} : NAMED.length ? Object.fromEntries(NAMED.map((n) => [n, TEXTURES[n]])) : TEXTURES).map(async ([id, res]) => {
    const f = await api(id);
    for (const [map, name] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm'], ['Displacement', 'disp']]) {
      const e = f[map]?.[res]?.jpg ?? f[map]?.[res]?.png;
      if (e) queue(e, join(ROOT, 'textures', id, `${name}.jpg`));
      else failures.push(`${id}: no ${map}`);
    }
  }),
]);

const md5 = (b) => createHash('md5').update(b).digest('hex');
let bytes = 0;
async function run(job) {
  if (new URL(job.url).hostname !== 'dl.polyhaven.org') throw new Error(`unexpected host ${job.url}`);
  const have = await readFile(job.out).catch(() => null);
  if (have && md5(have) === job.md5) return void (bytes += have.length);
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(job.url, { signal: AbortSignal.timeout(90000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (md5(b) !== job.md5) throw new Error('checksum mismatch');
      await mkdir(dirname(job.out), { recursive: true });
      await writeFile(job.out, b);
      bytes += b.length;
      return;
    } catch (e) {
      if (attempt === 3) return void failures.push(`${job.url}: ${e.message}`);
    }
  }
}
const work = [...jobs];
await Promise.all(Array.from({ length: 12 }, async () => { while (work.length) await run(work.pop()); }));

console.log(`${jobs.length} files, ${(bytes / 1e6).toFixed(0)} MB`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
