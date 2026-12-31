import { Group, Mesh, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CATALOG } from '../arsenal/catalog';
import FACTS from '../arsenal/guns.gen.json';
import type { Action, V3 } from '../arsenal/gunFacts';

/**
 * The baked first-person guns (public/guns/<key>.glb, made in Blender by scripts/guns),
 * fetched when first needed rather than at startup: the game asks for the guns you
 * start with straight away and the rest in the background once a match is running,
 * and the service worker keeps them for offline play.
 */
export interface GunAsset {
  id: number;
  /** one geometry per part (GUN_PARTS) */
  parts: Map<string, { geometry: BufferGeometry; position: V3; scale: V3 }>;
  sightY: number;
  muzzle: V3;
  port: V3;
  action: Action;
  pivot: V3;
  /** how the left hand holds it: cupped under a handguard (when not set) or closed round a foregrip */
  hold?: 'wrap';
  points: Record<string, number[]>;
}

/**
 * Everything a gun can be made of: its solid parts (cover and belt on the machine gun, the revolver's
 * rounds and a cocking handle are the rare ones), the marks on its skin and the glass in its sight.
 */
export const GUN_PARTS = ['body', 'mag', 'action', 'cover', 'belt', 'rounds', 'handle', 'decal', 'lens'] as const;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const base = (import.meta as any).env?.BASE_URL ?? '/';

class GunLibrary {
  private readonly ready = new Map<number, GunAsset>();
  private readonly pending = new Map<number, Promise<GunAsset>>();
  private prefetching = false;

  /** a gun that is in, or undefined (tests) */
  get(id: number): GunAsset | undefined { return this.ready.get(id); }

  load(id: number): Promise<GunAsset> {
    const have = this.ready.get(id);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(id);
    if (p) return p;
    const spec = CATALOG[id];
    if (!spec) return Promise.reject(new Error('no gun ' + id));
    p = loader.loadAsync(`${base}guns/${spec.key}.glb`).then((gltf) => {
      const parts = new Map<string, { geometry: BufferGeometry; position: V3; scale: V3 }>();
      gltf.scene.updateMatrixWorld(true);
      // one named node per part; the file is quantized, so the mesh under it carries an offset and a scale
      for (const node of gltf.scene.children) node.traverse((o: Object3D) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry;
        for (const [from, to] of [['color', 'aData'], ['uv', 'aSheet']]) {
          const a = g.getAttribute(from);
          if (a) { g.setAttribute(to, a); g.deleteAttribute(from); }
        }
        (mesh.material as Material).dispose();
        const p = new Vector3().setFromMatrixPosition(mesh.matrixWorld), k = new Vector3().setFromMatrixScale(mesh.matrixWorld);
        parts.set(node.name, { geometry: g, position: [p.x, p.y, p.z], scale: [k.x, k.y, k.z] });
      });
      const facts = (FACTS as unknown as Record<string, Omit<GunAsset, 'id' | 'parts'>>)[spec.key];
      const asset: GunAsset = { ...facts, id, parts };
      this.ready.set(id, asset);
      this.pending.delete(id);
      return asset;
    });
    p.catch(() => this.pending.delete(id));
    this.pending.set(id, p);
    return p;
  }

  /** Fetches every gun not yet loaded, one at a time, so it never competes with the game for long. */
  prefetchAll(): void {
    if (this.prefetching) return;
    this.prefetching = true;
    const next = (i: number): void => {
      if (i >= CATALOG.length) return;
      if (this.ready.has(i)) { next(i + 1); return; }
      this.load(i).catch(() => undefined).finally(() => setTimeout(() => next(i + 1), 250));
    };
    next(0);
  }
}

export const gunLibrary = new GunLibrary();

/** A mesh for one part, placed as the file placed it (quantized parts carry their own offset and scale). */
export function partMesh(part: { geometry: BufferGeometry; position: V3; scale: V3 }, mat: Material): { holder: Group; mesh: Mesh } {
  const holder = new Group();
  const mesh = new Mesh(part.geometry, mat);
  mesh.position.set(...part.position);
  mesh.scale.set(...part.scale);
  mesh.frustumCulled = false;
  holder.add(mesh);
  return { holder, mesh };
}
