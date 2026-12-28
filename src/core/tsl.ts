// TSL's published types lag behind its runtime API, so shader code uses this untyped view of it.
import * as TSL from 'three/tsl';
export const tsl = TSL as any;
export type N = any;
