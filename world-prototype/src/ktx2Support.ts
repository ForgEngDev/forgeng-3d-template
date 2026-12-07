import type { Scene } from "forgeng";

type CompressionTarget = "bc7" | "bc5" | "astc-4x4" | "etc2-rgba8" | "rgba8";

interface Ktx2CapableTextureManager {
  setKtx2Decoder?(decoder: ((url: string, options: { srgb: boolean }) => Promise<unknown>) | null): void;
}

const installedDevices = new WeakSet<GPUDevice>();

export function supportedGpuCompressionTargets(device: GPUDevice): CompressionTarget[] {
  const supported: CompressionTarget[] = [];
  if (device.features.has("texture-compression-astc")) supported.push("astc-4x4");
  if (device.features.has("texture-compression-bc")) supported.push("bc7", "bc5");
  if (device.features.has("texture-compression-etc2")) supported.push("etc2-rgba8");
  supported.push("rgba8");
  return supported;
}

/**
 * Wire ForgeNG 3.5.0's Basis Universal KTX2 transcoder into the scene's TextureManager.
 * Any `.ktx2` texture URL loaded via `textureManager.load(url, { srgb })` automatically
 * transcodes to BC7/ASTC/ETC2 (hardware compressed) and uploads through the same cache.
 */
export function installObalaKtx2Support(scene: Scene): readonly CompressionTarget[] {
  const engine = scene.getEngine() as unknown as {
    getDevice(): GPUDevice;
    textureManager?: Ktx2CapableTextureManager;
  };
  const device = engine.getDevice();
  const targets = supportedGpuCompressionTargets(device);
  const manager = engine.textureManager as (Ktx2CapableTextureManager & { __obalaKtx2Ready?: boolean }) | undefined;
  if (!manager?.setKtx2Decoder || installedDevices.has(device)) return targets;
  installedDevices.add(device);
  manager.__obalaKtx2Ready = targets.some((t) => t !== "rgba8");

  let decoderPromise: Promise<{
    decode(request: {
      asset: { id: string; options: { semantic: "color" | "data"; allowRgbaFallback: boolean } };
      source: { bytes: Uint8Array; source: { uri: string } };
      signal: AbortSignal;
    }): Promise<{ value: unknown }>;
  }> | undefined;

  const getDecoder = () => {
    if (!decoderPromise) {
      decoderPromise = (import("../../src/vendor/forgeng/asset-formats/ktx2/forge-ktx2-browser.esm.js" as string) as Promise<any>).then(async (mod: any) => {
        const artifactBase = new URL((import.meta.env?.BASE_URL ?? "./") + "codecs/ktx2/", document.baseURI).href;
        const descriptor = mod.createKTX2AssetDecoderDescriptor({
          capabilities: { supported: targets },
          createTranscoder: () =>
            mod.createBrowserKTX2BasisTranscoder({
              platform: { baseUrl: artifactBase },
            }),
        });
        const instance = descriptor.create();
        await instance.initialize({});
        return instance;
      });
    }
    return decoderPromise;
  };

  manager.setKtx2Decoder(async (url: string, options: { srgb: boolean }) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`KTX2 fetch failed (${response.status}): ${url}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const decoder = await getDecoder();
    const result = await decoder.decode({
      asset: {
        id: url,
        options: {
          semantic: options.srgb ? "color" : "data",
          allowRgbaFallback: true,
        },
      },
      source: { bytes, source: { uri: url } },
      signal: new AbortController().signal,
    });
    return result.value;
  });

  return targets;
}
