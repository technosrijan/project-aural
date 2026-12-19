import { Group, Mesh, type BufferGeometry, type Material, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CATALOG } from '../arsenal/catalog';
import type { Action } from '../arsenal/models/types';
import type { V3 } from '../arsenal/kit';

/**
 * The baked first-person guns (public/guns/<key>.glb, made by scripts/bakeGuns.ts),
 * fetched when first needed rather than at startup: the game asks for the guns you
 * start with straight away and the rest in the background once a match is running,
 * and the service worker keeps them for offline play.
 */
export interface GunAsset {
  id: number;
  /** one geometry per moving part: body, rhand, lhand, mag, action */
  parts: Map<string, { geometry: BufferGeometry; position: V3; scale: V3 }>;
  sightY: number;
  muzzle: V3;
  port: V3;
  action: Action;
  pivot: V3;
  grab?: V3;
  points: Record<string, number[]>;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const base = (import.meta as any).env?.BASE_URL ?? '/';

class GunLibrary {
  private readonly ready = new Map<number, GunAsset>();
  private readonly pending = new Map<number, Promise<GunAsset>>();
  private prefetching = false;

  get(id: number): GunAsset | undefined { return this.ready.get(id); }

  load(id: number): Promise<GunAsset> {
    const have = this.ready.get(id);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(id);
    if (p) return p;
    const spec = CATALOG[id];
    if (!spec) return Promise.reject(new Error('no gun ' + id));
    p = loader.loadAsync(`${base}guns/${spec.key}.glb`).then((gltf) => {
      const ex = gltf.scene.userData as Omit<GunAsset, 'id' | 'parts'>;
      const parts = new Map<string, { geometry: BufferGeometry; position: V3; scale: V3 }>();
      gltf.scene.traverse((o: Object3D) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry;
        // glTF custom attributes come in lower case with their underscore
        const slot = g.getAttribute('_slot'), detail = g.getAttribute('_detail');
        if (slot) { g.setAttribute('aSlot', slot); g.deleteAttribute('_slot'); }
        if (detail) { g.setAttribute('aDetail', detail); g.deleteAttribute('_detail'); }
        (mesh.material as Material).dispose();
        parts.set(mesh.name || o.name, {
          geometry: g,
          position: [mesh.position.x, mesh.position.y, mesh.position.z],
          scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z],
        });
      });
      const asset: GunAsset = { ...ex, id, parts };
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
