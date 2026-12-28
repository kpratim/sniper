import { BufferAttribute, Matrix4, Vector3, CompressedArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type BufferGeometry, type CompressedTexture, type Texture, type WebGPURenderer } from 'three/webgpu';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface PackedTex { c: Texture; n: Texture; mean: [number, number, number] }
export interface SubMesh { geometry: BufferGeometry; tex: string }
/** lods[l] is a list of sub-meshes, one per source material. */
export interface ModelPart { name: string; lods: SubMesh[][] }

/** Expands positions to floats in metres and leaves the packed attributes alone. */
function dequantise(g: BufferGeometry, m: Matrix4): BufferGeometry {
  const src = g.getAttribute('position'), v = new Vector3(), out = new Float32Array(src.count * 3);
  for (let i = 0; i < src.count; i++) { v.fromBufferAttribute(src as any, i).applyMatrix4(m); out.set([v.x, v.y, v.z], i * 3); }
  g.setAttribute('position', new BufferAttribute(out, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

const BASE = `${import.meta.env.BASE_URL}assets/`;

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private manifest: any;
  private anisotropy: number;
  readonly tex = new Map<string, PackedTex>();
  readonly parts = new Map<string, ModelPart[]>();
  onProgress: (f: number) => void = () => {};
  private done = 0;
  private total = 0;

  constructor(renderer: WebGPURenderer, anisotropy = 8) {
    this.ktx = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(renderer as any);
    this.anisotropy = anisotropy;
  }

  private track<T>(p: Promise<T>): Promise<T> {
    this.total++;
    return p.then((v) => { this.done++; this.onProgress(this.done / this.total); return v; });
  }

  async init() {
    const r = await fetch(`${BASE}manifest.json`);
    if (!r.ok) throw new Error('Game assets are missing. Run: npm run assets:fetch && npm run assets:build');
    this.manifest = await r.json();
  }

  private async ktx2(name: string, srgb: boolean): Promise<CompressedTexture> {
    const t = await this.track(this.ktx.loadAsync(`${BASE}tex/${name}.ktx2`)) as CompressedTexture;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = this.anisotropy;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
    return t;
  }

  private asked = new Map<string, Promise<PackedTex>>();
  /** Loads a packed set once, however many surfaces ask for it. */
  texture(name: string): Promise<PackedTex> {
    const load = async () => {
      const [c, n] = await Promise.all([this.ktx2(`${name}_c`, true), this.normals(name)]);
      const t = { c, n, mean: this.manifest.textures[name] };
      this.tex.set(name, t);
      return t;
    };
    return this.asked.get(name) ?? this.asked.set(name, load()).get(name)!;
  }
  /** Normal, roughness and occlusion alone, for surfaces that bring their own colour. */
  normals(name: string): Promise<Texture> { return this.ktx2(`${name}_n`, false); }

  /** Stacks same-sized packed textures into two array textures (albedo+height, normal+rough+ao). */
  async textureArray(names: string[]): Promise<{ c: Texture; n: Texture; means: number[][] }> {
    const stack = async (suffix: string, srgb: boolean) => {
      const list = await Promise.all(names.map((n) => this.ktx2(`${n}${suffix}`, srgb)));
      const first = list[0];
      const mips = first.mipmaps!.map((m: any, i) => {
        const out = new Uint8Array(m.data.byteLength * list.length);
        list.forEach((t, l) => { const d = (t.mipmaps![i] as any).data; out.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), l * d.byteLength); });
        return { data: out, width: m.width, height: m.height };
      });
      const a = new CompressedArrayTexture(mips as any, first.image.width, first.image.height, list.length, first.format as any, first.type);
      a.colorSpace = first.colorSpace;
      a.wrapS = a.wrapT = RepeatWrapping;
      a.minFilter = LinearMipmapLinearFilter; a.magFilter = LinearFilter;
      a.anisotropy = this.anisotropy;
      a.needsUpdate = true;
      list.forEach((t) => t.dispose());
      return a;
    };
    const [c, n] = await Promise.all([stack('_c', true), stack('_n', false)]);
    return { c, n, means: names.map((x) => this.manifest.textures[x]) };
  }

  /** Code-built models (trucks, people, props): vertex-coloured parts named `part#lod`, no textures. */
  async baked(id: string): Promise<Map<string, { lods: BufferGeometry[]; extras: any }>> {
    const g: any = await this.track(this.gltf.loadAsync(`${BASE}models/${id}.glb`));
    const json = g.parser.json, out = new Map<string, { lods: BufferGeometry[]; extras: any }>();
    for (let i = 0; i < json.nodes.length; i++) {
      const [name, lod] = json.nodes[i].name.split('#');
      const node: any = await g.parser.getDependency('node', i);
      const part = out.get(name) ?? out.set(name, { lods: [], extras: json.nodes[i].extras ?? {} }).get(name)!;
      // Quantised files carry their scale on the node, so bake it in: every consumer then works in metres.
      node.updateMatrixWorld(true);
      node.traverse((o: any) => { if (o.isMesh) part.lods[+lod] = dequantise(o.geometry, o.matrixWorld); });
    }
    return out;
  }

  async model(id: string): Promise<ModelPart[]> {
    const texNames: string[] = this.manifest.models[id].textures;
    const [g] = await Promise.all([this.track(this.gltf.loadAsync(`${BASE}models/${id}.glb`)), ...texNames.map((t) => this.texture(t))]);
    const byName = new Map<string, ModelPart>();
    // GLTFLoader sanitises node names, so read the original names from the source JSON.
    const json: any = (g as any).parser.json;
    for (let i = 0; i < json.nodes.length; i++) {
      const [name, lod] = json.nodes[i].name.split('#');
      const node: any = await (g as any).parser.getDependency('node', i);
      const part = byName.get(name) ?? byName.set(name, { name, lods: [] }).get(name)!;
      const subs: SubMesh[] = [];
      node.traverse((o: any) => { if (o.isMesh) subs.push({ geometry: o.geometry, tex: texNames.length > 1 ? `${id}_${o.material.name}` : texNames[0] }); });
      part.lods[+lod] = subs;
    }
    const list = [...byName.values()];
    this.parts.set(id, list);
    return list;
  }
}
