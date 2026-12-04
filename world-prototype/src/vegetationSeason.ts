import type {GeometryData} from "forgeng";
import type {PlantKind} from "./planting.ts";
import type {PlantSurface} from "./plantModels.ts";

export type Season = "spring" | "summer" | "autumn" | "winter";
export function readSeason(value:string|null):Season {
  return value==="spring" || value==="autumn" || value==="winter" ? value : "summer";
}

export function deciduous(kind:PlantKind){
  return kind==="cherry" || kind==="hornbeam" || kind==="alderA" || kind==="alderB" || kind==="poplar" || kind==="willow" || kind==="oak" || kind==="beech" || kind==="birch";
}

type Tint=[number,number,number];
type SeasonalGeometry=GeometryData & {skipTangentGeneration:boolean};
const autumn:Partial<Record<PlantKind,Tint>>={
  hornbeam:[1.95,.76,.38],alderA:[1.55,.86,.54],alderB:[1.36,.89,.62],
  willow:[2.4,.94,.66],poplar:[3.1,.89,.42],cherry:[2.05,.58,.48],
  oak:[1.85,.78,.45],beech:[2.12,.71,.37],birch:[2.31,1.02,.52],
};
export function seasonalLeafColor(mesh:GeometryData,kind:PlantKind,season:Season):GeometryData {
  if(season==="summer")return mesh;
  const filter:Tint=deciduous(kind)
    ? season==="autumn" ? autumn[kind]! : [1.12,1.22,.77]
    : season==="spring" ? [1.01,1.1,.92] : [1.07,.92,.90];
  const colors=Float32Array.from(mesh.colors ?? new Float32Array(mesh.positions.length/3*4).fill(1),
    (value,index)=>index%4===3 ? value : value*filter[index%4]);
  return {...mesh,colors};
}

/** Bare silhouettes are inexpensive enough to keep beyond the detailed tiers. */
export function bareTree(kind:PlantKind):SeasonalGeometry {
  const positions:number[]=[],normals:number[]=[],indices:number[]=[];
  function branch(y:number,angle:number,width:number,x:number,tipY:number,z:number){
    const first=positions.length/3,sx=Math.cos(angle)*width,sz=Math.sin(angle)*width;
    positions.push(sx,y,sz,-sx,y,-sz,x,tipY,z);
    for(let i=0;i<3;i++)normals.push(-Math.sin(angle)*.8,.6,Math.cos(angle)*.8);
    indices.push(first,first+1,first+2);
  }
  branch(0,0,.033,0,.96,0);
  branch(0,Math.PI/2,.033,0,.96,0);
  const radius=kind==="poplar"?.16:kind==="willow"?.39:kind==="alderA" || kind==="alderB"?.3:.38;
  for(let i=0;i<8;i++){
    const azimuth=i*2.399963,reach=radius*(1-.058*i),y=.36+i*.048;
    const tip=y+(kind==="willow" ? .19 : kind==="poplar" ? .28 : .23);
    const x=Math.cos(azimuth)*reach,z=Math.sin(azimuth)*reach;
    branch(y,azimuth+Math.PI/2,.012,x,tip,z);
  }
  return {positions,normals,indices,skipTangentGeneration:true};
}

/** Keep small blossoms distributed through the existing crown when the legacy API supplies its mesh. */
export function cherryBloom(mesh:GeometryData,middle:boolean):SeasonalGeometry {
  const positions:number[]=[],normals:number[]=[],indices:number[]=[],colors:number[]=[];
  const source=mesh.indices, p=mesh.positions;
  const triangles=(source?.length ?? 0)/3, stride=Math.max(1,Math.ceil(triangles/(middle?72:200)));
  for(let face=0;face<triangles;face+=stride){
    const a=source![face*3]*3,b=source![face*3+1]*3,c=source![face*3+2]*3;
    const x=(p[a]+p[b]+p[c])/3,y=(p[a+1]+p[b+1]+p[c+1])/3,z=(p[a+2]+p[b+2]+p[c+2])/3;
    const size=middle?.024:.014,heading=face*2.399963,first=positions.length/3;
    positions.push(x,y,z);normals.push(0,1,0);colors.push(.79,.34,.47,1);
    for(let i=0;i<10;i++){
      const angle=heading+i*Math.PI/5,d=size*(i%2?.53:1);
      positions.push(x+d*Math.cos(angle),y+d*.55,z+d*Math.sin(angle));
      normals.push(0,1,0);colors.push(.99,.74,.80,1);
      indices.push(first,first+1+(i+1)%10,first+1+i);
    }
  }
  return {positions,normals,indices,colors,skipTangentGeneration:true};
}

export function seasonNativeSurface(surface:PlantSurface,season:Season):PlantSurface[] {
  if(season==="summer")return [surface];
  const {kind,mesh,texture,far,middle}=surface;
  if(far && deciduous(kind) && season==="winter")return [{...surface,mesh:bareTree(kind),texture:undefined,color:"#7a6956"}];
  if(far && kind==="cherry" && season==="spring"){
    const trunk=bareTree(kind);
    const positions=Array.from(trunk.positions),normals=Array.from(trunk.normals!),indices=Array.from(trunk.indices!);
    const colors=new Array<number>(positions.length/3).fill(0).flatMap(()=>[.23,.16,.12,1]);
    for(let i=0;i<5;i++){
      const angle=i*2.399963,reach=i===0?0:.18,x=Math.cos(angle)*reach,z=Math.sin(angle)*reach;
      const y=i===0?.85:.57+i*.045,r=i===0?.18:.16,start=positions.length/3;
      positions.push(x-r,y,z,x+r,y,z,x,y,z-r,x,y,z+r,x,y+r*.73,z,x,y-r*.62,z);
      normals.push(-1,0,0,1,0,0,0,0,-1,0,0,1,0,1,0,0,-1,0);
      indices.push(...[0,4,3,3,4,1,1,4,2,2,4,0,3,5,0,1,5,3,2,5,1,0,5,2].map(vertex=>start+vertex));
      for(let j=0;j<6;j++)colors.push(.99,.63+j*.025,.72+j*.02,1);
    }
    const blossom:SeasonalGeometry={positions,normals,indices,colors,skipTangentGeneration:true};
    return [{...surface,texture:undefined,mesh:blossom}];
  }
  if(far){
    const color=deciduous(kind)
      ? season==="autumn" ? kind==="cherry"?"#ff9787":kind==="alderB"?"#ffdcac":"#ffba80"
        : kind==="cherry" ? "#ffd0de" : "#f2ffe1"
      : season==="winter"?"#ebeee0":"#ffffff";
    return [{...surface,color}];
  }
  if(texture==="botanical" && (kind==="willow" || kind==="poplar")){
    if(season==="winter"){
      const tile=kind==="willow"?17:18, uv=mesh.uvs!;
      const index=Array.from(mesh.indices ?? []);
      const wood=(v:number)=>Math.floor(uv[2*v]*8)+8*Math.floor(uv[2*v+1]*8)===tile;
      const indices=index.filter((_,i)=>{const j=i-i%3;return wood(index[j])&&wood(index[j+1])&&wood(index[j+2]);});
      return indices.length?[{...surface,mesh:{...mesh,indices}}]:[{...surface,mesh:bareTree(kind),texture:undefined,color:"#7a6956"}];
    }
  }
  if(texture!=="canopy" && texture!=="boxwood" && texture!=="botanical")return [surface];
  if(deciduous(kind) && season==="winter")return [];
  if(kind==="cherry" && season==="spring" && texture==="canopy")
    return [{...surface,mesh:cherryBloom(mesh,!!middle),texture:undefined}];
  return [{...surface,mesh:seasonalLeafColor(mesh,kind,season)}];
}

export function groundSeasonTint(season:Season,flowers=false):Tint {
  if(flowers)return season==="autumn"?[1,.76,.66]:[1,1,1];
  if(season==="spring")return [.91,1.18,.87];
  if(season==="autumn")return [1.19,.88,.62];
  if(season==="winter")return [1.34,.83,.57];
  return [1,1,1];
}
