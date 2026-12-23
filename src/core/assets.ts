import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CHARACTERS } from './roster';

export interface CharacterAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  baseScale: number;
  yOffset: number;
}

export type PropKey =
  | 'city-bus'
  | 'taxi'
  | 'delivery-van'
  | 'compact-car'
  | 'palm-tree'
  | 'baobab-tree'
  | 'bush'
  | 'night-market-stall'
  | 'skewer-grill-stall'
  | 'street-light'
  | 'park-bench'
  | 'soccer-ball'
  | 'goal-net'
  | 'spinning-coin'
  | 'star-pickup'
  | 'chili-pepper'
  | 'coconut'
  | 'corn-cob'
  | 'fruit-basket'
  | 'cooking-pot'
  | 'fried-chicken'
  | 'bongo-drums'
  | 'mixing-desk'
  | 'rotating-sweeper-bar'
  | 'bumper-bouncer'
  | 'goal-finish-arch'
  | 'beach-ball'
  | 'bowling-pin'
  | 'loot-bag'
  | 'mystery-item-box'
  | 'firework-rocket'
  | 'wedding-cake'
  | 'paper-lantern';

class AssetManager {
  private loader = new GLTFLoader();
  private charCache = new Map<string, CharacterAsset>();
  private propCache = new Map<PropKey, THREE.Group>();
  private inflightProps = new Map<PropKey, Promise<THREE.Group>>();

  private polishMaterials(root: THREE.Object3D, castShadow = true) {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'roughness' in m) {
            const std = m as THREE.MeshStandardMaterial;
            std.roughness = Math.min(std.roughness, 0.72);
            std.envMapIntensity = 1.1;
          }
        }
      }
    });
  }

  public async preloadCore(onProgress: (ratio: number, label: string) => void): Promise<void> {
    const coreProps: PropKey[] = [
      'palm-tree',
      'baobab-tree',
      'bush',
      'night-market-stall',
      'skewer-grill-stall',
      'city-bus',
      'park-bench',
      'street-light',
    ];

    const total = CHARACTERS.length + coreProps.length;
    let done = 0;

    const bump = (label: string) => {
      done++;
      onProgress(done / total, label);
    };

    await Promise.all([
      ...CHARACTERS.map(async (c) => {
        await this.loadCharacter(c.id, c.model);
        bump(`Bringing in ${c.name}…`);
      }),
      ...coreProps.map(async (p) => {
        await this.loadProp(p);
        bump('Setting up Lagos Courtyard…');
      }),
    ]);
  }

  public async preloadProps(keys: PropKey[]): Promise<void> {
    await Promise.all(keys.map((k) => this.loadProp(k)));
  }

  private async loadCharacter(id: string, url: string): Promise<CharacterAsset> {
    const existing = this.charCache.get(id);
    if (existing) return existing;

    const gltf: GLTF = await this.loader.loadAsync(url);
    this.polishMaterials(gltf.scene, true);

    gltf.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const targetH = 1.65;
    const baseScale = size.y > 0.01 ? targetH / size.y : 1;
    const yOffset = -box.min.y * baseScale;

    const asset: CharacterAsset = {
      scene: gltf.scene,
      animations: gltf.animations,
      baseScale,
      yOffset,
    };
    this.charCache.set(id, asset);
    return asset;
  }

  public cloneCharacter(id: string): {
    wrapper: THREE.Group;
    model: THREE.Object3D;
    animations: THREE.AnimationClip[];
  } {
    const asset = this.charCache.get(id) ?? this.charCache.values().next().value!;
    const model = SkeletonUtils.clone(asset.scene);
    model.scale.setScalar(asset.baseScale);
    model.position.y = asset.yOffset;
    this.polishMaterials(model, true);

    const wrapper = new THREE.Group();
    wrapper.add(model);
    return { wrapper, model, animations: asset.animations };
  }

  public async loadProp(key: PropKey): Promise<THREE.Group> {
    const cached = this.propCache.get(key);
    if (cached) return cached;

    const pending = this.inflightProps.get(key);
    if (pending) return pending;

    const promise = this.loader
      .loadAsync(`/models/props/${key}.glb`)
      .then((gltf) => {
        this.polishMaterials(gltf.scene, true);
        this.propCache.set(key, gltf.scene);
        this.inflightProps.delete(key);
        return gltf.scene;
      });
    this.inflightProps.set(key, promise);
    return promise;
  }

  public cloneProp(
    key: PropKey,
    targetHeight?: number,
    options?: { tint?: number; castShadow?: boolean }
  ): THREE.Group {
    const source = this.propCache.get(key);
    const group = new THREE.Group();
    if (!source) return group;

    const clone = source.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = targetHeight && size.y > 0.0001 ? targetHeight / size.y : 1;
    clone.scale.setScalar(scale);
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = options?.castShadow ?? true;
        mesh.receiveShadow = true;
        if (options?.tint !== undefined && mesh.material) {
          const cloneMat = (m: THREE.Material) => {
            const c = m.clone();
            if ('color' in c) {
              (c as THREE.MeshStandardMaterial).color.lerp(new THREE.Color(options.tint), 0.55);
            }
            return c;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(cloneMat)
            : cloneMat(mesh.material);
        }
      }
    });

    group.add(clone);
    return group;
  }
}

export const assets = new AssetManager();
