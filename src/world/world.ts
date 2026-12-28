import { Group, Scene, type PerspectiveCamera, type WebGPURenderer } from 'three/webgpu';
import type { Assets } from '../core/assets.ts';
import { fogNode } from '../lighting/atmosphere.ts';
import { makeTerrainMaterial, TERRAIN_LAYERS } from '../materials/terrainMaterial.ts';
import { MAP_SCANS, loadScans } from '../materials/scans.ts';
import type { MapId } from '../maps/layout.ts';
import { MISSIONS } from '../maps/index.ts';
import { Site } from '../maps/site.ts';
import { PERCH } from '../maps/layout.ts';
import { setMood } from '../lighting/mood.ts';
import type { Sun } from '../lighting/sun.ts';
import { setGround } from './heightfield.ts';
import { makeNoiseTexture, Sky } from './sky.ts';
import { buildTerrain } from './terrain.ts';
import { buildMountains } from './mountains.ts';
import { Scatter, type Blocker } from './scatter.ts';
import type { Drums } from './drums.ts';
import { Jungle, ROOSTS } from './jungle.ts';
import { buildShip } from './ship.ts';
import { buildWarehouse } from './warehouse.ts';
import { Pebbles } from './pebbles.ts';
import { buildSite } from './site.ts';

export class World {
  readonly root = new Group();
  readonly noise = makeNoiseTexture();
  readonly sky: Sky;
  readonly scatter = new Scatter();
  readonly pebbles = new Pebbles(this.noise);
  /** Solid things, cover and paths, on a map without trucks. */ readonly site: Site | null;
  /** Fuel drums that burst, on a map without trucks. */ drums: Drums | null = null;
  /** River, plants and camp fire of the jungle. */ jungle: Jungle | null = null;
  /** Places for monkeys, on the map that has them. */ get roosts() { return this.map === 'jungle' ? ROOSTS : null; }
  /** Rounded obstacles Wren walks around. */ readonly blockers: Blocker[];
  /** Dust of this map, if not sand. */ readonly mood: ReturnType<typeof setMood>;

  constructor(readonly scene: Scene, private renderer: WebGPURenderer, readonly map: MapId, sun: Sun) {
    const layout = MISSIONS[map].layout; this.site = layout && new Site(layout); setGround(this.site); this.mood = setMood(map, sun);
    this.blockers = layout ? layout.perch.map(([x, z, r]) => ({ x, z, r, y: PERCH + 0.6 })) : this.scatter.blockers;
    this.sky = new Sky(renderer);
    scene.add(this.root, this.sky.mesh);
    (scene as any).fogNode = fogNode;
  }

  async build(assets: Assets) {
    if (this.map === 'jungle') {
      const jungle = (this.jungle = new Jungle(this.noise, await loadScans(assets, MAP_SCANS.jungle), this.site!)); await jungle.rocks(assets, this.noise); this.drums = jungle.drums; this.root.add(jungle.root); this.sky.capture(this.scene); return;
    }
    if (this.map !== 'desert') { const scans = await loadScans(assets, MAP_SCANS[this.map]); const { root, drums } = (this.map === 'ship' ? buildShip : buildWarehouse)(this.noise, scans, this.site!); this.drums = drums; this.root.add(root); this.sky.capture(this.scene); return; }
    const layers = await assets.textureArray(TERRAIN_LAYERS);
    this.root.add(buildTerrain(makeTerrainMaterial(layers, this.noise)), buildMountains());
    this.sky.capture(this.scene);
    await this.scatter.build(assets, this.renderer, this.noise, 1);
    this.root.add(this.scatter.root, this.pebbles.mesh, await buildSite(assets, this.noise));
  }

  update(camera: PerspectiveCamera, pixelScale: number) {
    this.jungle?.update(camera); if (this.site) return;
    this.scatter.update(camera, pixelScale);
    const scoped = camera.near > 10;
    this.pebbles.mesh.visible = !scoped;
    if (!scoped) this.pebbles.update(camera.position.x, camera.position.z);
  }
}
