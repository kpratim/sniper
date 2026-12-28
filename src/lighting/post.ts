import { BlendMode, MaterialBlending, Matrix4, RenderPipeline, UnsignedByteType, HalfFloatType, type PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { taau } from './TAAUNode.js';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { tsl, type N } from '../core/tsl.ts';
import { atmos } from './atmosphere.ts';
import { LATE, QUALITY, lower, sizing, type Quality } from './quality.ts';
import type { MapId } from '../maps/index.ts';

const { pass, mrt, output, velocity, uniform, uv, step, vec2, vec3, vec4, float, int, Fn, Loop, mix, smoothstep, clamp, max, min, dot, pow, length, If, texture: _t, interleavedGradientNoise, screenCoordinate, agxToneMapping, screenSize, sRGBTransferOETF, convertToTexture, fract, sin } = tsl;
void _t;

export class Post {
  readonly pipeline: RenderPipeline;
  readonly taa: any;
  private scene: any;
  /** How many times the picture was made smaller to keep up. */ step = 0;
  private sum = 0; private count = 0; private late = 0;
  readonly u = {
    exposure: uniform(0.8),
    blur: uniform(0.55), // shutter fraction
    scope: uniform(0), // 0 third person, 1 scope: optical vignette and edge fringing
    dof: uniform(0), // blur radius for the scope fly-in
    dofRadius: uniform(0.2), // sharp area around the eyepiece
    damage: uniform(0),
    fade: uniform(0),
    night: uniform(0), // night vision: 0 off, 1 on
    outline: uniform(0), // 1 draws the green line round hostages
    solid: uniform(0), // 1 hides the green line where something stands in front
    slack: uniform(0.1), // metres, see `open`
    near: uniform(0.12), far: uniform(14500), // lens of the scene, to turn depth into metres
    aspect: uniform(16 / 9),
  };

  /** `marks` holds plain white copies of the people to outline. */
  constructor(renderer: WebGPURenderer, scene: Scene, private camera: PerspectiveCamera, private q: Quality, private map: MapId, marks: Scene) {
    const cfg = QUALITY[q];
    const u = this.u;
    const scenePass: N = pass(scene, camera, { samples: 0 } as any);
    // three takes blend modes from this pass, not from a material's own outputs. Following the material lets smoke
    // and dust leave the motion vectors behind them alone, while opaque surfaces still replace them.
    scenePass.setMRT((mrt({ output, velocity }) as any).setBlendMode('velocity', new BlendMode(MaterialBlending)));
    this.scene = scenePass;
    const color = scenePass.getTextureNode('output');
    const vel = scenePass.getTextureNode('velocity');
    const depth = scenePass.getTextureNode('depth');
    void HalfFloatType;

    let lit: N = color;
    if (cfg.ao) {
      const gtao: N = ao(depth as any, null as any, camera);
      gtao.resolutionScale = 0.5;
      gtao.radius.value = 0.6;
      lit = convertToTexture(vec4(color.rgb.mul(mix(float(1), gtao.getTextureNode().r, 0.75)), color.a));
    }
    const resolved: N = taau(lit as any, depth as any, vel as any, camera);
    this.taa = resolved;
    resolved.depthThreshold = uniform(0.000025); resolved.edgeDepthDiff = uniform(0.00004); resolved.currentFrameWeight = 0.055; resolved.maxVelocityLength = 140;
    const tex = resolved.getTextureNode();
    const glow: N = bloom(tex, 0.055, 0.5, 1.7);
    glow.setResolutionScale(0.25);

    // Shapes to outline, drawn on their own so nothing hides them, at full canvas size and without the temporal jitter.
    const shapes: N = pass(marks, camera, { samples: 0, type: UnsignedByteType } as any), shape = shapes.getTextureNode(), shapeDepth = shapes.getTextureNode('depth'), draw = shapes.updateBefore.bind(shapes);
    shapes.updateBefore = (frame: any) => {
      if (!u.outline.value) return;
      const p = camera.projectionMatrix, had = this.unjittered.copy(p); if (resolved._viewOffsetEnabled) p.copy(resolved._originalProjectionMatrix);
      draw(frame); p.copy(had);
    };

    const final = Fn(() => {
      const st = uv().toVar();
      const c = st.sub(0.5).toVar();
      const r = length(c.mul(vec2(u.aspect, 1))).toVar();
      const v = vel.sample(st).xy.mul(vec2(0.5, -0.5)).mul(u.blur).toVar();
      const vl = length(v);
      v.mulAssign(min(float(1), float(0.06).div(max(vl, 1e-5))));
      const col = tex.sample(st).rgb.toVar();

      if (cfg.blur > 0) {
        const jitter = interleavedGradientNoise(screenCoordinate.xy).sub(0.5);
        If(vl.greaterThan(0.0008), () => {
          const sum = col.toVar();
          Loop({ start: int(0), end: int(cfg.blur), type: 'int', condition: '<' }, ({ i }: N) => {
            const t = float(i).add(0.5).add(jitter).div(cfg.blur).sub(0.5);
            sum.addAssign(tex.sample(st.add(v.mul(t))).rgb);
          });
          col.assign(sum.div(cfg.blur + 1));
        });
        If(u.dof.greaterThan(0.001), () => {
          // Close focus on the eyepiece: everything outside it falls out of focus.
          const rad = u.dof.mul(smoothstep(u.dofRadius, u.dofRadius.add(0.35), r)).mul(0.022).toVar();
          const sum = col.toVar();
          Loop({ start: int(0), end: int(20), type: 'int', condition: '<' }, ({ i }: N) => {
            const k = float(i).add(0.5), a = k.mul(2.39996).add(jitter.mul(6.28));
            const o = vec2(a.cos(), a.sin()).mul(k.div(20).sqrt()).mul(rad);
            sum.addAssign(min(tex.sample(st.add(o.mul(vec2(float(1).div(u.aspect), 1)))).rgb, vec3(6)));
          });
          col.assign(sum.div(21));
        });
      }
      // Scope glass: slight softness and colour split toward the rim.
      If(u.scope.greaterThan(0.01), () => {
        const e = smoothstep(0.45, 1.05, r).mul(u.scope).mul(0.0024);
        const a = tex.sample(st.add(c.mul(e))).rgb, b = tex.sample(st.sub(c.mul(e))).rgb;
        col.assign(mix(col, vec3(a.r, col.g, b.b), min(e.mul(4000), 1)));
      });
      col.addAssign(glow.rgb);

      // What the night vision tube will work with: light, and how purely red it is, so that the laser stays red.
      const seen = dot(col, vec3(0.3, 0.55, 0.15)).toVar(), red = clamp(col.r.sub(col.g.mul(7)).sub(0.02), 0, 1).toVar();

      // Grade: AgX, then warm highlights / cool shadows, contrast and saturation.
      col.mulAssign(vec3(1.0, 0.985, 0.955));
      const m = agxToneMapping(col, u.exposure).toVar();
      const g = sRGBTransferOETF(clamp(m, 0, 1)).toVar();
      const l = dot(g, vec3(0.2126, 0.7152, 0.0722)).toVar();
      g.assign(mix(vec3(l), g, 1.14));
      g.assign(mix(g, g.mul(g).mul(vec3(3).sub(g.mul(2))), u.scope.mul(0.2).add(0.46)));
      g.addAssign(vec3(0.02, 0.006, -0.016).mul(smoothstep(0.25, 0.8, l)).add(vec3(-0.004, 0.0, 0.012).mul(smoothstep(0.4, 0, l))));
      const vig = mix(smoothstep(0.55, 1.35, r).mul(0.42), smoothstep(0.62, 1.04, r).mul(0.72), u.scope);
      g.mulAssign(float(1).sub(vig));
      g.assign(mix(g, vec3(l.mul(0.6), l.mul(0.18), l.mul(0.14)), u.damage.mul(smoothstep(0.25, 1.0, r))));
      // Night vision: gain that flattens out in bright light, a green screen, grain, and the round edge of the tube.
      If(u.night.greaterThan(0.001), () => {
        const tick = atmos.uTime.mul(24).floor(), hash = (p: N) => fract(sin(dot(p, vec2(12.9898, 78.233)).add(tick.mul(3.17))).mul(43758.5453)), cell = screenCoordinate.xy.div(max(float(1), screenSize.y.div(720))).floor();
        const lift = float(1).sub(seen.mul(19).negate().exp()).pow(1.05).toVar(), grain = hash(cell).sub(0.5).mul(mix(float(0.13), float(0.04), lift)).add(step(0.9985, hash(cell.add(31))).mul(0.22));
        const lines = sin(screenCoordinate.y.mul(3.14159).mul(float(720).div(screenSize.y))).mul(0.018), k = clamp(lift.mul(0.74).add(grain).add(lines).add(0.035), 0, 1).toVar();
        const tube = mix(mix(vec3(0.0, 0.035, 0.012), vec3(0.13, 0.62, 0.2), smoothstep(0, 0.62, k)), vec3(0.62, 0.95, 0.6), smoothstep(0.55, 0.95, k)).toVar(); tube.assign(mix(tube, vec3(1, 0.1, 0.06), smoothstep(0.05, 0.4, red)));
        tube.mulAssign(smoothstep(mix(float(1.02), float(1.1), u.scope), mix(float(0.62), float(0.72), u.scope), r)); const spark = u.night.mul(u.night.oneMinus()).mul(4); g.assign(mix(g, tube, smoothstep(0, 0.35, u.night)).add(vec3(0.25, 0.8, 0.35).mul(spark).mul(0.55)));
      });
      // Green line round hostages: after the grade, so shade, sun and smoke never change its colour. Two pixels wide at 1080 lines and below.
      If(u.outline.greaterThan(0.5), () => {
        const px = max(float(1), screenSize.y.div(1080)).mul(2).div(screenSize), line = float(0).toVar();
        const metres = (d: N) => u.near.mul(u.far).div(u.far.sub(u.far.sub(u.near).mul(d)));
        /** Whether nothing is in front of the person here: the scene ends where the person does, give or take 5 cm and a pixel. */
        const open = (at: N) => shape.sample(at).r.mul(step(metres(shapeDepth.sample(at).r).sub(metres(depth.sample(at).r)), u.slack));
        const trace = (at: (p: N) => N) => {
          const near = float(0).toVar();
          for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; near.assign(max(near, at(st.add(px.mul(vec2(Math.cos(a), Math.sin(a))))))); }
          return near.mul(float(1).sub(at(st)));
        };
        line.assign(trace((p) => shape.sample(p).r));
        // Depth is read only where there is a line, so the rest of the picture costs nothing extra.
        If(u.solid.greaterThan(0.5).and(line.greaterThan(0.01)), () => { line.assign(trace(open)); });
        // In the green picture the line is brighter, and stands in a dark band of its own.
        If(u.night.greaterThan(0.001), () => { const wide = float(0).toVar(); for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; wide.assign(max(wide, shape.sample(st.add(px.mul(2.6).mul(vec2(Math.cos(a), Math.sin(a))))).r)); } g.mulAssign(wide.mul(float(1).sub(shape.sample(st).r)).mul(u.solid.oneMinus()).mul(0.92).oneMinus()); });
        g.assign(mix(g, mix(vec3(0.16, 1, 0.38), vec3(0.45, 1, 0.55), u.night), line));
      });
      g.addAssign(interleavedGradientNoise(screenCoordinate.xy.add(17)).sub(0.5).mul(0.012));
      return vec4(clamp(g.mul(float(1).sub(u.fade)), 0, 1), 1);
    });
    this.pipeline = new RenderPipeline(renderer, final());
    this.pipeline.outputColorTransform = false;
    (this as any).nodes = { tex, color, glow, full: this.pipeline.outputNode };
    void pow;
  }

  private unjittered = new Matrix4();
  outline(on: boolean) { this.u.outline.value = on ? 1 : 0; }

  /** Depth tests in the temporal filter are fractions of the far plane; keep them near 0.35 m on foot. */
  lens(scoped: boolean) { const d = scoped ? 0.0006 : 0.000025; this.taa.depthThreshold.value = d; this.taa.edgeDepthDiff.value = d * 1.5; }

  /** Sets the drawn size for the screen the window is on. Returns canvas pixels per window pixel. */
  fit(screenRatio: number): number { const s = sizing(this.q, this.map, screenRatio, this.step); this.scene.setResolutionScale(s.scale); return s.ratio; }

  /** Makes the picture smaller when frames stay late for a few seconds. It never grows again, so it cannot flicker. Returns true when `fit` must run again. */
  adapt(ms: number, screenRatio: number): boolean {
    if (ms > 200) return false;
    this.sum += ms;
    if (++this.count < 90) return false;
    const mean = this.sum / this.count; this.sum = this.count = 0;
    this.late = mean > LATE ? this.late + 1 : 0;
    if (this.late < 2) return false;
    this.late = 0; const next = lower(this.q, this.map, screenRatio, this.step);
    if (next === null) return false;
    this.step = next; return true;
  }

  render() {
    this.u.near.value = this.camera.near; this.u.far.value = this.camera.far;
    // Width of a pixel 620 m away, where everyone is, in a picture 1080 lines high.
    this.u.slack.value = 0.05 + (1240 * Math.tan((this.camera.fov * Math.PI) / 360)) / 1080;
    this.pipeline.render();
  }
}
