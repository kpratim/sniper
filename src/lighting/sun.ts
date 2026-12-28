import { DirectionalLight, Scene } from 'three/webgpu';
import { CSMShadowNode } from 'three/examples/jsm/csm/CSMShadowNode.js';
import { atmos, setSun } from './atmosphere.ts';

/** Key light with cascades re-split for the scope, so shadows at 600 m stay sharp. */
export class Sun {
  readonly light = new DirectionalLight(0xffffff, 1);
  private csm: any;
  private scoped = false;

  constructor(scene: Scene, mapSize: number) {
    const l = this.light;
    l.castShadow = true;
    l.shadow.mapSize.set(mapSize, mapSize);
    l.shadow.camera.near = 1;
    l.shadow.camera.far = 1600;
    l.shadow.bias = -0.0002;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = 1.6;
    this.csm = new CSMShadowNode(l, {
      cascades: 3, maxFar: 420, mode: 'custom', lightMargin: 420,
      customSplitsCallback: (_n: number, _near: number, far: number, out: number[]) => {
        if (this.scoped) out.push(545 / far, 690 / far, 1);
        else out.push(13 / far, 75 / far, 1);
      },
    } as any);
    (l.shadow as any).shadowNode = this.csm;
    scene.add(l, l.target);
    this.set(15, 24);
  }

  set(elevation: number, azimuth: number) {
    setSun(elevation, azimuth);
    this.light.position.copy(atmos.sunDir).multiplyScalar(100);
    this.light.target.position.set(0, 0, 0);
  }

  private tick = 0;
  /** Redraws the busiest cascade every frame and the other two in turn. Call once per frame. */
  stagger() {
    const lights = this.csm.lights; if (!lights?.length || this.csm.mainFrustum === null) return;
    const main = this.scoped ? 1 : 0, other = [0, 1, 2].filter((i) => i !== main), all = this.fresh > 0;
    this.tick++; this.fresh--;
    lights.forEach((l: any, i: number) => { l.shadow.autoUpdate = all || i === main || i === other[this.tick % 2]; });
  }
  private fresh = 3;

  /** Call after camera near/fov changes. */
  refit(scoped: boolean) {
    if (scoped !== this.scoped) this.fresh = 2;
    this.scoped = scoped;
    this.csm.maxFar = scoped ? 1100 : 420;
    // The node initialises itself on first render; until then there is nothing to refit.
    if (this.csm.mainFrustum === null) return;
    this.csm.updateFrustums();
    // three splits the frustum by fraction of `far` but picks a cascade by fraction of `near..far`. The two agree
    // only while near is tiny; with the scope's 250 m near plane they do not, so restate the ranges for the shader.
    const { camera, breaks, _cascades: ranges } = this.csm, far = Math.min(camera.far, this.csm.maxFar);
    const f = (b: number) => Math.max(0, (b * far - camera.near) / (far - camera.near));
    breaks.forEach((b: number, i: number) => ranges[i].set(i ? f(breaks[i - 1]) : 0, f(b)));
  }
}
