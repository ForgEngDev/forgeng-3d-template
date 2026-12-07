import type {GeometryData,InstancedMesh} from "forgeng";
import type {Region} from "./region.ts";
import type {V3} from "./contracts.ts";
import {quayMatrix,type QuayBox} from "./quayVista.ts";
import {rgb} from "../../src/scene/materials.ts";

type Batch=(g:GeometryData,layer:"buildings",color:string,poses:Float32Array[],colors?:string[],shadow?:boolean)=>Promise<InstancedMesh|undefined>;
type Corner=[number,number,number]; // outward distance, height, ambient exposure
declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};

function builder(){
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
  function extrude(side:boolean,center:V3,span:number,profile:Corner[],tint:string){
    const vertex=(a:number,[r,h]:Corner):V3=>side?[center[0]+r,center[1]+h,center[2]+a]:[center[0]+a,center[1]+h,center[2]-r];
    const color=rgb(tint);
    function face(points:V3[],exposure:number[]){
      const [a,b,c]=points,ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
      const raw=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
      const len=Math.hypot(...raw),start=positions.length/3;
      for(let i=0;i<points.length;i++){positions.push(...points[i]);normals.push(...raw.map(v=>v/len));colors.push(...color,1);uvs.push(exposure[i],.5);}
      for(let i=1;i<points.length-1;i++)indices.push(start,start+i,start+i+1);
    }
    const l=-span/2,h=span/2;
    for(let i=0;i<profile.length;i++){
      const p=profile[i],q=profile[(i+1)%profile.length];
      face([vertex(l,p),vertex(l,q),vertex(h,q),vertex(h,p)],[p[2],q[2],q[2],p[2]]);
    }
    for(const [end,ring] of [[l,[...profile].reverse()],[h,profile]] as [number,Corner[]][])
      face(ring.map(p=>vertex(end,p)),ring.map(p=>p[2]));
  }
  const mesh=():GeometryData=>({positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Float32Array.from(colors),uvs:Float32Array.from(uvs),indices:Uint32Array.from(indices)});
  return {extrude,mesh};
}

const parcel="Cape North Avenue 14-2";
export function mareaTour(region:Region){
  const site=region.sites.find(s=>s.civicParcel===parcel);if(!site)return;
  const model=region.models[site.model],c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  const at=(x:number,y:number,z:number):V3=>[site.origin[0]+c*x-s*z,site.origin[1]+y,site.origin[2]+s*x+c*z];
  return (seconds:number)=>{
    const t=Math.min(1,Math.max(0,seconds/12)),f=t*t*(3-2*t),w=model.width,front=-model.depth/2;
    return {eye:at(w*(.11+.57*f),5.0+2.1*f,front-11+2*f),look:at(w*(.17+.28*f),7+.9*f,front)};
  };
}

export function mareaGeometry(region:Region,groups:QuayBox[][]){
  const site=region.sites.find(s=>s.civicParcel===parcel);if(!site)return;
  const parts=groups.flat().filter(b=>b.balcony);if(!parts.length)return;
  const stone=builder(),metal=builder(),c=Math.cos(site.yaw),s=Math.sin(site.yaw);
  for(const b of parts){
    const side=b.balcony!.startsWith("side"),slab=b.balcony!.endsWith("slab");
    const dx=b.center[0]-site.origin[0],dz=b.center[2]-site.origin[2];
    const center:V3=[c*dx+s*dz,b.center[1]-site.origin[1],-s*dx+c*dz];
    const span=b.size[side?2:0],r=b.size[side?0:2]/2,h=b.size[1]/2;
    const profile:Corner[]=slab?[[-r,-h,0],[r-.06,-h,.86],[r,-h+.06,1],[r,h,1],[-r,h,.18]]:
      [[-r,-h,.2],[r,-h,.83],[r,h,1],[-r,h,.94]];
    stone.extrude(side,center,span,profile,b.tint);
    if(slab){
      // Narrow stone reveal directly under the slab. Ambient contact fades down the masonry.
      const wall=side?region.models[site.model].width/2:-region.models[site.model].depth/2;
      const reveal:V3=side?[wall+.046,center[1]-h,center[2]]:[center[0],center[1]-h,wall-.046];
      stone.extrude(side,reveal,side?span:Math.min(span,region.models[site.model].width),[[-.04,-.28,.9],[.04,-.28,.9],[.04,0,.02],[-.04,0,.02]],b.tint);
    }else{
      const cap:V3=[center[0],center[1]+h,center[2]],edge=r+.049;
      metal.extrude(side,cap,span,[[-edge,0,1],[edge,0,1],[edge,.035,1],[edge-.045,.085,1],[-edge+.045,.085,1],[-edge,.035,1]],"#b8a181");
    }
  }
  return {stone:stone.mesh(),metal:metal.mesh(),pose:quayMatrix({center:site.origin,size:[1,1,1],yaw:site.yaw,tint:"#ffffff"})};
}

type Surface={setAOTexture(t:GPUTextureView):void;setTextureSampler(s:GPUSampler):void;setMetallic(v:number):void;setRoughness(v:number):void};
export async function mareaBalconies(region:Region,groups:QuayBox[][],device:GPUDevice,batch:Batch){
  const geometry=mareaGeometry(region,groups);if(!geometry)return;
  const stone=await batch(geometry.stone,"buildings","#ffffff",[geometry.pose]);
  const metal=await batch(geometry.metal,"buildings","#ffffff",[geometry.pose]);
  if(!stone||!metal)return;
  const pixels=new Uint8Array(64*4);
  for(let i=0;i<64;i++){const ao=.30+.70*(1-Math.exp(-2.4*i/63))/(1-Math.exp(-2.4));pixels.set([Math.round(255*ao),255,255,255],i*4);}
  const texture=device.createTexture({label:"Marea balcony ambient exposure",size:[64,1],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture},pixels,{bytesPerRow:256},[64,1]);
  const masonry=stone.getMaterial() as Surface,bronze=metal.getMaterial() as Surface;
  masonry.setAOTexture(texture.createView());masonry.setTextureSampler(device.createSampler({magFilter:"linear",minFilter:"linear"}));masonry.setRoughness(.88);
  bronze.setMetallic(.79);bronze.setRoughness(.26);
  for(const m of [stone,metal])(m as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();
  return texture;
}
