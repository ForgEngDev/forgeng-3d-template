import type {Scene} from "forgeng";
import type {OutsideSphere} from "./cameraFrustum.ts";
import {CHUNK_SIZE,EAST,NORTH,SOUTH,WEST} from "./terrain.ts";
import type {waterSurface} from "./geometry.ts";
import {daylight} from "./sunlight.ts";
import type {TimeOfDay} from "./streetLighting.ts";

import {waterSpectrum} from "./waterSpectrum.ts";
import {seaFoam} from "./seaFoam.ts";
import {createQuayReflection} from "./quayReflection.ts";
import type {ReflectedFerry} from "./ferryReflection.ts";
import {ferryDraft} from "./ferryWaterline.ts";
import {coastalAirWGSL} from "./coastalAir.ts";

export type WaterMesh=Pick<ReturnType<typeof waterSurface>,"flowReference"|"mouthWidth"|"sectors"> & {
  positions:Float32Array;normals:Float32Array;uvs:Float32Array;colors:Float32Array;indices:Uint32Array;coarseIndices:Uint32Array;
};
type WaterPass={render:(pass:GPURenderPassEncoder)=>void};
const bindings=new WeakMap<Scene,{water?:WaterPass}>();
type WaterEngine=ReturnType<Scene["getEngine"]> & {
  getVelocityOutputRequired():boolean;
  getIBLManager():{getEnvEquirectView():GPUTextureView;getEnvSampler():GPUSampler};
};

export async function createIslandWater(scene:Scene,mesh:WaterMesh,level:number,wgsl:string,coast?:{vertices:Float32Array;indices:Uint32Array;ferry?:ReflectedFerry}){
  const engine=scene.getEngine() as WaterEngine,device=engine.getDevice();
  const shader=device.createShaderModule({label:"island water",code:coastalAirWGSL+"\n"+wgsl});
  const layout=device.createBindGroupLayout({entries:[
    {binding:0,visibility:3,buffer:{type:"uniform"}},
    {binding:1,visibility:2,texture:{sampleType:"float"}},
    {binding:2,visibility:2,sampler:{type:"filtering"}},
    {binding:3,visibility:3,texture:{sampleType:"float"}},
    {binding:4,visibility:3,sampler:{type:"filtering"}},
    {binding:5,visibility:2,texture:{sampleType:"float"}},
    {binding:6,visibility:2,texture:{sampleType:"float"}},
  ]});
  const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
  function descriptor(samples:number,velocity:boolean):GPURenderPipelineDescriptor{
    const waterTarget:GPUColorTargetState={format:"rgba16float",blend:{
      color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},
      alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"},
    }};
    return {label:"island water",layout:pipelineLayout,
      vertex:{module:shader,entryPoint:"vs_main",buffers:[{arrayStride:48,attributes:[
        {shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"},
        {shaderLocation:2,offset:24,format:"float32x2"},{shaderLocation:3,offset:32,format:"float32x4"},
      ]}]},
      fragment:{module:shader,entryPoint:velocity?"fs_velocity":"fs_main",
        targets:velocity?[waterTarget,{format:"rg16float"}]:[waterTarget]},
      primitive:{topology:"triangle-list",cullMode:"none"},multisample:{count:samples},
      depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"less"}};
  }
  const pipelines=new Map<string,GPURenderPipeline>();
  const count=engine.getMSAASampleCount(),velocity=engine.getVelocityOutputRequired();
  pipelines.set(count+"/"+velocity,await device.createRenderPipelineAsync(descriptor(count,velocity)));
  const stride=12,total=mesh.positions.length/3,data=new Float32Array(total*stride);
  for(let i=0;i<total;i++){
    for(let j=0;j<3;j++){
      data[i*stride+j]=mesh.positions[i*3+j];data[i*stride+3+j]=mesh.normals[i*3+j];
    }
    data[i*stride+6]=mesh.uvs[i*2];data[i*stride+7]=mesh.uvs[i*2+1];
    for(let j=0;j<4;j++)data[i*stride+8+j]=mesh.colors[i*4+j];
  }
  const fineCount=mesh.indices.length;
  const indices=new Uint32Array(fineCount+mesh.coarseIndices.length);
  indices.set(mesh.indices);indices.set(mesh.coarseIndices,fineCount);
  const sectors=mesh.sectors;
  const tail=sectors.length?sectors.at(-1)!.first+sectors.at(-1)!.count:0;
  const allocated:(GPUBuffer|GPUTexture)[]=[];
  function allocate(descriptor:GPUBufferDescriptor){
    const buffer=device.createBuffer(descriptor);allocated.push(buffer);return buffer;
  }
  let reflection:Awaited<ReturnType<typeof createQuayReflection>>|undefined;
  function release(){reflection?.destroy();for(const buffer of allocated)buffer.destroy();allocated.length=0;}
  function upload(array:Float32Array|Uint32Array,usage:number){
    const buffer=allocate({size:array.byteLength,usage,mappedAtCreation:true});
    new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));buffer.unmap();return buffer;
  }
  try{
    const vertexBuffer=upload(data,0x20),indexBuffer=upload(indices,0x10);
    const uniforms=new Float32Array(48),uniform=allocate({size:uniforms.byteLength,usage:0x48});
    if(coast?.indices.length){
      try{reflection=await createQuayReflection(device,coast);}catch(error){console.warn("Quay reflection unavailable",error);}
    }
    let coastView=reflection?.view;
    if(!coastView){
      const empty=device.createTexture({size:[1,1],format:"rgba8unorm",usage:0x04});
      allocated.push(empty);coastView=empty.createView();
    }
    function uploadField(label:string,levels:ReturnType<typeof waterSpectrum>,format:GPUTextureFormat,channels:number){
      const size=levels[0].size,texture=device.createTexture({label,size:[size,size],
        mipLevelCount:levels.length,format,usage:0x06});
      allocated.push(texture);
      for(const [mipLevel,{data,size}] of levels.entries())
        device.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:size*channels},[size,size]);
      return texture.createView();
    }
    const waves=uploadField("Island wave spectrum",waterSpectrum(),"rgba8unorm",4);
    const bubbles=uploadField("Island beach foam",seaFoam(),"rg8unorm",2);
    const repeat=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",minFilter:"linear",
      magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4});
    const ibl=engine.getIBLManager();
    uniforms.set([WEST,NORTH,EAST,SOUTH],28);
    uniforms[26]=mesh.flowReference;uniforms[27]=mesh.mouthWidth;
    const waterGroup=(coastView:GPUTextureView)=>device.createBindGroup({layout,entries:[
      {binding:0,resource:{buffer:uniform}},{binding:1,resource:ibl.getEnvEquirectView()},{binding:2,resource:ibl.getEnvSampler()},
      {binding:3,resource:waves},{binding:4,resource:repeat},{binding:5,resource:bubbles},{binding:6,resource:coastView},
    ]});
    const group=waterGroup(coastView),ferryGroup=reflection?.ferryView&&waterGroup(reflection.ferryView);
    let replaySeconds:number|undefined;
    let binding=bindings.get(scene);
    if(!binding){
      const slot:{water?:WaterPass}={};
      // Keep a single scene-owned draw hook across all regenerations.
      scene.add({render:pass=>slot.water?.render(pass)});
      binding=slot;bindings.set(scene,binding);
    }
    let time:TimeOfDay="day",wind=.7,visible=false,destroyed=false;
    let solar:{direction:readonly number[];sun:readonly number[];ibl:number;intensity?:number;fog?:readonly number[]}|undefined;
    let ranges:[number,number][]=[[0,fineCount]],visibleTriangles=fineCount/3;
    function updateView(eye:ArrayLike<number>,fx:number,fy:number,fz:number,focal:number,
      outsideSphere:OutsideSphere){
      const fine:[number,number][]=[],coarse:[number,number][]=[];
      function append(list:[number,number][],first:number,count:number){
        const last=list.at(-1);
        if(last && last[0]+last[1]===first)last[1]+=count;
        else list.push([first,count]);
      }
      // Pad in all directions for displaced crests, swash and the orbital wave.
      const radius=Math.SQRT2*(CHUNK_SIZE/2+16)+6,y=level-eye[1];
      for(const sector of sectors){
        if(outsideSphere(sector.x,level,sector.z,radius))continue;
        const x=sector.x-eye[0],z=sector.z-eye[2];
        const depth=fx*x+fy*y+fz*z-radius;
        if(depth>Math.max(650,1.7*focal))append(coarse,fineCount+sector.coarseFirst,sector.coarseCount);
        else append(fine,sector.first,sector.count);
      }
      ranges=[...fine,...coarse];
      // The eight apron triangles and inland waterways span multiple sectors.
      // Keep their original order after the visible sea.
      append(ranges,tail,fineCount-tail);
      visibleTriangles=ranges.reduce((n,r)=>n+r[1],0)/3;
    }
    const draw:WaterPass={render(pass){
      if(!visible || destroyed)return;
      const camera=scene.camera,light=daylight[time],velocity=engine.getVelocityOutputRequired(),samples=engine.getMSAASampleCount();
      const key=samples+"/"+velocity;
      let pipeline=pipelines.get(key);
      if(!pipeline){pipeline=device.createRenderPipeline(descriptor(samples,velocity));pipelines.set(key,pipeline);}
      uniforms.set(camera.viewProjectionMatrix,0);uniforms.set(camera.position,16);
      uniforms[19]=(replaySeconds??performance.now()/1000)%65536;
      const direction=solar?.direction??light.direction,tint=solar?.sun??light.sun;
      uniforms[20]=-direction[0];uniforms[21]=-direction[1];uniforms[22]=-direction[2];
      uniforms[23]=solar?Math.min(1,solar.ibl/.51):time==="day"?1:time==="dusk"?.32:.012;
      uniforms.set(tint,32);
      uniforms.set(solar?.fog??light.sky,44);
      uniforms[47]=solar?.intensity??light.intensity;
      uniforms[35]=Number(reflection?.refresh(camera.viewProjectionMatrix,camera.position,uniforms.subarray(20,23),level,tint,uniforms[23],solar?.fog??light.sky,uniforms[47])??false);
      const hull=coast?.ferry?.matrix;
      uniforms[41]=Number(!!hull&&!!reflection?.ferryVisible);
      if(hull&&uniforms[41]){
        uniforms[36]=hull[12];uniforms[37]=hull[14];uniforms[38]=hull[0];uniforms[39]=hull[2];
        uniforms[40]=hull[13]+ferryDraft;
      }
      uniforms[24]=level;uniforms[25]=.28+.90*wind;
      device.queue.writeBuffer(uniform,0,uniforms);
      pass.setPipeline(pipeline);pass.setBindGroup(0,ferryGroup&&reflection?.ferryVisible?ferryGroup:group);pass.setVertexBuffer(0,vertexBuffer);
      pass.setIndexBuffer(indexBuffer,"uint32");
      for(const [first,count] of ranges)pass.drawIndexed(count,1,first);
    }};
    return {get triangles(){return visibleTriangles;},get batches(){return ranges.length;},updateView,
      setReplaySeconds(v:number|undefined){replaySeconds=v;},
      setWind(v:number){wind=v;},setTime(v:TimeOfDay){time=v;},setSolar(v:typeof solar){solar=v;},
      show(v:boolean){visible=v;binding.water=draw;},
      destroy(){if(destroyed)return;destroyed=true;if(binding.water===draw)binding.water=undefined;
        release();}};
  }catch(error){release();throw error;}
}
