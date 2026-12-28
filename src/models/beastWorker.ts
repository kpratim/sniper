// Sculpts animals away from the main thread, so loading is not held up.
import { sculptBeast, type Coat, type Kind } from './beasts.ts';

/** A coat as the arrays the graphics card takes. */
export interface Packed { pos: Float32Array; nor: Float32Array; col: Float32Array; pelt: Float32Array; flow: Float32Array; joint: Uint8Array; weight: Float32Array; idx: Uint32Array; /** Only the triangles with hair on them. */ hairy: Uint32Array }
export interface PackedModel { kind: Kind; joints: { name: string; at: [number, number, number]; up: number }[]; tiers: Packed[]; fold?: Packed; spread?: Packed }
function pack(c: Coat, hair: boolean): Packed {
  const n = c.pos.length / 3, flow = new Float32Array(n * 4); for (let i = 0; i < n; i++) flow.set([c.flow[i * 3], c.flow[i * 3 + 1], c.flow[i * 3 + 2], 1], i * 4); const hairy: number[] = []; if (hair) for (let i = 0; i < c.idx.length; i += 3) if (c.pelt[c.idx[i] * 4] + c.pelt[c.idx[i + 1] * 4] + c.pelt[c.idx[i + 2] * 4] > 0.003) hairy.push(c.idx[i], c.idx[i + 1], c.idx[i + 2]);
  return { pos: new Float32Array(c.pos), nor: new Float32Array(c.nor), col: new Float32Array(c.col), pelt: new Float32Array(c.pelt), flow, joint: new Uint8Array(c.joint), weight: new Float32Array(c.weight), idx: new Uint32Array(c.idx), hairy: new Uint32Array(hairy) };
}
export function packBeast(kind: Kind): PackedModel { const m = sculptBeast(kind); return { kind, joints: m.joints, tiers: m.tiers.map((c, i) => pack(c, i === 0)), fold: m.fold && pack(m.fold, false), spread: m.spread && pack(m.spread, false) }; }

const scope = globalThis as any;
if (typeof scope.WorkerGlobalScope !== 'undefined' && scope instanceof scope.WorkerGlobalScope) scope.onmessage = (e: MessageEvent<Kind>) => { const m = packBeast(e.data), all = [...m.tiers, m.fold, m.spread].filter((c): c is Packed => !!c).flatMap((c) => Object.values(c).map((a) => a.buffer)); scope.postMessage(m, all); };
