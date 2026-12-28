// All lamps of the camp as a single light. A point light for each would cost every pixel of the picture its share nine times over;
// here each pixel adds up how strongly the lamps reach it, and is then lit once, from the direction most of that comes from.
import { PointLight, PointLightNode, Vector4 } from 'three/webgpu';
import { tsl } from '../core/tsl.ts';

export class LampLight extends PointLight {
  /** Position and strength of each. Strength 0 is a lamp that is out. */ readonly spots: Vector4[] = [];
  constructor(color: number, /** Metres after which nothing is left. */ readonly reach: number) { super(color, 1, reach, 2); }
}
class LampLightNode extends (PointLightNode as any) {
  static get type() { return 'LampLightNode'; }
  setupDirect() {
    const { vec3, vec4, float, uniform, renderGroup, positionWorld, cameraViewMatrix } = tsl, light = (this as any).light as LampLight;
    let way = vec3(0), weight = float(1e-6), sum = float(0);
    for (const s of light.spots) {
      const l = uniform(s).setGroup(renderGroup), d = l.xyz.sub(positionWorld).toVar(), d2 = d.dot(d).toVar(), k = d2.div(light.reach ** 2), edge = k.mul(k).oneMinus().max(0), a = l.w.mul(edge).mul(edge).div(d2.add(0.05)).toVar(), w = a.mul(a);
      way = way.add(d.mul(w)); weight = weight.add(w); sum = sum.add(a);
    }
    return { lightDirection: cameraViewMatrix.mul(vec4(way.div(weight).add(vec3(0, 1e-4, 0)), 0)).xyz.normalize(), lightColor: (this as any).colorNode.mul(sum) };
  }
}
(LampLight as any).registerNode(LampLightNode);
