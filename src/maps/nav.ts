// Paths round obstacles on a fine grid. Pure.
export interface P2 { x: number; z: number }
const CELL = 0.4;

export class Nav {
  readonly nx: number; readonly nz: number;
  private h: Float32Array; private open: Uint8Array; /** Cells that can reach each other share a number. */ private part: Int32Array;

  /** `height` is the ground people stand on, `free` says whether there is room for someone at that height. */
  constructor(private x0: number, private z0: number, x1: number, z1: number, height: (x: number, z: number) => number, free: (x: number, z: number, h: number) => boolean) {
    const nx = (this.nx = Math.ceil((x1 - x0) / CELL)), nz = (this.nz = Math.ceil((z1 - z0) / CELL)), n = nx * nz; this.h = new Float32Array(n); this.open = new Uint8Array(n); this.part = new Int32Array(n).fill(-1);
    for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) {
      const x = this.x(k), z = this.z(j), h = (this.h[i] = height(x, z));
      this.open[i] = free(x, z, h) && [[-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]].every(([a, b]) => Math.abs(height(x + a, z + b) - h) < 0.3) ? 1 : 0;
    }
    let id = 0; const stack: number[] = [];
    for (let i = 0; i < n; i++) if (this.open[i] && this.part[i] < 0) { this.part[i] = id; stack.push(i); while (stack.length) this.around(stack.pop()!, (b) => { if (this.part[b] < 0) { this.part[b] = id; stack.push(b); } }); id++; }
  }
  private x(k: number) { return this.x0 + (k + 0.5) * CELL; }
  private z(j: number) { return this.z0 + (j + 0.5) * CELL; }
  private around(a: number, visit: (b: number, cost: number) => void) {
    const { nx, nz } = this, k = a % nx, j = (a / nx) | 0, ok = (kk: number, jj: number) => kk >= 0 && jj >= 0 && kk < nx && jj < nz && this.open[jj * nx + kk] === 1 && Math.abs(this.h[jj * nx + kk] - this.h[a]) < 0.35;
    for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) if ((dj || dk) && ok(k + dk, j + dj) && (!dj || !dk || (ok(k + dk, j) && ok(k, j + dj)))) visit((j + dj) * nx + k + dk, dj && dk ? 1.414 : 1);
  }
  /** Nearest open cell, no more than 2 m away. `h` keeps to one level. */
  private cell(p: P2, h?: number): number {
    const k = Math.floor((p.x - this.x0) / CELL), j = Math.floor((p.z - this.z0) / CELL); let best = -1, top = 25;
    for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { const kk = k + a, jj = j + b; if (kk < 0 || jj < 0 || kk >= this.nx || jj >= this.nz) continue; const i = jj * this.nx + kk; if (!this.open[i] || (h !== undefined && Math.abs(this.h[i] - h) > 0.35)) continue; const d = a * a + b * b; if (d < top) { top = d; best = i; } }
    return best;
  }
  joined(a: P2, b: P2, ha?: number, hb?: number) { const i = this.cell(a, ha), k = this.cell(b, hb); return i >= 0 && k >= 0 && this.part[i] === this.part[k]; }
  private straight(a: P2, b: P2) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.2);
    for (let i = 1; i < n; i++) { const k = Math.floor((a.x + ((b.x - a.x) * i) / n - this.x0) / CELL), j = Math.floor((a.z + ((b.z - a.z) * i) / n - this.z0) / CELL); if (!this.open[j * this.nx + k]) return false; }
    return true;
  }

  /** Corner points from `a` to `b`, ending exactly at `b`; null when there is no way. */
  path(a: P2, b: P2, ha?: number, hb?: number): P2[] | null {
    const s = this.cell(a, ha), g = this.cell(b, hb); if (s < 0 || g < 0 || this.part[s] !== this.part[g]) return null;
    const cost = new Map<number, number>([[s, 0]]), from = new Map<number, number>(), heap: [number, number][] = [], gk = g % this.nx, gj = (g / this.nx) | 0, left = (i: number) => Math.hypot((i % this.nx) - gk, ((i / this.nx) | 0) - gj);
    const push = (f: number, i: number) => { heap.push([f, i]); let c = heap.length - 1; while (c && heap[(c - 1) >> 1][0] > heap[c][0]) { const p = (c - 1) >> 1; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const r = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let c = 0; for (;;) { let m = c; for (const q of [2 * c + 1, 2 * c + 2]) if (q < heap.length && heap[q][0] < heap[m][0]) m = q; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return r[1]; };
    push(left(s), s); const done = new Set<number>();
    while (heap.length) { const i = pop(); if (i === g) break; if (done.has(i)) continue; done.add(i); const c = cost.get(i)!; this.around(i, (n, w) => { const t = c + w; if (t < (cost.get(n) ?? Infinity)) { cost.set(n, t); from.set(n, i); push(t + left(n), n); } }); }
    const way: P2[] = []; for (let i: number | undefined = g; i !== undefined && i !== s; i = from.get(i)) way.unshift({ x: this.x(i % this.nx), z: this.z((i / this.nx) | 0) });
    // Pull the string tight: keep only the corners.
    const out: P2[] = []; let at: P2 = { x: this.x(s % this.nx), z: this.z((s / this.nx) | 0) };
    for (let i = 0; i < way.length; i++) if (i === way.length - 1 || !this.straight(at, way[i + 1])) { out.push(way[i]); at = way[i]; }
    if (out.length) out.pop(); out.push({ x: b.x, z: b.z }); return out;
  }
}
