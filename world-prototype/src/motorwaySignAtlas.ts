declare const GPUTextureUsage:{TEXTURE_BINDING:number;COPY_DST:number};
import type {GeometryData,InstancedMesh} from "forgeng";
import type {SignFace,SignPanel} from "./motorwaySign.ts";

const cellW=256,cellH=128,margin=4;
const blue="#125198",white="#fffef5",metal="#849092";
function paint(ctx:CanvasRenderingContext2D,face:SignFace){
  const label=(s:string,x:number,y:number,h:number,max:number,align:CanvasTextAlign="center")=>{
    ctx.font="bold "+h+"px Arial, sans-serif";ctx.textBaseline="middle";ctx.textAlign=align;ctx.fillText(s,x,y,max);
  };
  ctx.fillStyle=blue;ctx.fillRect(0,0,cellW,cellH);
  ctx.fillStyle=white;ctx.strokeStyle=white;ctx.lineWidth=3;
  if(face.kind==="noEntry"||face.kind==="oneWay"){
    if(face.kind==="noEntry"){
      ctx.fillStyle="#c22937";ctx.fillRect(0,0,cellW,cellH);
      ctx.fillStyle=white;ctx.fillRect(49,53,158,22);
    }else{
      ctx.strokeRect(9,5,238,118);
      ctx.beginPath();ctx.moveTo(128,20);ctx.lineTo(207,62);ctx.lineTo(155,62);
      ctx.lineTo(155,103);ctx.lineTo(101,103);ctx.lineTo(101,62);ctx.lineTo(49,62);ctx.closePath();ctx.fill();
    }
    return;
  }
  if(face.kind==="yield"){
    ctx.fillStyle="#c22937";ctx.fillRect(0,0,cellW,cellH);
    ctx.fillStyle=white;ctx.beginPath();ctx.moveTo(30,14);ctx.lineTo(226,14);ctx.lineTo(128,105);ctx.closePath();ctx.fill();
    return;
  }
  if(face.kind==="speed"||face.kind==="endSpeed"){
    ctx.fillRect(0,0,256,128);ctx.save();ctx.scale(2,1);
    ctx.strokeStyle=face.kind==="speed"?"#ca202d":"#555c60";ctx.lineWidth=face.kind==="speed"?10:2;
    ctx.beginPath();ctx.arc(64,64,58,0,Math.PI*2);ctx.stroke();
    ctx.fillStyle=face.kind==="speed"?"#161a1c":"#676c70";label(String(face.value),64,67,55,97);
    if(face.kind==="endSpeed"){
      ctx.strokeStyle="#3d4247";ctx.lineWidth=3;
      for(let k=-2;k<=2;k++){ctx.beginPath();ctx.moveTo(16+4*k,110+4*k);ctx.lineTo(108+4*k,18+4*k);ctx.stroke();}
    }
    ctx.restore();return;
  }
  ctx.strokeRect(5,4,246,120);
  if(face.kind==="station"){
    ctx.fillStyle="#1d615d";ctx.fillRect(0,0,cellW,cellH);
    ctx.fillStyle=white;ctx.strokeRect(5,5,246,118);
    label(face.label,128,face.detail?46:64,48,230);
    if(face.detail)label(face.detail,128,91,25,230);
  }else if(face.kind==="countdown"){
    label(String(face.distance),128,22,24,182);
    for(let n=0;n<face.distance/100;n++){
      const y=108-n*22;
      ctx.beginPath();ctx.moveTo(13,y);ctx.lineTo(243,y-16);ctx.lineTo(243,y-26);ctx.lineTo(13,y-10);ctx.fill();
    }
  }else if(face.kind==="motorway"){
    // Two perspective carriageways crossed by the motorway overbridge (Zeichen 330.1).
    for(const dir of [-1,1]){
      ctx.beginPath();ctx.moveTo(128+dir*9,20);ctx.lineTo(128+dir*21,20);
      ctx.lineTo(128+dir*85,109);ctx.lineTo(128+dir*34,109);ctx.fill();
    }
    ctx.fillRect(27,44,202,9);ctx.fillRect(51,50,8,15);ctx.fillRect(197,50,8,15);
  }else if(face.kind==="remaining"){
    label("Još",128,34,32,205);label(face.distance+" m",128,86,44,216);
  }else if(face.kind==="tunnel"){
    // White tunnel silhouette with the road converging through its dark opening.
    ctx.fillRect(28,15,200,72);ctx.fillStyle="#232a2e";
    ctx.beginPath();ctx.moveTo(60,80);ctx.lineTo(60,57);ctx.bezierCurveTo(60,11,196,11,196,57);ctx.lineTo(196,80);ctx.fill();
    ctx.fillStyle=white;
    for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(128+side*12,58);ctx.lineTo(128+side*48,81);ctx.lineTo(128+side*35,81);ctx.fill();}
    if(face.name)label(face.name,128,94,17,222);
    label(face.length+" m",128,face.name?113:105,face.name?16:23,204);
  }else if(face.kind==="exit"){
    if(face.route==="M2"){
      label("M2",92,42,43,145);label(face.destinations[0],92,89,24,155);
    }else label("Izlaz",100,64,54,145);
    label("→",205,60,65,65);
  }else if(face.kind==="fork"){
    face.destinations.forEach((s,i)=>{label(i===0?"↖":"↗",30,36+54*i,34,39);label(s,64,36+54*i,28,171,"left");});
    if(face.distance){label(face.distance+" m",222,112,13,57);}
  }else if(face.kind==="advance"){
    label(face.route,18,23,21,75,"left");
    label(face.distance+" m",235,23,20,110,"right");
    const rows=face.destinations.length,pitch=Math.min(35,77/Math.max(1,rows));
    face.destinations.forEach((s,i)=>label(s,17,54+pitch*i,Math.min(29,pitch),181,"left"));
    label("↗",219,77,46,45);
  }
}

export function signPages(panels:SignPanel[],device:GPUDevice){
  const designs=[...new Map(panels.map(p=>[JSON.stringify(p.signFace),p.signFace])).entries()];
  const perRow=4,perPage=32,pages=[];
  for(let first=0;first<designs.length;first+=perPage){
    const entries=designs.slice(first,first+perPage),slots=new Map(entries.map(([k],i)=>[k,i]));
    const canvas=document.createElement("canvas");
    canvas.width=perRow*cellW;canvas.height=cellH*2**Math.ceil(Math.log2(Math.ceil(entries.length/perRow)));
    const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
    ctx.fillStyle=metal;ctx.fillRect(0,0,canvas.width,canvas.height);
    entries.forEach(([,face],i)=>{
      ctx.save();ctx.translate((i%perRow)*cellW+margin,Math.floor(i/perRow)*cellH+margin);
      ctx.scale((cellW-2*margin)/cellW,(cellH-2*margin)/cellH);paint(ctx,face);ctx.restore();
    });
    const levels=6,texture=device.createTexture({label:"Motorway sign faces",size:[canvas.width,canvas.height],format:"rgba8unorm-srgb",mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    let mip=canvas;
    for(let i=0;i<levels;i++){
      const {data}=mip.getContext("2d")!.getImageData(0,0,mip.width,mip.height);
      device.queue.writeTexture({texture,mipLevel:i},data,{bytesPerRow:mip.width*4},[mip.width,mip.height]);
      if(i+1<levels){
        const next=document.createElement("canvas");next.width=mip.width/2;next.height=mip.height/2;
        next.getContext("2d")!.drawImage(mip,0,0,next.width,next.height);mip=next;
      }
    }
    const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
    for(const p of panels){
      const slot=slots.get(JSON.stringify(p.signFace));if(slot===undefined)continue;
      const [w,h,depth]=p.size,rx=Math.cos(p.yaw!),rz=Math.sin(p.yaw!);
      const round=p.signFace.kind==="speed"||p.signFace.kind==="endSpeed"||p.signFace.kind==="noEntry";
      const rim=round?Array.from({length:32},(_,k)=>[Math.cos(k*Math.PI/16)/2,Math.sin(k*Math.PI/16)/2])
        :p.signFace.kind==="yield"?[[0,-.5],[.5,.5],[-.5,.5]]:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
      for(const front of [1,-1]){
        const start=positions.length/3;
        for(const [u,v] of [[0,0],...rim]){
          positions.push(p.center[0]+rx*u*w-rz*depth*.5*front,p.center[1]+v*h,p.center[2]+rz*u*w+rx*depth*.5*front);
          normals.push(-rz*front,0,rx*front);
          uvs.push(front>0?((slot%perRow)*cellW+margin+1+(u+.5)*(cellW-2*margin-2))/canvas.width:1/canvas.width,
            front>0?(Math.floor(slot/perRow)*cellH+margin+1+(.5-v)*(cellH-2*margin-2))/canvas.height:1/canvas.height);
        }
        for(let i=0;i<rim.length;i++){
          const a=start+1+i,b=start+1+(i+1)%rim.length;
          indices.push(start,front>0?a:b,front>0?b:a);
        }
      }
    }
    const mesh:GeometryData={positions:Float32Array.from(positions),normals:Float32Array.from(normals),uvs:Float32Array.from(uvs),indices:Uint32Array.from(indices)};
    pages.push({texture,mesh,apply(object:InstancedMesh){
      const mat=object.getMaterial() as {setAlbedoTexture(v:GPUTextureView):void;setTextureSampler(s:GPUSampler):void;setRoughness(n:number):void};
      mat.setAlbedoTexture(texture.createView());mat.setRoughness(.6);
      mat.setTextureSampler(device.createSampler({minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4}));
      (object as InstancedMesh&{refreshMaterialBindings():void}).refreshMaterialBindings();
    }});
  }
  return pages;
}
