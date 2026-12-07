import type {GeometryData,InstancedMesh,Scene} from "forgeng";
import type {Place} from "./quayFrontage.ts";
import type {V3} from "./contracts.ts";
import type {GardenSoil} from "./quayGardens.ts";
import {setInstanceMatrix} from "../../src/scene/instances.ts";
declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number;RENDER_ATTACHMENT:number};
type Batch=(g:GeometryData|"cube",layer:"roads"|"buildings",color:string,poses?:Float32Array[],colors?:string[],shadow?:boolean)=>Promise<InstancedMesh|undefined>;
export function rightGrip(positions:Float32Array){
  let low=Infinity;
  for(let i=0;i<positions.length;i+=3)if(positions[i]>.16&&positions[i+1]>.45&&positions[i+1]<1.18)low=Math.min(low,positions[i+1]);
  let x=0,y=0,z=0,n=0;
  for(let i=0;i<positions.length;i+=3)if(positions[i]>.16&&positions[i+1]>=low&&positions[i+1]<low+.065){
    x+=positions[i];y+=positions[i+1];z+=positions[i+2];n++;
  }
  return n?[x/n,y/n+.018,z/n]:[.30,.78,0];
}
export function handPosition(out:V3,m:Float32Array,p:number[]){
  for(let k=0;k<3;k++)out[k]=m[12+k]+m[k]*p[0]+m[k+4]*p[1]+m[k+8]*p[2];
}
type Host=NonNullable<ReturnType<typeof import("./quayHotel.ts").quayHotel>>;
export async function quayPaving(hotel:Host,batch:Batch,floor?:(x:number,z:number,h:number)=>number|undefined,ground?:GardenSoil){
  const pos:number[]=[],n:number[]=[],indices:number[]=[],col:number[]=[];
  function carpet(p:Place,lo:number,hi:number,depth:number){
    for(let j=0;j<Math.ceil(depth/.55);j++)for(let i=-1;i<Math.ceil((hi-lo)/1.05);i++){
      const left=Math.max(lo,lo+i*1.05+(j%2)*.525),right=Math.min(hi,lo+(i+1)*1.05+(j%2)*.525);
      if(right-left<.04)continue;
      const start=pos.length/3,variation=.93+.07*Math.sin(11*i+17*j),v=-.13-.55*j;
      for(const [x,z] of [[left+.009,v-.009],[right-.009,v-.009],[right-.009,v-.542],[left+.009,v-.542]]){
        const pt=p.point(x,.018,z),surface=floor?.(pt[0],pt[2],pt[1]);
        if(surface!==undefined&&Math.abs(surface-pt[1])<1.4)pt[1]=surface+.018;
        pos.push(...pt);n.push(0,1,0);col.push(.50*variation,.44*variation,.35*variation,1);
      }
      indices.push(start,start+1,start+2,start,start+2,start+3);
    }
  }
  carpet({point:hotel.point,yaw:hotel.site.yaw},-2.15,2.15,3.2);if(hotel.street.shops)carpet(hotel.street.shops,-6.4,6.4,3.1);
  if(ground){
    const offset=pos.length/3;
    for(const i of ground.indices)indices.push(offset+i);
    pos.push(...ground.positions);col.push(...ground.colors);
    for(let i=0;i<ground.positions.length;i+=3)n.push(0,1,0);
  }
  const mesh=await batch({positions:new Float32Array(pos),normals:new Float32Array(n),colors:new Float32Array(col),indices:new Uint32Array(indices)},"buildings","#ffffff",undefined,undefined,false);
  if(mesh)(mesh.getMaterial() as {setRoughness(v:number):void}).setRoughness(.94);
}
export async function quayContacts(hotel:Host,scene:Scene,batch:Batch){
  const g={positions:Float32Array.of(-1,0,1,1,0,1,1,0,-1,-1,0,-1),normals:Float32Array.of(0,1,0,0,1,0,0,1,0,0,1,0),
    uvs:Float32Array.of(0,0,1,0,1,1,0,1),indices:Uint32Array.of(0,1,2,0,2,3)};
  const poses=Array.from({length:8},()=>new Float32Array(16));
  function place(i:number,p:V3,yaw:number,w:number,d:number,grade=0){
    const m=poses[i],cs=Math.cos(yaw),sn=Math.sin(yaw);
    m[0]=w*cs;m[1]=w*grade;m[2]=w*sn;m[5]=1;m[8]=-d*sn;m[10]=d*cs;m[12]=p[0];m[13]=p[1]+.028;m[14]=p[2];m[15]=1;
  }
  function update(){
    const m=hotel.taxiPose,at=(x:number,z:number):V3=>[0,1,2].map(k=>m[12+k]+m[k]*x+m[k+8]*z) as V3;
    // Vehicle assets place the wheel origin just above the road surface.
    for(const [i,[x,z]] of [[-1.47,-.8],[-1.47,.8],[1.47,-.8],[1.47,.8],[0,0]].entries()){
      const p=at(x,z);p[1]-=.049;place(i,p,hotel.site.yaw,i===4?2.54:.49,i===4?1.1:.30,m[1]);
    }
    const {guest,baggage,motion}=hotel,sw=guest.moving?.14*Math.sin((guest.walkMetres??0)*6):0;
    for(const [i,offset] of [-.095,.095].entries()){
      const c=Math.cos(guest.heading),s=Math.sin(guest.heading),z=i?sw:-sw,p:V3=[guest.position[0]+c*offset+s*z,guest.position[1],guest.position[2]-s*offset+c*z];
      place(5+i,p,-guest.heading,motion.visible&&!motion.aboard?.115:0,.185);
    }
    place(7,baggage.position,-baggage.heading,motion.visible&&motion.t>=10.8?.24:0,.175);
  }
  update();const mesh=await batch(g,"roads","#ffffff",poses,undefined,false);if(!mesh)return;
  const device=scene.getEngine().getDevice(),size=64,bytes=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.min(1,Math.hypot((x+.5)/32-1,(y+.5)/32-1)),k=4*(y*size+x);
    bytes.set([30,25,22,Math.round(134*(1-r*r)**2)],k);
  }
  const tex=device.createTexture({size:[size,size],format:"rgba8unorm-srgb",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture:tex},bytes,{bytesPerRow:size*4},[size,size]);
  const decal=mesh as InstancedMesh&{setTransparent(b:boolean):void;setAlphaCutoff(v:number):void;refreshMaterialBindings():void};
  decal.setTransparent(true);decal.setAlphaCutoff(0);
  (mesh.getMaterial() as {setAlbedoTexture(v:GPUTextureView):void}).setAlbedoTexture(tex.createView());decal.refreshMaterialBindings();
  return {tex,update(){update();poses.forEach((m,i)=>setInstanceMatrix(mesh,i,m));}};
}
