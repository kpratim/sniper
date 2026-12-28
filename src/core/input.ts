export type Action = 'fire' | 'scope' | 'prone' | 'reload' | 'goggles' | 'pause';

/** Keyboard and mouse. Uses pointer lock where the browser allows it and plain mouse movement where it does not. */
export class Input {
  readonly keys = new Set<string>();
  dx = 0; dy = 0; wheel = 0;
  scopeHeld = false;
  enabled = false;
  locked = false;
  onAction: (a: Action, down: boolean) => void = () => {};
  /** Pointer lock was lost, for example through Esc. */
  onUnlock: () => void = () => {};
  private mac = /Mac/.test(navigator.platform);

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      // Ctrl+W closes the tab outside macOS, so Ctrl only means prone there.
      if (e.code === 'KeyC' || (this.mac && e.code === 'ControlLeft')) this.onAction('prone', true);
      if (e.code === 'KeyR') this.onAction('reload', true);
      if (e.code === 'KeyN') this.onAction('goggles', true);
      if (e.code === 'Escape' || e.code === 'KeyP') this.onAction('pause', true);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.release(); if (this.enabled) this.onUnlock(); });
    addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault(); });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!document.pointerLockElement) this.lock();
      if (e.button === 0) this.onAction('fire', true);
      if (e.button === 2) this.onAction('scope', true);
    });
    addEventListener('mouseup', (e) => { if (this.enabled && e.button === 2) this.onAction('scope', false); });
    addEventListener('mousemove', (e) => { if (this.enabled) { this.dx += e.movementX; this.dy += e.movementY; } });
    el.addEventListener('wheel', (e) => { if (this.enabled) { e.preventDefault(); this.wheel += Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 40); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => { const had = this.locked; this.locked = !!document.pointerLockElement; if (had && !this.locked && this.enabled) this.onUnlock(); });
  }
  lock() { try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* embedded page without pointer lock */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  release() { this.keys.clear(); this.dx = this.dy = this.wheel = 0; }
  down(...c: string[]) { return c.some((k) => this.keys.has(k)); }
  take() { const r = { dx: this.dx, dy: this.dy, wheel: this.wheel }; this.dx = this.dy = this.wheel = 0; return r; }
}
