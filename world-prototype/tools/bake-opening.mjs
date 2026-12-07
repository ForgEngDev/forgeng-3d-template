import {dirname,join} from "node:path";
import {bakeCity,savePacket} from "./bake-city.mjs";
import {capeOverviewFrame} from "../src/capeOverviewFrame.ts";
import {planBlockGround} from "../src/blockGround.ts";
import {bridgeDeck,deckStations} from "../src/bridges.ts";
import {reflectionField} from "../src/reflectionField.ts";
import {reflectionVolumes} from "../src/reflectionVolumes.ts";
import {fixtureMesh} from "../src/cityFixtureMeshes.ts";
import {surface} from "../../src/scene/materials.ts";
import {Packr} from "msgpackr";
import {gzipSync} from "node:zlib";
import {writeFileSync} from "node:fs";
import {Terrain,MAP_SIZE,WEST,NORTH} from "../src/terrain.ts";
import {harborFrame} from "../src/harborFrame.ts";
import {beachSand} from "../src/beachSand.ts";
import {lakeBeach} from "../src/lakeBasin.ts";
import {fieldNoise,smooth} from "../src/math.ts";
import {islandClimate} from "../src/habitat.ts";
import {openingTreeGroups} from "./opening-tree-groups.mjs";
import {skylineRoofParts} from "../src/townRenderer.ts";
import {townFinish} from "../src/townFinishes.ts";
import {facadeColor} from "../src/exteriorMaterials.ts";
import {facadeWeathering,isFacadeScan,isSolidFacade,proceduralFacadeFinish} from "../src/proceduralFacade.ts";
import {partMatrix} from "../../src/scene/buildingData.ts";
import {prismGeometry} from "../../src/scene/shapes.ts";
import {rgb} from "../../src/scene/materials.ts";

const blank=()=>({positions:[],normals:[],colors:[],indices:[]});
const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const single=new Float32Array([0,0,0,0,1,1,1,1]);
function packed(mesh){
  return {positions:Float32Array.from(mesh.positions),normals:Float32Array.from(mesh.normals),
    colors:Float32Array.from(mesh.colors),indices:Uint32Array.from(mesh.indices)};
}
function box(){
  const mesh=blank();
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const start=mesh.positions.length/3,normal=[0,0,0];normal[axis]=sign;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const p=[0,0,0];p[axis]=sign*.5;p[(axis+1)%3]=a*.5;p[(axis+2)%3]=sign*b*.5;
      mesh.positions.push(...p);mesh.normals.push(...normal);
    }
    mesh.indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  return mesh;
}
const cube=box();
function append(out,source,m,color,keepColors=false){
  const first=out.positions.length/3;
  for(let i=0;i<source.positions.length;i+=3){
    const x=source.positions[i],y=source.positions[i+1],z=source.positions[i+2];
    for(let j=0;j<3;j++)out.positions.push(m[j]*x+m[4+j]*y+m[8+j]*z+m[12+j]);
    const nx=source.normals[i],ny=source.normals[i+1],nz=source.normals[i+2];
    // Inverse transpose for the scaled, sheared architectural parts.
    const ax=m[0],ay=m[1],az=m[2],bx=m[4],by=m[5],bz=m[6],cx=m[8],cy=m[9],cz=m[10];
    const u=nx*(by*cz-bz*cy)+ny*(cy*az-cz*ay)+nz*(ay*bz-az*by);
    const v=nx*(bz*cx-bx*cz)+ny*(cz*ax-cx*az)+nz*(az*bx-ax*bz);
    const w=nx*(bx*cy-by*cx)+ny*(cx*ay-cy*ax)+nz*(ax*by-ay*bx),len=Math.hypot(u,v,w)||1;
    out.normals.push(u/len,v/len,w/len);
    const c=i/3*4;
    if(keepColors && source.colors)out.colors.push(source.colors[c],source.colors[c+1],source.colors[c+2],source.colors[c+3]);
    else out.colors.push(...color,1);
  }
  for(const index of source.indices)out.indices.push(first+index);
}
function skyline(model,detailed=false){
  const finished=[];
  const mesh=blank();
  const finishes={"street-glazing":"#688d9e","glass":"#6e94a0","filtered-landmark":"#87a6b2","filtered-curtain":"#758b99","metal":"#858884",
    "stone-base":"#b6afa2","entry-glazing":"#688d9e"};
  for(const skin of model.skins){
    const door=skin.finish==="entry-glazing"||skin.finish==="entry-leaves";
    const source=detailed ? skin.middle ?? (skin.middleUsesNear?skin.geometry:
      skin.finish==="interior-lining"?undefined:skin.distant??skin.geometry)
      : skin.distant??(door?skin.geometry:undefined);
    const paintedWall=skin.finish==="plain";
    const mineral=isSolidFacade(skin.finish)||paintedWall;
    if(detailed && source?.indices.length && (mineral||
      ["filtered-landmark","filtered-curtain","glass","street-glazing","villa-glazing"].includes(skin.finish))){
      const geometry=mineral&&!source.tangents?facadeWeathering(source):source;
      finished.push({mesh:geometry,finish:paintedWall?proceduralFacadeFinish:skin.finish});continue;
    }
    if(source?.indices.length)append(mesh,source,identity,rgb(isFacadeScan(skin.finish)?facadeColor(skin.finish):
      finishes[skin.finish]??(skin.finish==="window-sashes"?"#dedbd4":"#bcbaac")),
      model.opaqueStreetGlazing||skin.finish==="plain"||skin.finish==="cape-white-render");
  }
  for(const leaf of model.entries??[]){
    append(mesh,leaf.solid,identity,rgb("#805b41"),true);
    append(mesh,leaf.glass,identity,rgb(finishes["entry-glazing"]));
  }
  for(const p of skylineRoofParts(detailed?model.far:model.skyline)){
    if(p.face || p.liningFace || p.collisionOnly)continue;
    if(!detailed && model.skins.length && p.group!=="roof" && p.kind!=="roofing")continue;
    if(Math.max(...p.size)<(detailed?.50:1.3))continue;
    const color=p.finish?.startsWith("roof:")?"#a0644d":p.tint??surface(p.kind,"warm",p).color;
    append(mesh,p.shape?prismGeometry(p.shape):cube,partMatrix(p,0),rgb(color));
  }
  return detailed?[{mesh:packed(mesh),finish:"plain"},...finished]:packed(mesh);
}
export function bakeOpening(world,path,sectorManifest,plants,reflectionGroundUrl){
  const t=new Terrain(world.settings,world.earthworks).enableCache(),step=16,n=MAP_SIZE/step+1;
  const heights=new Int16Array(n*n),waterLevels=new Int16Array(n*n),colors=new Uint8Array(n*n*3);
  const water=world.settings.water;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=WEST+i*step,z=NORTH+j*step,k=j*n+i,h=t.height(x,z),stage=t.waterLevel(x,z);
    heights[k]=Math.round(Math.max(stage,h)*8);
    waterLevels[k]=Math.round(stage*8);
    let tone;
    if(h<stage){
      const shoal=Math.exp((h-stage)/8);
      tone=t.lakeAt(x,z)?[43+32*shoal,77+34*shoal,61+21*shoal]:[49+51*shoal,114+51*shoal,141+34*shoal];
    }else{
      const dry=islandClimate(x,z,h,t.landscape.wetAt(x,z),t.seed).dry;
      const normal=t.gridNormal(x,z),slope=Math.hypot(normal[0],normal[2])/normal[1];
      const noise=fieldNoise(x/72,z/72,t.seed);
      const stone=smooth((slope-.28+noise*.12)/.46),sand=Math.max(beachSand(t,x,z,h,slope),lakeBeach(t,x,z,h)?.sand??0);
      tone=[110+53*dry,132+14*dry,79+17*dry].map((v,c)=>{
        const land=v+( [147,144,133][c]-v)*stone+noise*10;
        return land+([212,198,162][c]-land)*sand;
      });
    }
    colors.set(tone,k*3);
  }
  function ground(x,z){
    const u=Math.max(0,Math.min(n-1.0001,(x-WEST)/step)),v=Math.max(0,Math.min(n-1.0001,(z-NORTH)/step));
    const i=Math.floor(u),j=Math.floor(v),a=j*n+i,dx=u-i,dz=v-j;
    if(dx+dz<=1)return (heights[a]*(1-dx-dz)+heights[a+1]*dx+heights[a+n]*dz)/8;
    return (heights[a+n+1]*(dx+dz-1)+heights[a+1]*(1-dz)+heights[a+n]*(1-dx))/8;
  }
  const dir=dirname(path);
  const {city,arrival}=bakeCity(world,dir,{n,step,west:WEST,north:NORTH,colors},ground);
  if(world.region.capeCorePreview)city.spawn.frame=capeOverviewFrame(world.region,(x,z)=>t.surface(x,z));
  const roads=blank(),asphalt=rgb("#666762");
  const roadCover=new Uint8Array(n*n);
  // Paint distant ground-level roads directly on the coarse relief. Only bridges
  // have independent elevations, taken from the same deck stations as the detail.
  for(const road of [...world.roads,...world.region.roads]){
    for(const [a,b] of road.bridges??[]){
      append(roads,bridgeDeck(deckStations(road,a,b,t),road.width,.035,false),identity,asphalt);
    }
    for(let k=1;k<road.points.length;k++){
      if(road.bridges?.some(([a,b])=>k>a&&k<=b)||road.tunnels?.some(([a,b])=>k>a&&k<=b))continue;
      const [ax,,az]=road.points[k-1],[bx,,bz]=road.points[k];
      const dx=bx-ax,dz=bz-az,len2=dx*dx+dz*dz;
      if(!len2)continue;
      const radius=road.width/2+step/2;
      const left=Math.max(0,Math.ceil((Math.min(ax,bx)-radius-WEST)/step)),right=Math.min(n-1,Math.floor((Math.max(ax,bx)+radius-WEST)/step));
      const top=Math.max(0,Math.ceil((Math.min(az,bz)-radius-NORTH)/step)),bottom=Math.min(n-1,Math.floor((Math.max(az,bz)+radius-NORTH)/step));
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const x=WEST+i*step-ax,z=NORTH+j*step-az;
        const u=Math.max(0,Math.min(1,(x*dx+z*dz)/len2));
        const fraction=Math.min(1,road.width/step,(radius-Math.hypot(x-dx*u,z-dz*u))/step);
        const idx=j*n+i;
        roadCover[idx]=Math.max(roadCover[idx],Math.round(fraction*255));
      }
    }
  }
  const groups=[{mesh:packed(roads),sites:single,roadOverview:true}];
  for(const [index,model] of world.region.models.entries()){
    const sites=[];
    for(const site of world.region.sites.filter(s=>s.model===index)){
      const tint=townFinish(model,site).wash;
      sites.push(...site.origin,site.yaw,1,...tint);
    }
    if(sites.length){
      groups.push({mesh:skyline(model),model:index,sites:Float32Array.from(sites)});
      savePacket(join(dir,"districts","model-"+index+".bin"),skyline(model,true));
    }
  }
  // The same trees occupy the same sites; only their distant crowns are needed here.
  groups.push(...openingTreeGroups(plants));
  for(const type of ["stop","signal"]){
    const entries=world.region.streetFixtures?.[type==="stop"?"stops":"signals"]??[];
    if(entries.length)groups.push({mesh:fixtureMesh(type),sites:Float32Array.from(entries.flatMap(s=>[...s.origin,s.yaw,1,1,1,1]))});
  }
  // The metro decks and supports use their world transforms, including inclined spans.
  const furnishings=new Map();
  for(const p of world.region.furniture??[]){
    const k=Math.floor(p.center[0]/256)+","+Math.floor(p.center[2]/256);
    let mesh=furnishings.get(k);if(!mesh){mesh=blank();furnishings.set(k,mesh);}
    append(mesh,p.shape?prismGeometry(p.shape):cube,partMatrix(p,0),rgb(p.tint??surface(p.kind,"warm",p).color));
  }
  // Keep distant furniture off the critical path: each district owns its local structures.
  const arrivalProps={};
  for(const [key,mesh] of furnishings){
    const name=key.replace(",","_"),geometry=packed(mesh);
    savePacket(join(dir,"districts","props-"+name+".bin"),geometry);
    if(arrival.some(p=>p.cx+"_"+p.cz===name))arrivalProps[name]=geometry;
  }
  city.props=[...furnishings.keys()].map(k=>k.replace(",","_"));
  const field=reflectionField(world.region,t);
  const reflection={field,volumes:reflectionVolumes(world.region,field.left,field.top,field.scale)};
  savePacket(join(dir,"island-reflection.bin"),{...reflection,groundUrl:reflectionGroundUrl});
  savePacket(join(dir,"island-arrival.bin"),{districts:arrival,props:arrivalProps,reflection});
  const data={n,step,west:WEST,north:NORTH,heights,waterLevels,colors,roadCover,water,groups,city,sectorManifest,
    trails:world.region.trails,groundBlocks:planBlockGround(world.region),frame:harborFrame(world.region,t)};
  writeFileSync(path,gzipSync(new Packr({moreTypes:true}).pack(data)));
}
