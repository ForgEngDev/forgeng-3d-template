import type {GeometryData} from "forgeng";
import type {BlockGround} from "./blockGround.ts";
import type {V3} from "./contracts.ts";
import type {IslandSectorManifest,IslandSectorEntry} from "./islandSectors.ts";

export interface OpeningHeightfield {
  sectorManifest?:string;
  n:number; step:number; west:number; north:number;
  heights:Int16Array; colors:Uint8Array; waterLevels:Int16Array; roadCover?:Uint8Array; trails?:V3[][]; groundBlocks?:BlockGround;
}

const linear=Float32Array.from({length:256},(_,c)=>c<11?c/3294.6:((c/255+.055)/1.055)**2.4);
type RoadFragment={positions:number[];normals:number[];colors:number[];indices:number[]};

function clipPlane(vertices:V3[],axis:0|2,edge:number,sign:number){
  const out:V3[]=[];
  let previous=vertices.at(-1)!;
  for(const current of vertices){
    const from=(previous[axis]-edge)*sign,to=(current[axis]-edge)*sign;
    if((from<0)!==(to<0)){
      const t=from/(from-to);
      out.push([previous[0]+t*(current[0]-previous[0]),previous[1]+t*(current[1]-previous[1]),previous[2]+t*(current[2]-previous[2])]);
    }
    if(to>=0)out.push(current);
    previous=current;
  }
  return out;
}

/** Clip long road ribbons at the same boundaries as their terrain. */
export function backdropRoads(roads:GeometryData|undefined,manifest:IslandSectorManifest){
  const result=new Map<string,RoadFragment>();
  if(!roads?.indices)return result;
  const {indices,positions,colors}=roads,{originX,originZ,span}=manifest;
  for(let i=0;i<indices.length;i+=3){
    const triangle:V3[]=[];
    for(let j=0;j<3;j++){const v=3*indices[i+j];triangle.push([positions[v],positions[v+1],positions[v+2]]);}
    const cols=triangle.map(p=>Math.floor((p[0]-originX)/span)),rows=triangle.map(p=>Math.floor((p[2]-originZ)/span));
    for(let row=Math.min(...rows);row<=Math.max(...rows);row++)for(let col=Math.min(...cols);col<=Math.max(...cols);col++){
      const left=originX+col*span,top=originZ+row*span;
      let part=clipPlane(triangle,0,left,1);
      part=clipPlane(part,0,left+span,-1);part=clipPlane(part,2,top,1);part=clipPlane(part,2,top+span,-1);
      if(part.length<3)continue;
      const key=col+"_"+row;
      let mesh=result.get(key);
      if(!mesh){mesh={positions:[],normals:[],colors:[],indices:[]};result.set(key,mesh);}
      const base=mesh.positions.length/3,at=indices[i]*4;
      for(const point of part){mesh.positions.push(...point);mesh.normals.push(0,1,0);mesh.colors.push(colors?.[at]??.14,colors?.[at+1]??.15,colors?.[at+2]??.14,1);}
      for(let j=1;j+1<part.length;j++)mesh.indices.push(base,base+j,base+j+1);
    }
  }
  return result;
}

export function backdropGeometry(data:OpeningHeightfield,span:number,entry:Pick<IslandSectorEntry,"col"|"row">){
  const cells=span/data.step,side=cells+1,count=side*side;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3),uvs=new Float32Array(count*2);
  const landFaces:number[]=[],waterFaces:number[]=[];
  let roadTint:Float32Array|undefined;
  const submerged=(k:number)=>data.heights[k]<=data.waterLevels[k];
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=entry.col*cells+i,z=entry.row*cells+j,id=j*side+i,src=z*data.n+x;
    const west=x===0,east=x===data.n-1,north=z===0,south=z===data.n-1;
    const wx=data.west+x*data.step+(west?-18000:east?18000:0);
    const wz=data.north+z*data.step+(north?-18000:south?18000:0);
    positions[id*3]=wx;positions[id*3+1]=data.heights[src]/8-(submerged(src)?.5:0);positions[id*3+2]=wz;
    uvs[id*2]=wx/16;uvs[id*2+1]=wz/16;
    const dx=(data.heights[src-(west?0:1)]-data.heights[src+(east?0:1)])/(16*data.step);
    const dz=(data.heights[src-(north?0:data.n)]-data.heights[src+(south?0:data.n)])/(16*data.step);
    const mag=Math.hypot(dx,1,dz);
    normals[id*3]=dx/mag;normals[id*3+1]=1/mag;normals[id*3+2]=dz/mag;
    const pavement=data.roadCover?.[src]??0;
    if(pavement&&!submerged(src)){
      // Preserve the landscape atlas on unpaved vertices. The filtered coverage
      // follows the relief and interpolates continuously across backdrop tiles.
      roadTint??=new Float32Array(count*4).fill(1);
      const weight=pavement/255;
      roadTint[id*4]=1-.58*weight;
      roadTint[id*4+1]=1-.65*weight;
      roadTint[id*4+2]=1-.54*weight;
    }
    if(i===cells||j===cells)continue;
    const wet=+submerged(src)+ +submerged(src+1)+ +submerged(src+data.n)+ +submerged(src+data.n+1);
    if(wet<4)landFaces.push(id,id+side,id+1,id+1,id+side,id+side+1);
    if(wet>0)waterFaces.push(id,id+side,id+1,id+1,id+side,id+side+1);
  }
  let water:GeometryData|undefined;
  if(waterFaces.length){
    const p=positions.slice(),c=new Float32Array(count*4),n=new Float32Array(count*3);
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const id=j*side+i,src=(entry.row*cells+j)*data.n+entry.col*cells+i;
      p[3*id+1]=data.waterLevels[src]/8;n[3*id+1]=1;
      if(submerged(src)){
        c[id*4]=linear[data.colors[3*src]];c[id*4+1]=linear[data.colors[3*src+1]];c[id*4+2]=linear[data.colors[3*src+2]];
      }else {c[id*4]=.11;c[id*4+1]=.29;c[id*4+2]=.34;}
      c[id*4+3]=1;
    }
    water={positions:p,normals:n,colors:c,indices:Uint16Array.from(waterFaces)};
  }
  return {coarse:{positions,normals,uvs,colors:roadTint,indices:Uint16Array.from(landFaces)},water};
}
