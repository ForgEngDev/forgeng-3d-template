import {joinScenePasses} from "./tools/join-scene-passes.ts";
import {groundDetailShader} from "./tools/ground-detail-shader.ts";
import {humanSurfaceShader} from "./src/humanSurfaceShader.ts";
import {aerialPerspective} from "./tools/aerial-perspective.ts";
import {fixTransparentInstances} from "./tools/transparent-instances.ts";
import {streetMainRanges,cullShadowCascades,residentInstancePacking,residentInstanceShader,reuseFrameVisibility} from "./tools/resident-instance-packing.ts";
import {roadHeadlampLightData,roadHeadlampShader} from "./tools/road-headlamp-shader.ts";
import {roadPaintDepth} from "./tools/road-paint-depth.ts";
import {facadeReflections} from "./tools/facade-reflections.ts";
import {landscapeWind} from "./tools/landscape-wind.ts";
import {waterfrontFinishShader} from "./tools/waterfront-finish-shader.ts";
import {treeLighting} from "./tools/tree-lighting.ts";
import {vehicleLampShader} from "./tools/vehicle-lamp-shader.ts";
import {humanVatShader} from "./tools/human-vat-shader.ts";
import {fixCanvasSurface} from "./tools/canvas-surface-fix.ts";
import {cacheInstancedShaders} from "./tools/cache-instanced-shaders.ts";
import {prepareForgeGeometry} from "./tools/prepare-forge-geometry.ts";
import {directionalCasterReach,directionalCascadeBlend,fixBc7OpaqueAlphaCutoff,hemisphereBounceGi} from "./tools/directional-shadow-cascades.ts";
import { defineConfig } from "vite";
import path from "node:path";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { TREES_API_PATH } from "./src/treesDelivery.ts";
import { HUMANS_API_PATH } from "./src/humansDelivery.ts";
import { ANIMALS_API_PATH } from "./src/animalsDelivery.ts";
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
const treesDir=path.join(import.meta.dirname,"vendor","trees");
const treesFiles=["trees.esm.js",...readdirSync(path.join(treesDir,"obala-assets")).map(file=>"obala-assets/"+file)];
const humansDir=path.join(import.meta.dirname,"vendor","humans");
const animalsDir=path.join(import.meta.dirname,"vendor","animals");
const animalsFiles=existsSync(animalsDir)?readdirSync(animalsDir).filter(f=>/\.(?:js|json|bin|png|webp)$/.test(f)):[];
const deliveries=[
  {prefix:TREES_API_PATH,dir:treesDir,files:new Map(treesFiles.map(file=>[file,file]))},
  {prefix:ANIMALS_API_PATH,dir:animalsDir,files:new Map(animalsFiles.map(file=>[file,file]))},
  {prefix:HUMANS_API_PATH,dir:humansDir,files:new Map([
    ["humans.esm.js","humans.esm.mjs"],
    ["male-shared-motion.bin","male-shared-motion.bin"],
    ["male-studio-motion.bin","male-studio-motion.bin"],
    ["studio-cotton.webp","studio-cotton.webp"],
    ["studio-denim.webp","studio-denim.webp"],
    ["groom-crop.webp","groom-crop.webp"],
    ["groom-swept.webp","groom-swept.webp"],
    ...["skin","cotton","denim"].flatMap(material=>
      ["color","finish"].map(map=>[`${material}-${map}.webp`,`${material}-${map}.webp`] as const)),
  ])},
];
const deliveryTypes:Record<string,string>={".js":"text/javascript",".json":"application/json",".png":"image/png",".webp":"image/webp",".bin":"application/octet-stream"};
export default defineConfig({
  base: "./",
  publicDir: path.join(root, "public"),
  plugins: [
    {
      name:"world-delivery-apis",
      configureServer(server){
        for(const {prefix,dir,files} of deliveries)server.middlewares.use("/"+prefix,(req,res,next)=>{
          const file=(req.url ?? "").split("?")[0].replace(/^\//,"");
          const source=files.get(file);
          if(!source)return next();
          res.setHeader("Content-Type",deliveryTypes[path.extname(file)]);
          createReadStream(path.join(dir,source)).pipe(res);
        });
      },
      generateBundle(){
        for(const {prefix,dir,files} of deliveries)for(const [file,source] of files){
          this.emitFile({type:"asset",fileName:prefix+file,source:readFileSync(path.join(dir,source))});
        }
      },
    },
    {
      name: "traffic-review",
      generateBundle() {
        this.emitFile({type:"asset",fileName:"saobracaj.html",
          source:readFileSync(path.join(import.meta.dirname,"src/assets/saobracaj.html"))});
      },
    },
    {
      name: "dev-baked-island-assets",
      apply: "serve",
      configureServer(server) {
        const bakedDir = path.join(import.meta.dirname, "dist");
        server.middlewares.use((req, res, next) => {
          const cleanUrl = (req.url ?? "").split("?")[0];
          if (!/^\/(?:island-[a-z0-9-]+\.(?:bin|json)|(?:districts|sectors)\/[a-z0-9_.-]+\.bin)$/i.test(cleanUrl)) {
            return next();
          }
          const filePath = path.join(bakedDir, cleanUrl.slice(1));
          if (!existsSync(filePath)) return next();
          const stat = statSync(filePath);
          const immutable=/-[a-f0-9]{20}\.(bin|json)$/.test(cleanUrl);
          const etag=`W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
          res.setHeader("ETag", etag);
          res.setHeader("Cache-Control", immutable?"public, max-age=31536000, immutable":"public, max-age=3600");
          if (req.headers["if-none-match"] === etag) {
            res.statusCode = 304;
            res.end();
            return;
          }
          res.setHeader("Content-Type", cleanUrl.endsWith(".json")?"application/json":"application/octet-stream");
          res.setHeader("Content-Length", String(stat.size));
          createReadStream(filePath).pipe(res);
        });
      },
    },
    {
      name:"published-island-plan",
      apply:"build",
      writeBundle({dir}){
        execFileSync(process.execPath,["--max-old-space-size=8192",path.join(import.meta.dirname,"tools/bake-island-plan.mjs"),path.resolve(dir!)],{stdio:"inherit"});
      },
    },
    {
      name:"world-vegetation-wind",
      enforce:"pre",
      transform(code,id){
        if(/[/\\]core[/\\]forge-core\.esm\.js(?:\?|$)/.test(id)){
          const surfaces=directionalCasterReach(fixCanvasSurface(roadHeadlampLightData(roadHeadlampShader(fixTransparentInstances(aerialPerspective(code))))));
          const resolveSource=(file:string)=>path.join(import.meta.dirname,"src",file).replaceAll("\\","/");
          const geometry=prepareForgeGeometry(surfaces,resolveSource("prepareGeometry.ts"));
          const firstResolve="this.options.core.needsMSAAResolve()&&(a.resolveTarget=r);const n=[a]";
          if(geometry.split(firstResolve).length!==2)throw Error("ForgeNG opaque MSAA attachment changed");
          const finalResolve="this.options.core.needsMSAAResolve()&&(r.resolveTarget=i);const s={colorAttachments:[r]";
          if(geometry.split(finalResolve).length!==2)throw Error("ForgeNG final MSAA attachment changed");
          const resolveTrial='import {omitFirstResolve,finalColorStore,joinedPassBenchmark} from '+JSON.stringify(resolveSource("resolveBenchmark.ts"))+';\n'+
            geometry.replace(firstResolve,firstResolve.replace("()&&","()&&!omitFirstResolve()&&"))
              .replace(finalResolve,finalResolve.replace("r.resolveTarget=i","r.resolveTarget=i,r.storeOp=finalColorStore()"));
          const snapshot="this.latestPassTimingSnapshot=Object.freeze({frameId:e.frameId,";
          const timingMatch=resolveTrial.match(/return\{shadowMs:i\?\.passTimingsMs\[([A-Za-z0-9_$]+)\.shadow\]/);
          if(resolveTrial.split(snapshot).length!==2||!timingMatch)throw Error("ForgeNG GPU snapshot changed");
          const timingEnum=timingMatch[1],timingApi=timingMatch[0];
          const timed='import {gpuIntervals} from '+JSON.stringify(resolveSource("gpuIntervals.ts"))+';\n'+resolveTrial
            .replace(snapshot,snapshot+`intervals:gpuIntervals(e,t,${timingEnum}),`)
            .replace(timingApi,timingApi.replace("return{","return{intervals:i?.intervals,"));
          const instances=residentInstancePacking(streetMainRanges(joinScenePasses(timed,"joinedPassBenchmark")),resolveSource("residentInstances.ts"));
          const visibility=reuseFrameVisibility(instances,resolveSource("frameVisibility.ts"));
          return {code:cullShadowCascades(visibility,resolveSource("shadowCascadeVisibility.ts")),map:null};
        }
        if(/[/\\](?:ShadowShaderAbi|engine-asset-services)\.js(?:\?|$)/.test(id))return {code:roadHeadlampShader(directionalCascadeBlend(code)),map:null};
        if(/[/\\]forge-pipeline-(?:shader-stack|embedded-wgsl)\.esm\.js(?:\?|$)/.test(id)){
          const shaderStack=id.includes("shader-stack");
          const paint=roadPaintDepth(shaderStack?hemisphereBounceGi(fixBc7OpaqueAlphaCutoff(code)):code,shaderStack);
          const surfaces=shaderStack?residentInstanceShader(treeLighting(waterfrontFinishShader(humanSurfaceShader(paint)))):paint;
          const lit=shaderStack?humanVatShader(vehicleLampShader(surfaces)):surfaces;
          const finished=landscapeWind(groundDetailShader(facadeReflections(lit,shaderStack?2:undefined)));
          return shaderStack?{code:cacheInstancedShaders(finished.code),map:null}:finished;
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
            const ktx2Name = "materials/" + item.id + "/" + map + ".ktx2";
            const ktx2Path = path.join(root, "public", ktx2Name);
            if (existsSync(ktx2Path)) {
              this.emitFile({
                type: "asset",
                fileName: ktx2Name,
                source: readFileSync(ktx2Path),
              });
            }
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
