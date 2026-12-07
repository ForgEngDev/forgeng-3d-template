import type {GeometryData} from "forgeng";
import {structuralContactMasks} from "../../src/scene/frameFinish.ts";
import type {TownPart} from "./townArchitecture.ts";

const full=63;
// Reuse a few common face combinations across the entire town so minor
// triangle savings do not create a separate draw for every possible mask.
const masks=[0,3,12,48,15,51,60,full];
const structural=(part:TownPart)=>!part.face&&!part.liningFace&&!part.collisionOnly&&
  (!part.finish||part.finish==="plain")&&!part.shape&&
  ["wall","beam","column","joint","floor","ceiling"].includes(part.kind);

export function bakeTownContacts(parts:TownPart[]):TownPart[]{
  const inside=parts.filter(structural);
  const outside=inside.filter(part=>!part.indoor);
  const inner=structuralContactMasks(inside);
  const outer=outside.length===inside.length?inner:structuralContactMasks(outside);
  const sharedMask=(mask:number)=>masks.find(candidate=>(candidate&mask)===mask)??full;
  return parts.map(part=>{
    const a=sharedMask(outer.get(part)??full),b=sharedMask(inner.get(part)??full);
    return a===full&&b===full?part:{...part,contactMasks:[a,b]};
  });
}

export function townContactGeometry(mask:number):GeometryData {
  // Match ForgeNG's unit cube winding and UVs. The bit numbers come from
  // the contact solver, which orders its cube faces differently.
  const faces=[
    [1,[0,0,1],[-1,-1,1,1,-1,1,1,1,1,-1,1,1]],
    [0,[0,0,-1],[1,-1,-1,-1,-1,-1,-1,1,-1,1,1,-1]],
    [5,[0,1,0],[-1,1,1,1,1,1,1,1,-1,-1,1,-1]],
    [4,[0,-1,0],[-1,-1,-1,1,-1,-1,1,-1,1,-1,-1,1]],
    [3,[1,0,0],[1,-1,1,1,-1,-1,1,1,-1,1,1,1]],
    [2,[-1,0,0],[-1,-1,-1,-1,-1,1,-1,1,1,-1,1,-1]],
  ] as const;
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
  for(const [bit,normal,vertices] of faces){
    if(!(mask&(1<<bit)))continue;
    const first=positions.length/3;
    positions.push(...vertices.map(value=>value/2));
    normals.push(...normal,...normal,...normal,...normal);
    uvs.push(0,0,1,0,1,1,0,1);
    indices.push(first,first+1,first+2,first,first+2,first+3);
  }
  return {positions,normals,uvs,indices};
}
