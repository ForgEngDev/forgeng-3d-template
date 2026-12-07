import { compileStaticBatches } from "../../src/scene/staticBatches.ts";
import type { FrameBatch } from "../../src/scene/frameFinish.ts";
import { mergeGeometry, type MeshData, type RenderTile } from "./geometry.ts";
import {windowDrapes} from "./windowDrapes.ts";
import { glassFacades } from "./glassFacades.ts";
import { prismGeometry } from "../../src/scene/shapes.ts";
import type { GeometryData } from "forgeng";
import {
  frameFinishPlan,
  isFinishedPart,
  structuralContactMasks,
} from "../../src/scene/frameFinish.ts";
import type { SurfaceRole } from "../../src/scene/textures.ts";
import type { World, WorldBuildingPart } from "./contracts.ts";
import { buildingCatalog } from "./buildingAdapter.ts";
import { seedOf, transform } from "./math.ts";
import { roomLevel } from "../../src/scene/interiorData.ts";
import {townContactGeometry} from "./townContacts.ts";

export interface FinishGroup {
  geometry: GeometryData | "cube";
  role?: SurfaceRole;
  textureId?: string;
  parts: WorldBuildingPart[];
  indoorBuilding?: number;
}
export interface NeighborhoodFinishes {
  groups: FinishGroup[];
  shells: {role:"facade"|"roof"; textureId:string; geometry:RenderTile}[];
  panes: WorldBuildingPart[];
  glass: ReturnType<typeof glassFacades>;
  litRooms: WorldBuildingPart[];
  drapes: WorldBuildingPart[];
}

/** Resolve face ownership in the generator's local coordinate system before
 * placing the finished pieces on their parcels. Only run for the selected world. */
export function neighborhoodFinishes(world: World): NeighborhoodFinishes {
  const groups = new Map<string, FinishGroup>();
  const panes: WorldBuildingPart[] = [];
  const glass: ReturnType<typeof glassFacades> = [];
  const litRooms: WorldBuildingPart[] = [];
  const drapes: WorldBuildingPart[] = [];
  for (const [index,b] of world.buildings.entries()) {
    const parcel = world.parcels.find((p) => p.id === b.parcelId)!;
    const model = buildingCatalog(
      b.family === "shed" ? "shed" : "house",
      b.seed,
      parcel.rules.floors,
      parcel.rules.basement,
    );
    const prefix = b.parcelId + "/" + b.family + "/";
    const placed = new Map(b.parts.map((p) => [p.id.slice(prefix.length), p]));
    const visibleRooms=new Set(model.walls.filter(wall=>wall.exterior).flatMap(wall=>wall.openings
      .filter(opening=>opening.type==="window"||opening.type==="door"||opening.type==="passage")
      .flatMap(opening=>opening.connects)));
    const hiddenWalls=new Set(model.walls.filter(wall=>!wall.exterior&&wall.rooms.length&&
      wall.rooms.every(room=>!visibleRooms.has(room))).map(wall=>wall.id));
    model.parts = model.parts.filter((p) => placed.has(p.id));
    const indoor=(p:typeof model.parts[number])=>p.kind==="wall"&&!!p.wallId&&hiddenWalls.has(p.wallId);
    for (const batch of frameFinishPlan(model,{slabContacts:false,rotatedContacts:false})) {
      if (batch.contactOnly) continue;
      const textureId = batch.role === "facade" || batch.role === "roof" ? b.materials[batch.role] : undefined;
      const key = textureId ? batch.key + "/" + textureId : batch.key;
      const group = groups.get(key) ?? {
        geometry: batch.geometry,
        role: batch.role,
        textureId,
        parts: [],
      };
      for(const p of batch.parts){
        const part=placed.get(p.id)!;
        if(indoor(p)){
          const indoorKey=key+"/indoor/"+index;
          const indoor=groups.get(indoorKey)??{geometry:batch.geometry,role:batch.role,parts:[],indoorBuilding:index};
          indoor.parts.push(part);
          groups.set(indoorKey,indoor);
        }else group.parts.push(part);
      }
      if(group.parts.length)groups.set(key,group);
    }
    const buildingPanes = b.parts.filter(p => p.joineryKind === "glass");
    if (b.family==="house") {
      drapes.push(...windowDrapes(buildingPanes,b.seed));
      const rooms=model.rooms.map(room=>({
        room,level:roomLevel(room.id,model),
        center:transform([(room.x0+room.x1-model.width)/2000,0,(room.z0+room.z1-model.depth)/2000], b.origin,b.yaw),
        lit:seedOf(b.seed,room.id+"/evening")%100<48,
      }));
      for (const pane of buildingPanes) {
        if ((pane.level??0)<0) continue;
        const [x,y,z]=pane.center;
        const distance=(r:typeof rooms[number])=>Math.hypot(x-r.center[0],z-r.center[2]);
        const nearest=rooms.filter(r=>r.level===(pane.level??0)).sort((a,b)=>distance(a)-distance(b))[0];
        if (!nearest?.lit) continue;
        const yaw=pane.yaw??0, nx=-Math.sin(yaw), nz=Math.cos(yaw);
        const depth=Math.sign((nearest.center[0]-x)*nx+(nearest.center[2]-z)*nz)*0.55;
        litRooms.push({...pane,center:[x+nx*depth,y,z+nz*depth],
          size:[pane.size[0]+0.55,pane.size[1]+0.34,0.018]});
      }
    }
    glass.push(...glassFacades(buildingPanes));
    for (const p of b.parts) {
      if (p.joineryKind === "glass") {
        panes.push(p);
        continue;
      }
      if (!p.joineryKind && isFinishedPart(p)) continue;
      const distantEntry = p.entryHinge && p.id.endsWith(":panel");
      const key = ["plain", distantEntry ? "exterior-door-panel" : p.joineryKind ?? p.kind, p.shape ?? "cube"].join("/");
      const group = groups.get(key) ?? {
        geometry: p.shape ? prismGeometry(p.shape) : "cube",
        parts: [],
      };
      group.parts.push(p);
      groups.set(key, group);
    }
  }
  litRooms.sort((a,b)=>Number(!!a.hideInBasementSection)-Number(!!b.hideInBasementSection));
  // Bake the same exposed faces into one draw per finish for the distant quarter.
  // The shared world-space projection keeps the masonry scale and roof pitch.
  const byFinish=new Map<string,{role:"facade"|"roof";plan:FrameBatch[]}>();
  for(const g of groups.values()){
    if(!g.textureId || (g.role!=="facade" && g.role!=="roof") || g.geometry==="cube")continue;
    const bucket=byFinish.get(g.textureId) ?? {role:g.role,plan:[]};
    bucket.plan.push({key:g.textureId,geometry:g.geometry,role:g.role,parts:g.parts});
    byFinish.set(g.textureId,bucket);
  }
  const shells=[...byFinish].map(([textureId,{role,plan}])=>{
    const chunks=compileStaticBatches(plan);
    const mesh=mergeGeometry(chunks.map(c=>c.geometry as MeshData));
    const geometry={positions:new Float32Array(mesh.positions),normals:new Float32Array(mesh.normals),
      uvs:new Float32Array(mesh.uvs),indices:new Uint32Array(mesh.indices)};
    return {textureId,role,geometry};
  });
  return { groups: neighborhoodContactGroups(world,[...groups.values()]), shells, panes, glass, litRooms, drapes };
}

/** Remove shared, permanently covered faces from existing opaque batches. */
export function neighborhoodContactGroups(world:World,groups:FinishGroup[]):FinishGroup[]{
  const structural=(group:FinishGroup)=>group.indoorBuilding===undefined&&
    !["roof","timber","joinery","terrace"].includes(group.role??"");
  const eligible=(part:WorldBuildingPart)=>!part.shape&&!part.joineryKind&&!part.entryHinge&&part.group!=="terrace"&&
    ["wall","beam","column","joint","floor","ceiling"].includes(part.kind);
  const visible=new Set(groups.filter(structural).flatMap(group=>group.parts.filter(eligible).map(part=>part.id)));
  const masks=new Map<string,number>();
  for(const building of world.buildings){
    const parts=building.parts.filter(part=>visible.has(part.id));
    const section=new Set(parts.filter(part=>part.hideInBasementSection));
    for(const [part,mask] of structuralContactMasks(parts,(owner,support)=>section.has(owner)||!section.has(support)))masks.set(part.id,mask);
  }
  return groups.flatMap(group=>{
    if(!structural(group)||group.role==="facade")return [group];
    const parts=group.parts.filter(part=>masks.get(part.id)!==0);
    if(!parts.length)return [];
    const mask=parts.reduce((visible,part)=>visible|(masks.get(part.id)??63),0);
    if(mask===63)return [parts.length===group.parts.length?group:{...group,parts}];
    const geometry=group.geometry;
    if(geometry==="cube")return [{...group,parts,geometry:townContactGeometry(mask)}];
    if(!geometry.indices||!geometry.normals)return [{...group,parts}];
    const indices=Array.from(geometry.indices),normals=geometry.normals;
    const kept=indices.filter((_,index)=>{
      const offset=indices[index-index%3]*3;
      const [x,y,z]=[normals[offset],normals[offset+1],normals[offset+2]];
      const side=z<-.999?0:z>.999?1:x<-.999?2:x>.999?3:y<-.999?4:y>.999?5:undefined;
      return side===undefined||Boolean(mask&(1<<side));
    });
    return kept.length?[{...group,parts,geometry:{...geometry,indices:kept}}]:[];
  });
}
