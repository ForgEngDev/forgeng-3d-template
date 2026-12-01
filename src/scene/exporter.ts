import {CURTAIN_WALL} from './curtainWall.ts';
import {partMatrix,type BuildingPart} from './buildingData.ts';
import {prismGeometry} from './shapes.ts';
import {leafMatrix,type JoineryData} from './joineryData.ts';
import type {OpeningController} from './openingController.ts';
import type {SiteModel} from './siteData.ts';
import type {LiftController} from './lifts.ts';
import {surface,rgb,joinerySurface,type JoineryMaterial,type Finish} from './materials.ts';
import type {GeometryData} from 'forgeng';
export function cubeGeometry():GeometryData {
 const vertices=[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]],faces=[[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2]],positions:number[]=[],normals:number[]=[],indices:number[]=[];
 for(const f of faces){const a=vertices[f[0]],b=vertices[f[1]],c=vertices[f[2]],u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],start=positions.length/3;for(const i of f){positions.push(...vertices[i]);normals.push(...n);}indices.push(start,start+1,start+2,start,start+2,start+3);}
 return {positions,normals,indices};
}
function bake(g:GeometryData,m:ArrayLike<number>):GeometryData {
 const p=Array.from(g.positions),idx=Array.from(g.indices??p.map((_,i)=>i).filter(i=>i<p.length/3)),positions:number[]=[],normals:number[]=[];
 for(let i=0;i<idx.length;i+=3){const tri=idx.slice(i,i+3).map(j=>{const [x,y,z]=p.slice(j*3,j*3+3);return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];});const [a,b,c]=tri,u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);for(const q of tri){positions.push(...q);normals.push(...n.map(v=>v/len));}}
 return {positions,normals};
}
export function exportGLB(model:SiteModel,joinery:JoineryData,openings:OpeningController,lifts:LiftController,finish:Finish,parts=model.parts,includeJoinery=true,joineryMaterial:JoineryMaterial='plastic'):Uint8Array {
 const doc:any={asset:{version:'2.0',generator:'MODUL / ForgeNG v0.11',extras:{units:'metres',family:model.family??'house',seed:model.seed,settings:model.settings}},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[],animations:[]};
 const chunks:Uint8Array[]=[],materials=new Map<string,number>(),meshes=new Map<string,number>(),geometries=new Map<string,any>();let offset=0;
 function accessor(values:number[],components:number,type='FLOAT',target?:number){const array=type==='UINT'?new Uint32Array(values):new Float32Array(values),bytes=new Uint8Array(array.buffer);const view=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...(target?{target}:{})});chunks.push(bytes);offset+=bytes.length;const min=Array(components).fill(Infinity),max=Array(components).fill(-Infinity);Array.from(array).forEach((v,i)=>{min[i%components]=Math.min(min[i%components],v);max[i%components]=Math.max(max[i%components],v);});const result=doc.accessors.length;doc.accessors.push({bufferView:view,componentType:type==='UINT'?5125:5126,count:values.length/components,type:components===1?'SCALAR':components===3?'VEC3':'VEC4',min,max});return result;}
 function material(kind:string,p?:BuildingPart,curtain=false){const s=curtain?{color:CURTAIN_WALL.glass,roughness:CURTAIN_WALL.roughness,metallic:CURTAIN_WALL.metallic}:finish!=='construction'&&(kind==='door'||kind==='sash'||kind==='frame'&&p?.openingId)?joinerySurface(joineryMaterial):surface(kind as any,finish,p),key=JSON.stringify(s)+kind;if(materials.has(key))return materials.get(key)!;const id=doc.materials.length;doc.materials.push({name:kind,pbrMetallicRoughness:{baseColorFactor:[...rgb(s.color),kind==='glass'?(curtain?CURTAIN_WALL.opacity:.26):1],metallicFactor:s.metallic,roughnessFactor:s.roughness},...(kind==='glass'?{alphaMode:'BLEND',doubleSided:true}:{} )});materials.set(key,id);return id;}
 function geometry(key:string,g:GeometryData){if(geometries.has(key))return geometries.get(key);const primitive:any={attributes:{POSITION:accessor(Array.from(g.positions),3,'FLOAT',34962),NORMAL:accessor(Array.from(g.normals!),3,'FLOAT',34962)}};if(g.indices)primitive.indices=accessor(Array.from(g.indices),1,'UINT',34963);geometries.set(key,primitive);return primitive;}
 function mesh(shape:string,mat:number,g?:GeometryData){const key=shape+':'+mat;if(meshes.has(key))return meshes.get(key)!;const id=doc.meshes.length;doc.meshes.push({primitives:[{...geometry(shape,g??(shape==='cube'?cubeGeometry():prismGeometry(shape as any))),material:mat}]});meshes.set(key,id);return id;}
 function node(n:any,parent?:number){const i=doc.nodes.length;doc.nodes.push(n);if(parent===undefined)doc.scenes[0].nodes.push(i);else(doc.nodes[parent].children??=[]).push(i);return i;}
 function animation(name:string,channels:{node:number;path:string;values:number[];components:number}[],duration:number){const input=accessor([0,duration],1);doc.animations.push({name,samplers:channels.map(c=>({input,output:accessor(c.values,c.components),interpolation:'LINEAR'})),channels:channels.map((c,i)=>({sampler:i,target:{node:c.node,path:c.path}}))});}
 for(const p of parts){const transform=partMatrix(p,0),shear=!!p.basis||!!p.shearYx,shape=p.shape??'cube',g=shear?bake(shape==='cube'?cubeGeometry():prismGeometry(shape),transform):undefined;node({name:p.id,mesh:mesh(shear?'baked:'+p.id:shape,material(p.kind,p),g),...(shear?{}:{matrix:Array.from(transform)}),extras:{kind:p.kind,level:p.level,collider:'solid'}});}
 if(includeJoinery)for(const d of joinery.openings){const channels:{node:number;path:string;values:number[];components:number}[]=[];
  for(const leaf of d.leaves){const angle=openings.getAngle(d.id),yaw=(a:number)=>-Math.atan2(leaf.along[2]*Math.cos(a)+leaf.outward[2]*Math.sin(a),leaf.along[0]*Math.cos(a)+leaf.outward[0]*Math.sin(a)),q=(a:number)=>[0,Math.sin(yaw(a)/2),0,Math.cos(yaw(a)/2)],root=node({name:leaf.id,translation:leaf.pivot,rotation:q(angle),extras:{openingId:d.id,fixed:!!d.fixed,maxAngle:d.maxAngle,collider:{size:[leaf.width,leaf.height,leaf.thickness],center:[leaf.width/2,leaf.height/2,0]}}});
   for(const p of joinery.pieces.filter(p=>p.leafId===leaf.id))node({name:p.id,mesh:mesh('cube',material(p.kind,undefined,p.kind==='glass'&&d.glazing==='curtain')),translation:p.local,scale:p.size},root);
   if(!d.fixed)channels.push({node:root,path:'rotation',values:[...q(0),...q(d.maxAngle)],components:4});
  }if(channels.length)animation('open:'+d.id,channels,d.duration);
 }
 if(includeJoinery){const dynamic=lifts.parts();for(const d of lifts.definitions){const state=lifts.states.find(s=>s.id===d.id)!,root=node({name:d.id+':cabin',translation:[0,state.y,0],extras:{lift:d}});
  const doorNodes:{node:number;closed:number[];open:number[];level:number|null}[]=[];
  for(const p of dynamic.filter(p=>p.id.startsWith(d.id+':'))){
   const cabin=p.id.includes(':cabin'),yaw=-(p.yaw??0),translation=[p.center[0],p.center[1]-(cabin?state.y:0),p.center[2]];
   const index=node({name:p.id,mesh:mesh('cube',material(p.kind,p)),translation,rotation:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],scale:p.size,extras:{collider:'solid'}},cabin?root:undefined);
   if(p.id.includes('cabin-door')||p.id.includes('landing-door')){
    const side=p.id.endsWith('-1')?-1:1,n=cabin?null:p.level!,amount=cabin||n===state.level&&state.phase!=='moving'?state.door:0,dx=side*d.doorWidth/2*Math.cos(d.yaw),dz=side*d.doorWidth/2*Math.sin(d.yaw);
    const closed=[translation[0]-dx*amount,translation[1],translation[2]-dz*amount];doorNodes.push({node:index,closed,open:[closed[0]+dx,closed[1],closed[2]+dz],level:n});
   }
  }
  for(let n=d.first;n<=d.last;n++)animation('lift-doors:'+d.id+':'+n,doorNodes.filter(p=>p.level===null||p.level===n).map(p=>({node:p.node,path:'translation',values:[...p.closed,...p.open],components:3})),1.1);
  animation('travel:'+d.id,[{node:root,path:'translation',values:[0,d.ground+d.first*d.pitch,0,0,d.ground+d.last*d.pitch,0],components:3},...doorNodes.map(p=>({node:p.node,path:'translation',values:[...p.closed,...p.closed],components:3}))],Math.max(1,(d.last-d.first)*d.pitch/6));
 }}
 if(!doc.animations.length)delete doc.animations;
 doc.buffers.push({byteLength:offset});const text=new TextEncoder().encode(JSON.stringify(doc)),jsonLength=Math.ceil(text.length/4)*4,binLength=Math.ceil(offset/4)*4,total=12+8+jsonLength+8+binLength,result=new Uint8Array(total),view=new DataView(result.buffer);view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,total,true);view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);result.fill(32,20,20+jsonLength);result.set(text,20);view.setUint32(20+jsonLength,binLength,true);view.setUint32(24+jsonLength,0x004e4942,true);let cursor=28+jsonLength;for(const c of chunks){result.set(c,cursor);cursor+=c.length;}return result;
}
export function exportRecipe(model:SiteModel,joinery:JoineryData,openings:OpeningController,lifts:LiftController,finish:Finish,joineryMaterial:JoineryMaterial='plastic'){return {schema:'forgeng-building',version:1,generator:'0.11',units:{geometry:'m',openings:'m',lifts:'m',rooms:'mm',settingsLengths:'mm',area:'m2',angles:'rad'},preset:model.presetId,seed:model.seed,settings:model.settings,finish,joineryMaterial,rooms:model.rooms,circulation:model.circulation,openings:joinery.openings,joineryPieces:joinery.pieces,openingState:openings.snapshot(),liftDefinitions:lifts.definitions,liftState:lifts.snapshot(),parts:model.parts};}
export function saveDownload(data:Uint8Array|string,name:string,type:string){const blob=new Blob([typeof data==='string'?data:data.buffer as ArrayBuffer],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
