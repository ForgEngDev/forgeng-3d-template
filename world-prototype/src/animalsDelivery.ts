import type { InstancedMesh, Scene } from "forgeng";
import type { V3, World, XZ } from "./contracts.ts";
import { retryAsset } from "./assetRetry.ts";
import { random, seedOf } from "./math.ts";
import type { Terrain } from "./terrain.ts";

export const ANIMALS_API_RELEASE = "2.0.0";
export const ANIMALS_API_PATH = `animals-api/${ANIMALS_API_RELEASE}/`;

type AnimalKind = "wolf" | "fox" | "deer" | "bear" | "hare";
type AnimalAnimationState = "idle" | "walk" | "run" | "danger";

interface BakedAnimFrame {
  positions: Float32Array;
  normals: Float32Array;
}

interface BakedAnimClip {
  duration: number;
  frames: readonly BakedAnimFrame[];
}

interface LoadedAnimatedAnimal {
  kind: AnimalKind;
  vertexCount: number;
  triangleCount: number;
  uvs: Float32Array;
  indices: Uint32Array;
  clips: Record<AnimalAnimationState, BakedAnimClip>;
  albedoUrl: string;
}

interface AnimalsApiModule {
  API_VERSION: string;
  loadAnimatedAnimal(kind: AnimalKind, lod?: "lod0" | "lod1" | "lod2"): Promise<LoadedAnimatedAnimal>;
  writeLoopedAnimatedVertices(out: Float32Array, clip: BakedAnimClip, timeSec: number, uvs: Float32Array): void;
  getAnimalAppearance(kind: AnimalKind, seed: number): {
    kind: AnimalKind;
    seed: number;
    coat: { id: string; label: string; primary: [number, number, number] };
    scale: number;
    phaseOffset: number;
  };
}

interface RoamingAnimal {
  kind: AnimalKind;
  mesh: InstancedMesh;
  asset: LoadedAnimatedAnimal;
  vertices: Float32Array;
  home: XZ;
  roamRadius: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  scale: number;
  state: AnimalAnimationState;
  stateTimer: number;
  animTime: number;
  walkSpeed: number;
  runSpeed: number;
  lastUploadedFrame: number;
}

export interface WildlifeController {
  update(
    now: number,
    dt: number,
    eye: V3,
    outside: (x: number, y: number, z: number, radius: number) => boolean,
  ): void;
  destroy(): void;
}

const SPECIES_SPEEDS: Record<AnimalKind, { walk: number; run: number; roam: number }> = {
  wolf: { walk: 1.55, run: 5.2, roam: 42 },
  fox:  { walk: 1.35, run: 4.4, roam: 34 },
  deer: { walk: 1.45, run: 5.6, roam: 48 },
  bear: { walk: 1.10, run: 3.8, roam: 36 },
  hare: { walk: 1.15, run: 3.6, roam: 22 },
};

function composeAnimalMatrix(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  scale: number,
  out: Float32Array,
): void {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Animals face +X in local space; yaw rotates around +Y, pitch tilts nose up/down along terrain slope
  out[0] = cy * cp * scale;
  out[1] = sp * scale;
  out[2] = -sy * cp * scale;
  out[3] = 0;

  out[4] = -cy * sp * scale;
  out[5] = cp * scale;
  out[6] = sy * sp * scale;
  out[7] = 0;

  out[8] = sy * scale;
  out[9] = 0;
  out[10] = cy * scale;
  out[11] = 0;

  out[12] = x;
  out[13] = y;
  out[14] = z;
  out[15] = 1;
}

function collectForestAnchors(world: World, terrain: Terrain): XZ[] {
  const anchors: XZ[] = [];
  // 1. Mountain forest trails (dense woodland hillside)
  for (const trail of world.region?.trails ?? []) {
    if (trail.length < 4) continue;
    for (const frac of [0.22, 0.45, 0.68, 0.85]) {
      const idx = Math.min(trail.length - 1, Math.floor(trail.length * frac));
      const p = trail[idx];
      if (terrain.surface(p[0], p[2]) > terrain.waterLevel(p[0], p[2]) + 2.5) {
        anchors.push([p[0], p[2]]);
      }
    }
  }
  // 2. Meadow / woodland glade if present
  const glade = world.region?.meadow;
  if (glade && terrain.surface(glade[0], glade[2]) > terrain.waterLevel(glade[0], glade[2]) + 2) {
    anchors.push([glade[0], glade[2]]);
  }
  // 3. Wooded meadows of Cape Central Park (rabbits & foxes near the forest park edge!)
  const park = world.region?.capeCentralPark;
  if (park) {
    for (const m of park.meadows) {
      anchors.push([m.center[0], m.center[1]]);
    }
  }
  if (anchors.length === 0) {
    anchors.push([260, 0], [320, 60], [380, -45]);
  }
  return anchors;
}

export async function createForestWildlife(
  scene: Scene,
  world: World,
  terrain: Terrain,
  isCurrent: () => boolean,
): Promise<WildlifeController | undefined> {
  const moduleUrl =
    import.meta.env.VITE_ANIMALS_MODULE_URL ||
    new URL(import.meta.env.BASE_URL + ANIMALS_API_PATH + "animals.esm.js", document.baseURI).href;

  const api = (await retryAsset(() => import(/* @vite-ignore */ moduleUrl))) as AnimalsApiModule;
  if (!isCurrent()) return undefined;
  if (api.API_VERSION !== ANIMALS_API_RELEASE) {
    throw new Error(`Unsupported Animals Delivery API version ${api.API_VERSION}`);
  }

  const kinds: readonly AnimalKind[] = ["wolf", "fox", "deer", "bear", "hare"];
  // Use polished smooth LOD1 (~890-1622 tris) for wildlife packs/herds so 20+ animals stay ultra-fast
  const assets = new Map<AnimalKind, LoadedAnimatedAnimal>();
  await Promise.all(
    kinds.map(async (kind) => {
      const loaded = await retryAsset(() => api.loadAnimatedAnimal(kind, "lod1"));
      assets.set(kind, loaded);
    }),
  );
  if (!isCurrent()) return undefined;

  const engine = scene.getEngine();
  const device = engine.getDevice();
  const textureManager = (
    engine as unknown as {
      textureManager: {
        load(url: string, options: { srgb: boolean; generateMipmaps: boolean }): Promise<{ view: GPUTextureView }>;
      };
    }
  ).textureManager;
  const sampler = device.createSampler({
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    magFilter: "nearest",
    minFilter: "nearest",
  });

  const texViews = new Map<AnimalKind, GPUTextureView>();
  await Promise.all(
    kinds.map(async (kind) => {
      const asset = assets.get(kind)!;
      const tex = await retryAsset(() => textureManager.load(asset.albedoUrl, { srgb: true, generateMipmaps: false }));
      texViews.set(kind, tex.view);
    }),
  );
  if (!isCurrent()) return undefined;

  const anchors = collectForestAnchors(world, terrain);
  const rng = random(seedOf(world.settings.seed, "forest-wildlife"));

  // Spawn distribution across the forested mountain trails & park woodland
  const spawnPlan: AnimalKind[] = [
    "wolf", "wolf", "wolf", "wolf",
    "deer", "deer", "deer", "deer", "deer",
    "fox", "fox", "fox", "fox",
    "bear", "bear", "bear",
    "hare", "hare", "hare", "hare", "hare", "hare",
  ];

  const animals: RoamingAnimal[] = [];
  const matScratch = new Float32Array(16);

  function validGround(x: number, z: number): boolean {
    const y = terrain.surface(x, z);
    if (y <= terrain.waterLevel(x, z) + 1.2) return false;
    const n = terrain.surfaceNormal(x, z);
    return Math.hypot(n[0], n[2]) / Math.max(0.1, n[1]) < 0.42;
  }

  for (let i = 0; i < spawnPlan.length; i++) {
    if (!isCurrent()) break;
    const kind = spawnPlan[i];
    const asset = assets.get(kind)!;
    const appearance = api.getAnimalAppearance(kind, 100 + i * 37);
    const spec = SPECIES_SPEEDS[kind];

    // Pick a forested anchor point (keep wolves/bears/deer on mountain trails; foxes/hares on both!)
    const maxAnchor = kind === "wolf" || kind === "bear" ? Math.max(1, Math.min(anchors.length, 6)) : anchors.length;
    const anchor = anchors[i % maxAnchor];

    let sx = anchor[0];
    let sz = anchor[1];
    for (let tries = 0; tries < 14; tries++) {
      const a = rng() * Math.PI * 2;
      const r = 6 + rng() * (spec.roam * 0.65);
      const cx = anchor[0] + Math.cos(a) * r;
      const cz = anchor[1] + Math.sin(a) * r;
      if (validGround(cx, cz)) {
        sx = cx;
        sz = cz;
        break;
      }
    }

    const firstFrame = asset.clips.walk.frames[0];
    const mesh = await scene.add
      .instancedMesh(
        {
          positions: firstFrame.positions,
          normals: firstFrame.normals,
          uvs: asset.uvs,
          indices: asset.indices,
          skipTangentGeneration: true,
        } as Parameters<typeof scene.add.instancedMesh>[0],
        1,
        1,
      )
      .name(`wildlife/${kind}/${i}`)
      .castShadows(true)
      .build();

    if (!isCurrent()) {
      mesh.setInstanceCount(0);
      mesh.destroy();
      break;
    }

    (mesh as unknown as { frustumCulled?: boolean }).frustumCulled = false;
    mesh.setColor(1, 1, 1, 1);
    mesh.setInstanceCount(1);

    const mat = mesh.getMaterial() as {
      setRoughness?(value: number): void;
      setMetallic?(value: number): void;
      setAlbedoTexture?(view: GPUTextureView): void;
      setTextureSampler?(s: GPUSampler): void;
    };
    mat.setRoughness?.(0.84);
    mat.setMetallic?.(0.0);
    const view = texViews.get(kind);
    if (view) mat.setAlbedoTexture?.(view);
    mat.setTextureSampler?.(sampler);
    (mesh as unknown as { refreshMaterialBindings?: () => void }).refreshMaterialBindings?.();

    const rt = mesh as unknown as {
      setInstanceColor(index: number, r: number, g: number, b: number, a: number): void;
      setInstanceMatrix(index: number, matrix: Float32Array): void;
    };
    rt.setInstanceColor(0, appearance.coat.primary[0], appearance.coat.primary[1], appearance.coat.primary[2], 1);

    const yaw = rng() * Math.PI * 2;
    const sy = terrain.surface(sx, sz);
    composeAnimalMatrix(sx, sy, sz, yaw, 0, appearance.scale, matScratch);
    rt.setInstanceMatrix(0, matScratch);

    const initialState: AnimalAnimationState = i % 3 === 0 ? "run" : i % 4 === 1 ? "idle" : "walk";
    animals.push({
      kind,
      mesh,
      asset,
      vertices: new Float32Array(asset.vertexCount * 8),
      home: [sx, sz],
      roamRadius: spec.roam,
      x: sx,
      z: sz,
      targetX: sx + Math.cos(yaw) * 12,
      targetZ: sz + Math.sin(yaw) * 12,
      yaw,
      scale: appearance.scale,
      state: initialState,
      stateTimer: 2 + rng() * 5,
      animTime: appearance.phaseOffset * 3.0,
      walkSpeed: spec.walk,
      runSpeed: spec.run,
      lastUploadedFrame: -1,
    });
  }

  let destroyed = false;

  const pickNextTarget = (a: RoamingAnimal, now: number) => {
    const h = Math.sin(now * 12.9898 + a.x * 0.13 + a.z * 0.17) * 43758.5453;
    const r1 = h - Math.floor(h);
    const h2 = Math.sin(now * 78.233 + a.x * 0.27 - a.z * 0.11) * 43758.5453;
    const r2 = h2 - Math.floor(h2);

    const roll = r1;
    if (roll < 0.24) {
      a.state = "idle";
      a.stateTimer = 2.5 + r2 * 4.0;
      return;
    }
    a.state = roll < 0.72 ? "walk" : "run";
    a.stateTimer = a.state === "run" ? 2.2 + r2 * 2.8 : 4.5 + r2 * 5.0;

    for (let k = 0; k < 6; k++) {
      const ang = (r1 + k * 0.37) * Math.PI * 2;
      const dist = (0.3 + r2 * 0.7) * a.roamRadius;
      const nx = a.home[0] + Math.cos(ang) * dist;
      const nz = a.home[1] + Math.sin(ang) * dist;
      if (validGround(nx, nz)) {
        a.targetX = nx;
        a.targetZ = nz;
        return;
      }
    }
  };

  return {
    update(now, dt, eye, outside) {
      if (destroyed) return;
      const step = Math.min(Math.max(dt, 0), 0.05);

      for (const a of animals) {
        const y = terrain.surface(a.x, a.z);
        const dxEye = eye[0] - a.x;
        const dzEye = eye[2] - a.z;
        const distEyeSq = dxEye * dxEye + (eye[1] - y) * (eye[1] - y) + dzEye * dzEye;

        // If camera/player approaches within 14m, trigger species DANGER reaction facing the camera!
        const closeThreat = distEyeSq < 14 * 14;
        if (closeThreat) {
          a.state = "danger";
          const faceYaw = Math.atan2(-dzEye, dxEye);
          let diff = faceYaw - a.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          a.yaw += diff * Math.min(1, step * 5.5);
        } else {
          if (a.state === "danger") {
            a.state = "run";
            a.stateTimer = 2.5;
          }
          a.stateTimer -= step;
          if (a.stateTimer <= 0) {
            pickNextTarget(a, now);
          }

          if (a.state === "walk" || a.state === "run") {
            const tx = a.targetX - a.x;
            const tz = a.targetZ - a.z;
            const dist = Math.hypot(tx, tz);
            if (dist < 2.2) {
              pickNextTarget(a, now);
            } else {
              const desiredYaw = Math.atan2(-tz, tx);
              let diff = desiredYaw - a.yaw;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              a.yaw += diff * Math.min(1, step * 4.0);

              const speed = a.state === "run" ? a.runSpeed : a.walkSpeed;
              const nx = a.x + Math.cos(a.yaw) * speed * step;
              const nz = a.z - Math.sin(a.yaw) * speed * step;
              if (validGround(nx, nz)) {
                a.x = nx;
                a.z = nz;
              } else {
                pickNextTarget(a, now);
              }
            }
          }
        }

        // Only upload GPU matrices & animated vertices when within 240m & inside camera frustum
        const visible = distEyeSq <= 240 * 240 && !outside(a.x, y + 0.8, a.z, 2.2);
        if (!visible) {
          if (a.mesh.getInstanceCount() !== 0) a.mesh.setInstanceCount(0);
          continue;
        }
        if (a.mesh.getInstanceCount() !== 1) a.mesh.setInstanceCount(1);

        const fy = terrain.surface(a.x, a.z);
        const fwdY = terrain.surface(a.x + Math.cos(a.yaw) * 0.6, a.z - Math.sin(a.yaw) * 0.6);
        const pitch = Math.max(-0.4, Math.min(0.4, Math.atan2(fwdY - fy, 0.6)));

        composeAnimalMatrix(a.x, fy, a.z, a.yaw, pitch, a.scale, matScratch);
        (a.mesh as unknown as { setInstanceMatrix(i: number, m: Float32Array): void }).setInstanceMatrix(0, matScratch);

        a.animTime += step;
        const clip = a.asset.clips[a.state] ?? a.asset.clips.idle;
        api.writeLoopedAnimatedVertices(a.vertices, clip, a.animTime, a.asset.uvs);
        const native = a.mesh as unknown as { vertexBuffer?: GPUBuffer };
        if (native.vertexBuffer) {
          device.queue.writeBuffer(native.vertexBuffer, 0, a.vertices.buffer);
        }
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const a of animals) {
        a.mesh.setInstanceCount(0);
        a.mesh.destroy();
      }
      animals.length = 0;
    },
  };
}
