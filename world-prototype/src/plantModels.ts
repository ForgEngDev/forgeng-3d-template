import type { GeometryData } from "forgeng";
import type { V3 } from "./contracts.ts";
import type { PlantKind } from "./planting.ts";
import { meadowBlades } from "./meadowModel.ts";
import { isTree } from "./planting.ts";
import type { MeshData } from "./geometry.ts";

import { fieldNoise, random } from "./math.ts";
import { buildObalaTreesSurfaces, nativeTreeProxies, type ObalaTreeFinish, type TreesApiModule, type TreesTextureRole } from "./treesAdapter.ts";
import {seasonNativeSurface,type Season} from "./vegetationSeason.ts";
import {retryAsset} from "./assetRetry.ts";

export interface PlantSurface {
  kind: PlantKind;
  middle?:boolean;
  far?:boolean;
  mesh: GeometryData;
  color: string;
  treesFinish?: ObalaTreeFinish;
  texture?: "bark" | "boxwood" | "hornbeam-bark" | "canopy" | "flower" | "crown" | "botanical" | TreesTextureRole;
}
const empty = (): MeshData => ({
  positions: [],
  normals: [],
  indices: [],
  uvs: [],
});

// Small upright stands, in metres. Give blades a folded face and a bent tip
// so the same stand reads in silhouette from either side of the street.
function groundPlants(kind: "reeds" | "daisies" | "fern",flowerCount=12): PlantSurface[] {
  const foliage = empty(),
    petals = empty(),
    pollen = empty(),
    rng = random(1483);
  function face(g: MeshData, a: V3, b: V3, c: V3) {
    const ab = b.map((n, i) => n - a[i]),
      ac = c.map((n, i) => n - a[i]);
    const n = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const len = Math.hypot(...n) || 1,
      index = g.positions.length / 3;
    for (const sign of [1, -1]) {
      for (const p of sign === 1 ? [a, b, c] : [c, b, a]) {
        g.positions.push(...p);
        g.normals.push(...n.map((v) => (sign * v) / len));
        g.uvs.push(0, 0);
      }
    }
    for (let i = 0; i < 6; i++) g.indices.push(index + i);
  }
  if(kind==="fern"){
    for(let f=0;f<7;f++){
      const angle=f*2.4+rng()*.45,c=Math.cos(angle),s=Math.sin(angle),length=.35+.23*rng();
      const mid=(t:number):V3=>[c*length*t,.04+.45*Math.sin(t*1.9),s*length*t];
      for(let i=0;i<7;i++)for(const sign of [-1,1]){
        const t=i/8,w=sign*.095*Math.sin(Math.PI*(t+.10));
        const tip=mid(t+.16);tip[0]-=s*w;tip[2]+=c*w;
        face(foliage,mid(t),mid(t+.105),tip);
      }
    }
    return [{kind,mesh:foliage,color:"#567a41"}];
  }
  for (let i = 0; i < (kind === "daisies" ? flowerCount : 18); i++) {
    const angle = rng() * 2 * Math.PI,
      cx = Math.cos(angle),
      cz = Math.sin(angle);
    const r = Math.sqrt(rng()) * .24,
      x = r * cx,
      z = r * cz;
    const h =
      (kind === "reeds" ? 0.92 : 0.3) *
      (0.55 + rng() * 0.65);
    const w = kind === "daisies" ? 0.006 : 0.008 + rng()*0.008,
      lean = kind === "daisies" ? 0.022 : 0.1;
    const a: V3 = [x - cz * w, -0.025, z + cx * w],
      b: V3 = [x + cz * w, -0.025, z - cx * w];
    const mid: V3 = [x + cx * 0.03, h * 0.55, z + cz * 0.03],
      tip: V3 = [x + cx * lean, h, z + cz * lean];
    if (kind === "reeds") {
      face(foliage, a, b, mid);
      face(foliage, a, mid, tip);
      face(foliage, mid, b, tip);
    } else {
      face(foliage, a, b, tip);
    }
    if (kind === "daisies") {
      const [tx, ty, tz] = tip,
        radius = 0.032 + rng() * 0.012;
      for (let k = 0; k < 6; k++) {
        const theta = (k * Math.PI) / 3,
          dx = Math.cos(theta),
          dz = Math.sin(theta);
        const left: V3 = [
          tx + radius * (dx * 0.55 - dz * 0.2),
          ty + 0.004,
          tz + radius * (dz * 0.55 + dx * 0.2),
        ];
        const right: V3 = [
          tx + radius * (dx * 0.55 + dz * 0.2),
          ty + 0.004,
          tz + radius * (dz * 0.55 - dx * 0.2),
        ];
        face(petals, tip, left, right);
        face(
          petals,
          left,
          [tx + dx * radius, ty + 0.011, tz + dz * radius],
          right,
        );
        face(
          pollen,
          [tx, ty + 0.008, tz],
          [tx + dx * 0.01, ty + 0.005, tz + dz * 0.01],
          [
            tx + Math.cos(theta + Math.PI / 3) * 0.01,
            ty + 0.005,
            tz + Math.sin(theta + Math.PI / 3) * 0.01,
          ],
        );
      }
    }
  }
  const result: PlantSurface[] = [
    { kind, mesh: foliage, color: kind === "reeds" ? "#829454" : "#668249" },
  ];
  if (kind === "daisies") {
    const flower = empty();
    for (const [slot,part] of [foliage,petals,pollen].entries()) {
      const offset = flower.positions.length / 3;
      flower.positions.push(...part.positions);
      flower.normals.push(...part.normals);
      for(let i=0; i<part.positions.length/3; i++) flower.uvs.push((slot+0.5)/3,0.5);
      flower.indices.push(...part.indices.map(i=>i+offset));
    }
    return [{kind,mesh:flower,color:"#ffffff",texture:"flower"}];
  }
  return result;
}

// Formula 3D's prepared, two-sided meshes: two counts followed by tightly
// packed positions, normals, UVs and 32-bit indices. Model height is one unit.
async function readModel(url: string): Promise<GeometryData> {
  const buf=await retryAsset(async()=>{
    const response=await fetch(url);
    if(!response.ok)throw Error("Učitavanje biljke: HTTP "+response.status+" "+url);
    return response.arrayBuffer();
  });
  const header = new DataView(buf);
  const n = header.getUint32(0, true),
    count = header.getUint32(4, true);
  if (buf.byteLength !== 8 + n * 32 + count * 4)
    throw new Error("Nepotpuna geometrija biljke: " + url);
  return {
    positions: new Float32Array(buf, 8, n * 3),
    normals: new Float32Array(buf, 8 + n * 12, n * 3),
    uvs: new Float32Array(buf, 8 + n * 24, n * 2),
    indices: new Uint32Array(buf, 8 + n * 32, count),
  };
}

const urls = import.meta.glob<string>(["./assets/landscape/*-stand.bin", "./assets/landscape/*-middle.bin", "./assets/landscape/boxwood.bin"], {
  eager: true,
  query: "?url",
  import: "default",
});
// Two orthogonal elevations plus a plan view preserve the crown in orbit and on foot.
function distantTree(kind: PlantKind,row:number,botanical=false):PlantSurface {
  const mesh=empty();
  const crownEdge=botanical?[.69,.50,.61,.27,.62,.23][row]:.47;
  const crownTop=botanical?[.90,.80,.94,.96,.89,.45][row]:.98;
  const uv=(col:number,u:number,v:number)=>{
    const tile=32+3*row+col;
    return botanical?[(tile%8+u)/8,(Math.floor(tile/8)+v)/8]:[(col+u)/3,(row+v)/3];
  };
  function card(points:V3[],col:number) {
    const k=mesh.positions.length/3;
    for(const [i,p] of points.entries()) {
      mesh.positions.push(...p);
      const nx=p[0], ny=0.65+p[1]*0.4,nz=p[2], len=Math.hypot(nx,ny,nz);
      mesh.normals.push(nx/len,ny/len,nz/len);
      mesh.uvs.push(...uv(col,i===1 || i===2 ? .999 : .001,i>=2 ? .999 : .001));
    }
    if(col===2){
      // The plan image follows a rounded crown in oblique views. Both main
      // and shadow passes already rasterize both sides of these triangles.
      mesh.positions.push(0,crownTop,0);
      mesh.normals.push(0,1,0);
      mesh.uvs.push(...uv(col,.5,.5));
      for(let i=0;i<4;i++)mesh.indices.push(k+(i+1)%4,k+i,k+4);
    }else mesh.indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  card([[-.5,1,0],[.5,1,0],[.5,0,0],[-.5,0,0]],0);
  card([[0,1,-.5],[0,1,.5],[0,0,.5],[0,0,-.5]],1);
  card([[-.5,crownEdge,-.5],[.5,crownEdge,-.5],[.5,crownEdge,.5],[-.5,crownEdge,.5]],2);
  if(botanical)for(let i=0;i<mesh.positions.length;i++)mesh.positions[i]*=i%3===1?1.08:1.18;
  return {kind,mesh,color:"#ffffff",texture:botanical?"botanical":"crown",far:true};
}
const botanicalTypes=["palm","willow","poplar","fir","pine","scrub"] as const;
const woodlandProxies = {
  oak:{row:2,width:1.10,height:.98,summer:"#f0ebdc",autumn:"#efac74"},
  beech:{row:2,width:.84,height:.94,summer:"#e1e9e3",autumn:"#ff995f"},
  birch:{row:0,width:.62,height:.94,summer:"#f1ffd9",autumn:"#fbe58a"},
} as const;
export function openingTree(kind:PlantKind,season:Season="summer"){
  const row=botanicalTypes.findIndex(k=>k===kind);
  const proxy=woodlandProxies[kind as keyof typeof woodlandProxies];
  const surface=row>=0?distantTree(kind,row,true):distantTree(kind,proxy?.row ?? (kind==="alderA"?0:kind==="alderB"?1:2));
  const seasonal=seasonNativeSurface(surface,season)[0];
  if(proxy && season!=="winter"){
    const positions=seasonal.mesh.positions;
    for(let i=0;i<positions.length;i++)positions[i]*=i%3===1?proxy.height:proxy.width;
    if(season==="summer" || season==="autumn")seasonal.color=proxy[season];
  }
  return seasonal;
}
const middleTrees=new Map<string,Promise<GeometryData>>();
export function botanicalMiddle(kind:PlantKind){
  if(!botanicalTypes.some(k=>k===kind))return;
  let mesh=middleTrees.get(kind);
  if(!mesh){
    mesh=readModel(urls["./assets/landscape/"+kind+"-middle.bin"]).catch(error=>{middleTrees.delete(kind);throw error;});
    middleTrees.set(kind,mesh);
  }
  return mesh;
}
// Keep a representative leafy sprig per 3D cell. Low levels retain the
// original UVs and naturally lit silhouette of the boxwood.
function shrubTier(source:GeometryData,step:number,spread:number):GeometryData{
  const m=empty(),pick=new Map<string,{first:number;score:number}>();
  const p=source.positions,uv=source.uvs!,n=source.normals!;
  for(let first=0;first+5<p.length/3;first+=6){
    let x=0,y=0,z=0;for(let k=0;k<6;k++){x+=p[(first+k)*3]/6;y+=p[(first+k)*3+1]/6;z+=p[(first+k)*3+2]/6;}
    const key=[x,y,z].map(v=>Math.floor(v/step)).join("/"),score=x*x+(y-.5)**2*.13+z*z;
    if(!pick.has(key)||pick.get(key)!.score<score)pick.set(key,{first,score});
  }
  for(const {first} of pick.values()){
    const offset=m.positions.length/3,mid=[0,0,0];
    for(let k=0;k<6;k++)for(let axis=0;axis<3;axis++)mid[axis]+=p[(first+k)*3+axis]/6;
    for(let k=0;k<6;k++){
      const i=first+k;
      for(let axis=0;axis<3;axis++)m.positions.push(mid[axis]+(p[i*3+axis]-mid[axis])*spread);
      m.normals.push(n[i*3],n[i*3+1],n[i*3+2]);m.uvs.push(uv[2*i],uv[2*i+1]);
    }
    m.indices.push(...[3,0,1,3,1,2,3,5,4,3,4,0].map(i=>offset+i));
  }
  return m;
}
export const meadowFlowers=()=>groundPlants("daisies",3)[0].mesh;
function localGroundCover(): PlantSurface[] {
  return [
    ...groundPlants("fern"),
    {kind:"grass",mesh:meadowBlades(32,.65),color:"#ffffff"},
    ...groundPlants("reeds"), ...groundPlants("daisies"),
    ...groundPlants("daisies",19).map(surface=>({...surface,kind:"gardenBed" as const})),
  ];
}

let localModels: Promise<PlantSurface[]> | undefined;
export async function plantModels(api?: TreesApiModule, season:Season="summer", kinds?:ReadonlySet<PlantKind>): Promise<PlantSurface[]> {
  if (api) {
    try {
      const proxies=nativeTreeProxies.filter(kind=>!kinds || kinds.has(kind));
      return [...buildObalaTreesSurfaces(api,season,kinds), ...proxies.map(kind=>openingTree(kind,season)), ...localGroundCover()];
    } catch (error) {
      console.warn("Trees Delivery API unavailable, falling back to local botanical models:", error);
    }
  }
  localModels ??= (async () => {
    const assets: [PlantKind, string, NonNullable<PlantSurface["texture"]>][] =
      [
        ["alderA", "alder-a-bark", "bark"],
        ["alderA", "alder-a-sprigs", "canopy"],
        ["alderB", "alder-b-bark", "bark"],
        ["alderB", "alder-b-sprigs", "canopy"],
        ["boxwood", "boxwood", "boxwood"],
        ["hornbeam","hornbeam-bark","hornbeam-bark"],
        ["hornbeam","hornbeam-leaves","canopy"],
      ];
    const variants=assets.flatMap(([kind,file,texture])=>(isTree(kind)?["-stand","-middle"]:[""]).map(suffix=>({kind,file,texture,suffix})));
    const models = await Promise.all(variants.map(async ({kind,file,texture,suffix}) => {
        const mesh = await readModel(urls["./assets/landscape/" + file + suffix + ".bin"]);
        if (texture === "canopy" && mesh.normals) {
          // Heights are normalized. The alders have narrower crowns than the hornbeam.
          const crownRadius = kind === "hornbeam" ? 0.42 : 0.30;
          if (mesh.uvs) for (let v=0; v<mesh.positions.length/3; v+=3) {
            const p=v*3;
            const x=(mesh.positions[p]+mesh.positions[p+3]+mesh.positions[p+6])/3;
            const y=(mesh.positions[p+1]+mesh.positions[p+4]+mesh.positions[p+7])/3;
            const z=(mesh.positions[p+2]+mesh.positions[p+5]+mesh.positions[p+8])/3;
            const height = (y - 0.18) / 0.82;
            const exposure = 0.65 * height + 0.35 * Math.hypot(x,z) / crownRadius;
            // Neighbouring twigs share exposure. Break up the colour bands
            // with a spatial sample that is stable across both leaf meshes.
            const patch=fieldNoise(12*x+2*y,12*z-1.5*y,278);
            const tile = Math.max(0,Math.min(3,Math.floor((exposure-.16)*5.8+.58*patch)));
            for (let j=2*v;j<2*v+6;j+=2) {
              mesh.uvs[j]=(mesh.uvs[j]+tile%2)/2;
              mesh.uvs[j+1]=(mesh.uvs[j+1]+Math.floor(tile/2))/2;
            }
          }
          // Preserve the small leaf normals while exposing the upper and outer crown to the sky.
          for (let i = 0; i < mesh.positions.length; i += 3) {
            const [x,y,z] = [mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]];
            const nx = 0.32 * mesh.normals[i] + 3.1*x;
            const ny = 0.32 * mesh.normals[i+1] + 2.5*(y-0.49) + 0.80*Math.hypot(x,z);
            const nz = 0.32 * mesh.normals[i+2] + 3.1*z;
            const len = Math.hypot(nx,ny,nz) || 1;
            mesh.normals[i] = nx/len; mesh.normals[i+1] = ny/len; mesh.normals[i+2] = nz/len;
          }
        }
        return {kind,texture,mesh,middle:suffix==="-middle",color:"#ffffff"};
    }));
    const types=botanicalTypes;
    const botanical=await Promise.all(types.flatMap(kind=>[false,true].map(async middle=>({
      kind,middle,color:"#ffffff",texture:"botanical" as const,
      mesh:middle?(await botanicalMiddle(kind))!:await readModel(urls["./assets/landscape/"+kind+"-stand.bin"]),
    }))));
    const shrub=models.find(p=>p.kind==="boxwood")!;
    const cherry=models.filter(model=>model.kind==="hornbeam").map(model=>({...model,kind:"cherry" as const}));
    return [
      ...models, ...cherry, openingTree("cherry"),
      ...(["oak","beech","birch"] as const).flatMap(kind=>[
        ...models.filter(model=>model.kind===(kind==="birch"?"alderB":"hornbeam")).map(model=>({...model,kind})),
        openingTree(kind),
      ]),
      {...shrub,middle:true,mesh:shrubTier(shrub.mesh,.15,1.50)},
      {...shrub,far:true,mesh:shrubTier(shrub.mesh,.32,2.3)},
      distantTree("alderA",0),distantTree("alderB",1),distantTree("hornbeam",2),
      {...shrub,kind:"oleander" as const},
      {...shrub,kind:"oleander" as const,middle:true,mesh:shrubTier(shrub.mesh,.15,1.50)},
      {...shrub,kind:"oleander" as const,far:true,mesh:shrubTier(shrub.mesh,.32,2.3)},
      ...botanical,...types.map((kind,i)=>distantTree(kind,i,true)), ...localGroundCover(),
    ];
  })().catch((error) => {
    localModels = undefined;
    throw error;
  });
  const models=await localModels;
  return season==="summer"?models:models.flatMap(model=>seasonNativeSurface(model,season));
}
