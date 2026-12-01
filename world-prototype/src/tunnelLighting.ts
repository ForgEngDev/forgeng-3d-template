import type {Scene,SpotLight,InstancedMesh} from "forgeng";
import type {V3} from "./contracts.ts";
import {motorwayHalfWidth} from "./motorwayFormation.ts";
import {motorwayPaintLayout} from "./motorwayPaintLayout.ts";
import {smooth} from "./math.ts";
declare const GPUTextureUsage:{readonly COPY_DST:number;readonly TEXTURE_BINDING:number};

export const lampPitch=motorwayPaintLayout.period, lampLength=2.7, lampHeight=6.56, lampLateral=(motorwayHalfWidth+.35)*.51;
export const liningContour=[[-1,-.22],[-1,4.65],[-.85,6.15],[-.56,6.65],[.56,6.65],[.85,6.15],[1,4.65],[1,-.22]] as const;

// Parametrize the inside by metres around the arch. This keeps vertical
// concrete surfaces and the ceiling from sharing a collapsed XZ projection.
const boreHalf=motorwayHalfWidth+.35;
const contour=liningContour.map(([x,y])=>[x*boreHalf,y]);
const arc=[0];
for(let i=1;i<contour.length;i++)arc.push(arc[i-1]+Math.hypot(contour[i][0]-contour[i-1][0],contour[i][1]-contour[i-1][1]));
const perimeter=arc.at(-1)!;
export const liningV=arc.map(s=>s/perimeter);

function lampBounce(station:number,x:number,y:number,nx:number,ny:number){
  let light=.005;
  const phase=station-Math.round(station/lampPitch)*lampPitch;
  for(const side of [-1,1])for(let k=-1;k<=1;k++){
    const dx=side*lampLateral-x,dy=lampHeight-.08-y,dz=k*lampPitch+lampLength/2-phase;
    const r2=dx*dx+dy*dy+dz*dz;
    light+=3.6*Math.max(0,(dx*nx+dy*ny)/Math.sqrt(Math.max(.02,r2)))/Math.max(5,r2);
  }
  return Math.min(.24,light);
}
/** Baked diffuse spill gives the entire bore a readable rhythm even when its
 * far-away emitters fall outside the small real-time light pool. */
export function liningTexel(s:number,v:number){
  const along=v*perimeter;
  let i=1;while(i<arc.length-1&&along>arc[i])i++;
  const a=contour[i-1],b=contour[i],length=arc[i]-arc[i-1],f=(along-arc[i-1])/length;
  const x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f;
  const nx=(b[1]-a[1])/length,ny=(a[0]-b[0])/length;
  const seam=(metres:number,pitch:number,width:number)=>{
    const p=metres/pitch;return Math.max(0,1-Math.abs(p-Math.round(p))*pitch/width);
  };
  const groove=Math.max(seam(s,5.25,.046),seam(along,1.52,.025)*.48);
  const kick=y<.55,crown=Math.max(0,-ny);
  const grain=Math.sin(Math.floor(s*90)*17.215+Math.floor(along*90)*71.125)*5823.793;
  const tone=(kick ? .29 : .64)-.21*crown-.055*groove+.045*((grain-Math.floor(grain))-.5);
  return {tone,bounce:lampBounce(s,x,y,nx,ny),skyVisibility:.11+.08*(1-crown),groove};
}

function texture(device:GPUDevice,label:string,width:number,height:number,bytes:Uint8Array,srgb=false){
  const levels=1+Math.floor(Math.log2(Math.max(width,height)));
  const tex=device.createTexture({label,size:[width,height],mipLevelCount:levels,
    format:srgb?"rgba8unorm-srgb":"rgba8unorm",usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
  let pixels=bytes;
  for(let level=0;level<levels;level++){
    device.queue.writeTexture({texture:tex,mipLevel:level},pixels as Uint8Array<ArrayBuffer>,{bytesPerRow:width*4},[width,height]);
    if(level===levels-1)break;
    const w=Math.max(1,width>>1),h=Math.max(1,height>>1),next=new Uint8Array(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<4;c++){
      const a=(Math.min(height-1,y*2)*width+Math.min(width-1,x*2))*4+c;
      const b=a+(width>1?4:0),stride=height>1?width*4:0;
      next[(y*w+x)*4+c]=(pixels[a]+pixels[b]+pixels[a+stride]+pixels[b+stride]+2)>>2;
    }
    pixels=next;width=w;height=h;
  }
  return tex;
}
export function tunnelMaterials(device:GPUDevice){
  const w=512,h=256,albedo=new Uint8Array(w*h*4),spill=new Uint8Array(w*h*4),orm=new Uint8Array(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const t=liningTexel((i+.5)/w*lampPitch,(j+.5)/h),k=4*(j*w+i);
    albedo.set([255*t.tone,253*t.tone,244*t.tone,255],k);
    spill.set([Math.round(255*t.bounce),Math.round(211*t.bounce),Math.round(151*t.bounce),255],k);
    orm.set([255*t.skyVisibility,218+26*t.groove,0,255],k);
  }
  const textures=[texture(device,"Bore concrete",w,h,albedo,true),texture(device,"Bore lamp bounce",w,h,spill),
    texture(device,"Bore sky occlusion and roughness",w,h,orm),texture(device,"Covered pavement sky visibility",1,1,new Uint8Array([48,255,0,255]))];
  const views=textures.map(t=>t.createView()),sampler=device.createSampler({addressModeU:"repeat",addressModeV:"clamp-to-edge",
    magFilter:"linear",minFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4});
  type Material={setAlbedoTexture(v:GPUTextureView):void;setEmissiveTexture(v:GPUTextureView):void;setAOTexture(v:GPUTextureView):void;
    setMetallicRoughnessTexture(v:GPUTextureView):void;setTextureSampler(v:GPUSampler):void;setEmissive(v:number):void;setAOIntensity(v:number):void};
  return {apply(mesh:InstancedMesh,lining:boolean){
    const m=mesh.getMaterial() as Material;
    m.setAOTexture(views[lining?2:3]);m.setAOIntensity(1);
    if(lining){m.setAlbedoTexture(views[0]);m.setMetallicRoughnessTexture(views[2]);m.setEmissiveTexture(views[1]);m.setEmissive(1);m.setTextureSampler(sampler);}
    (mesh as InstancedMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
  },destroy(){textures.forEach(t=>t.destroy());}};
}

type Lamp=SpotLight & {setEnabled(v:boolean):void;setIntensity(v:number):void;setShadowParticipation(v:boolean):void};
export function fixtureHeads(patches:{positions:ArrayLike<number>;uvs:ArrayLike<number>}[]){
  const heads=new Map<string,V3>();
  for(const {positions,uvs} of patches)for(let n=0;n<uvs.length/2;n++){
    const x=uvs[2*n],z=uvs[2*n+1],y=positions[3*n+1]-.12,key=x+","+z;
    if(!heads.has(key))heads.set(key,[x,y,z]);
  }
  return [...heads.values()];
}
export class TunnelIllumination{
  private cells=new Map<string,V3[]>();
  private pool:Lamp[]=[];
  private assigned:(V3|undefined)[]=[];
  private eye=[Infinity,Infinity,Infinity];
  private enabled=false;
  private scene:Scene;
  activeLights=0;
  constructor(scene:Scene,heads:V3[]){
    this.scene=scene;
    for(const head of heads){
      const key=Math.floor(head[0]/64)+","+Math.floor(head[2]/64),bin=this.cells.get(key)??[];
      bin.push(head);this.cells.set(key,bin);
    }
  }
  update(eye:ArrayLike<number>,enabled:boolean){
    if(this.enabled===enabled&&(!enabled||Math.hypot(eye[0]-this.eye[0],eye[1]-this.eye[1],eye[2]-this.eye[2])<.25))return;
    this.eye=[eye[0],eye[1],eye[2]];this.enabled=enabled;
    const reach=84,budget=6;
    const near:{head:V3;d:number}[]=[];
    if(enabled)for(let j=Math.floor((eye[2]-reach)/64);j<=Math.floor((eye[2]+reach)/64);j++)
      for(let i=Math.floor((eye[0]-reach)/64);i<=Math.floor((eye[0]+reach)/64);i++)for(const head of this.cells.get(i+","+j)??[]){
        const dy=eye[1]-head[1],vertical=smooth((1-dy)/4)*smooth((dy+22)/6);
        const d=Math.hypot(eye[0]-head[0],dy,eye[2]-head[2])+(1-vertical)*reach;
        if(d<reach)near.push({head,d});
      }
    near.sort((a,b)=>a.d-b.d);
    // The next fixture is the boundary of the real-time budget. Outgoing
    // lamps reach zero *before* their slot is recycled. Neither the baked
    // pools nor the luminous lenses depend on which six spots are selected.
    const cutoff=near[budget]?.d??reach,chosen=near.slice(0,budget).filter(q=>q.d<cutoff);
    for(let i=0;i<this.assigned.length;i++){
      if(this.assigned[i]&&!chosen.some(q=>q.head===this.assigned[i])){
        this.pool[i].setEnabled(false);this.assigned[i]=undefined;
      }
    }
    this.activeLights=chosen.length;
    for(const {head,d} of chosen){
      let slot=this.assigned.indexOf(head);
      if(slot<0){slot=this.assigned.indexOf(undefined);if(slot<0)slot=this.pool.length;}
      let light=this.pool[slot];
      if(!light){
        light=this.scene.add.spotLight({position:head,direction:[0,-1,0],color:[1,.87,.69],intensity:0,innerAngle:41,outerAngle:72,range:18}) as Lamp;
        light.setAttenuation(1,.14,.045);light.setShadowParticipation(false);this.pool.push(light);
      }
      if(this.assigned[slot]!==head){light.setPosition(...head);this.assigned[slot]=head;}
      light.setIntensity(3.8*smooth((cutoff-d)/18));light.setEnabled(true);
    }
  }
  destroy(){for(const light of this.pool){light.setEnabled(false);this.scene.getRenderApi().unregisterLight(light);}this.cells.clear();}
}
