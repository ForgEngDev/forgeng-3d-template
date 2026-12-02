import {groundDetailShader} from "./tools/ground-detail-shader.ts";
import {aerialPerspective} from "./tools/aerial-perspective.ts";
import {facadeReflections} from "./tools/facade-reflections.ts";
import {landscapeWind} from "./tools/landscape-wind.ts";
import {waterfrontFinishShader} from "./tools/waterfront-finish-shader.ts";
import {treeLighting} from "./tools/tree-lighting.ts";
import { defineConfig } from "vite";
import path from "node:path";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import {execFileSync} from "node:child_process";
import {
  buildingMapFiles,
  DEFAULT_TEXTURES,
  ROOF_TIMBER,
  TERRACE_TILES,
  WET_TILES,
  UTILITY_FLOOR,
} from "../src/scene/textures.ts";
import { TEXTURE_CATALOG } from "../src/scene/textureCatalog.ts";
import { civicPavers,roofs } from "./src/exteriorMaterials.ts";
const root = path.resolve(import.meta.dirname, "..");
export default defineConfig({
  base: "./",
  publicDir: path.join(root, "public"),
  plugins: [
    {
      name: "dev-baked-island-assets",
      apply: "serve",
      configureServer(server) {
        const bakedDir = path.join(import.meta.dirname, "dist");
        server.middlewares.use((req, res, next) => {
          const cleanUrl = (req.url ?? "").split("?")[0];
          if (!/^\/(?:island-[a-z0-9-]+\.bin|districts\/[a-z0-9_-]+\.bin)$/i.test(cleanUrl)) {
            return next();
          }
          const filePath = path.join(bakedDir, cleanUrl.slice(1));
          if (!existsSync(filePath)) return next();
          const stat = statSync(filePath);
          res.setHeader("Content-Type", "application/octet-stream");
          res.setHeader("Content-Length", String(stat.size));
          res.setHeader("Cache-Control", "no-cache");
          createReadStream(filePath).pipe(res);
        });
      },
    },
    {
      name:"published-island-plan",
      apply:"build",
      writeBundle({dir}){
        execFileSync(process.execPath,[path.join(import.meta.dirname,"tools/bake-island-plan.mjs"),path.resolve(dir!)],{stdio:"inherit"});
      },
    },
    {
      name:"world-vegetation-wind",
      enforce:"pre",
      transform(code,id){
        if(/[/\\]core[/\\]forge-core\.esm\.js(?:\?|$)/.test(id))return {code:aerialPerspective(code),map:null};
        if(/[/\\]forge-pipeline-(?:shader-stack|embedded-wgsl)\.esm\.js(?:\?|$)/.test(id)){
          const surfaces=id.includes("shader-stack")?treeLighting(waterfrontFinishShader(code)):code;
          return landscapeWind(groundDetailShader(facadeReflections(surfaces)));
        }
      },
    },
    {
      name: "neighborhood-materials",
      apply: "build",
      generateBundle() {
        const interiorIds = new Set<string>([DEFAULT_TEXTURES.floor, ROOF_TIMBER, TERRACE_TILES, WET_TILES, UTILITY_FLOOR]);
        const continuousIds=new Set<string>([...roofs,civicPavers]);
        const ids = new Set([...continuousIds, ...interiorIds]);
        for (const item of TEXTURE_CATALOG.filter((m) => ids.has(m.id))) {
          const files = new Set<string>();
          if (continuousIds.has(item.id))
            for (const map of buildingMapFiles(item, "continuous")) files.add(map);
          // Room, floor and timber batches share the generator's material set.
          if (interiorIds.has(item.id))
            for (const map of buildingMapFiles(item, "elements")) files.add(map);
          for (const map of files) {
            const fileName = "materials/" + item.id + "/" + map + ".webp";
            this.emitFile({
              type: "asset",
              fileName,
              source: readFileSync(path.join(root, "public", fileName)),
            });
          }
        }
      },
    },
  ],
  resolve: {
    alias: {
      forgeng: path.join(root, "src/vendor/forgeng/forge.esm.js"),
      "@forgeng/ui-dom": path.join(root, "src/vendor/forgeng/ui-dom.esm.js"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 3010,
    fs: { allow: [root] },
  },
  build: { copyPublicDir: false, chunkSizeWarningLimit: 1800 },
});
