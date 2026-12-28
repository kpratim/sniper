// What a map without vehicles is made of. Pure data: the same list drives the models, bullets, cover, paths and falling bodies.
import type { Role } from '../game/roles.ts';
export type MapId = 'desert' | 'warehouse' | 'ship' | 'jungle';
export type Hard = 'sand' | 'concrete' | 'metal' | 'wood' | 'water' | 'soil';
export type Look = 'crate' | 'cartons' | 'sacks' | 'container' | 'barrier' | 'rack' | 'drums' | 'column' | 'wall' | 'roof' | 'header' | 'office' | 'parapet' | 'hatch' | 'house' | 'bridge' | 'crane' | 'winch' | 'vent' | 'reel' | 'forecastle' | 'unseen' | 'logs' | 'hut' | 'tower' | 'trunk' | 'fire';

/** A solid box. `x`, `z` are its middle, `y` its underside; `w`, `h`, `d` its size along x, y and z. */
export interface Block { look: Look; hard: Hard; x: number; y: number; z: number; w: number; h: number; d: number; yaw?: number; /** People can stand on it. */ top?: boolean; /** Picks a colour. */ tone?: number }
/** A place to hide. The man crouches here and stands up to shoot; with `out`, he steps to the side instead. */
export interface Slot { x: number; z: number; out?: [number, number] }
/** Where someone is before the first shot. */
export interface Post { x: number; z: number; yaw?: number; /** Walks between here and there. */ to?: [number, number]; /** Uses this hostage as a shield once the shooting starts. */ shield?: number; /** One of the men who matter. */ role?: Role; /** The Broker: where he kneels down among the hostages. */ kneel?: [number, number] }

export interface Layout {
  id: MapId;
  /** Ground without anything on it, as drawn. */ floor: (x: number, z: number) => number;
  /** What the bare ground is made of. */ ground: (x: number, z: number) => Hard;
  /** Where a falling body comes to rest, if that differs from what is drawn. */ bed?: (x: number, z: number) => number;
  blocks: Block[]; slots: Slot[]; terrorists: Post[]; hostages: Post[];
  /** The radio the clerk smashes: where it stands, and the hiding place he does it from, which is kept free for him. */ clue?: { x: number; y: number; z: number; slot: number };
  /** Area people walk in: x from, z from, x to, z to. */ area: [number, number, number, number];
  /** Wren's perch: where the mission starts, and how far Wren can walk (x from, x to, z from, z to). */ start: [number, number]; limits: [number, number, number, number];
  /** Rounded obstacles on the perch: x, z, radius. */ perch: [number, number, number][];
}
/** Height of Wren's perch over the ground on every map without trucks. */
export const PERCH = 40;

export const box = (look: Look, hard: Hard, x: number, z: number, w: number, h: number, d: number, o: Partial<Block> = {}): Block => ({ look, hard, x, z, w, h, d, y: 0, ...o });
export const inside = (b: Block, x: number, z: number, m = 0) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw ?? 0), n = Math.sin(b.yaw ?? 0); return Math.abs(dx * c - dz * n) <= b.w / 2 + m && Math.abs(dx * n + dz * c) <= b.d / 2 + m; };
