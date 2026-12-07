import {reflectedFerryVisible,type ReflectedFerry} from "./ferryReflection.ts";
import {ferryDraft} from "./ferryWaterline.ts";
import {coastalAirWGSL} from "./coastalAir.ts";
const proxyShader=`
${coastalAirWGSL}
struct Params {vp:mat4x4f, sun:vec4f, light:vec4f, eye:vec4f, haze:vec4f, model:mat4x4f}
@group(0) @binding(0) var<uniform> p:Params;
struct V {@builtin(position) clip:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,@location(2) col:vec4f}
@vertex fn vs(@location(0) w:vec3f,@location(1) n:vec3f,@location(2) col:vec4f)->V {
 var v:V;v.world=w;v.normal=n;v.col=col;
 if(col.a<0.){v.world=(p.model*vec4f(w,1.)).xyz;v.normal=(p.model*vec4f(n,0.)).xyz;}
 let level=select(p.sun.w,p.model[3].y+${ferryDraft},col.a<0.);
 v.clip=p.vp*vec4f(v.world.x,2.*level-v.world.y,v.world.z,1.);return v;
}
@fragment fn fs(v:V)->@location(0) vec4f{
 let h=v.world.y/3.65;let footprint=fwidth(h);
 let level=select(p.sun.w,p.model[3].y+${ferryDraft},v.col.a<0.);
 if(v.world.y<level){discard;}
 let n=normalize(v.normal);let lit=max(0.,dot(n,p.sun.xyz));
 let sky=vec3f(.58,.72,.86)*(.12+.33*p.light.w)*(.35+.65*(.5+.5*n.y));
 var base=v.col.rgb;
 if(v.col.a>.5 && abs(n.y)<.3){
   let band=smoothstep(.13,.27,fract(h))*(1.-smoothstep(.74,.89,fract(h)));
   base=mix(base,vec3f(.16,.23,.29),mix(band,.56,smoothstep(.25,1.,footprint))*.68);
 }
 let path=distance(v.world,p.eye.xyz);
 let atmosphere=exp(-path*mix(.00018,.0008,smoothstep(100.,2200.,path)));
 let surface=base*(sky*p.light.w+lit*p.light.rgb*p.haze.w*.65);
 let air=coastalAir(p.haze.rgb,(v.world-p.eye.xyz)/max(path,.001),p.sun.xyz,p.haze.w);
 return vec4f(mix(air,surface,atmosphere),1.);
}`;

// A single cached draw. Wave animation distorts the cached image in the water
// shader; only a change to camera, water level, or sunlight needs a new draw.
export async function createQuayReflection(device:GPUDevice,data:{vertices:Float32Array;indices:Uint32Array;ferry?:ReflectedFerry}){
  const module=device.createShaderModule({code:proxyShader,label:"Quay reflection"});
  const pipeline=await device.createRenderPipelineAsync({label:"Quay reflection",layout:"auto",
    vertex:{module,entryPoint:"vs",buffers:[{arrayStride:40,attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"},
      {shaderLocation:2,offset:24,format:"float32x4"}]}]},
    fragment:{module,entryPoint:"fs",targets:[{format:"rgba8unorm"}]},primitive:{topology:"triangle-list",cullMode:"none"},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const resources:(GPUBuffer|GPUTexture)[]=[];
  const destroy=()=>{for(const resource of resources)resource.destroy();resources.length=0;};
  try{
    function texture(format:GPUTextureFormat,usage:number){
      const t=device.createTexture({size:[512,320],format,usage});resources.push(t);return {texture:t,view:t.createView()};
    }
    const view=texture("rgba8unorm",0x15),depth=texture("depth24plus",0x11);
    function buffer(data:Uint32Array|Float32Array,usage:number){
      const b=device.createBuffer({size:Math.max(4,data.byteLength),usage,mappedAtCreation:true});resources.push(b);
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));b.unmap();return b;
    }
    const vb=buffer(data.vertices,0x20),ib=buffer(data.indices,0x10),count=data.indices.length;
    const ferry=data.ferry;
    const moving=ferry&&ferry.indices.length?{color:texture("rgba8unorm",0x16),depth:texture("depth24plus",0x12),
      vb:buffer(ferry.vertices,0x20),ib:buffer(ferry.indices,0x10)}:undefined;
    const values=new Float32Array(48),last=new Float32Array(32).fill(NaN),ubo=buffer(values,0x48);
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ubo}}]});
    let valid=false,ferryVisible=false;
    function refresh(vp:ArrayLike<number>,eye:ArrayLike<number>,sun:ArrayLike<number>,level:number,light:ArrayLike<number>,brightness:number,fog:ArrayLike<number>,intensity=1){
      const near=count>0&&Math.hypot(eye[0]-6250,eye[2]+1270)<2600&&eye[1]<1100;
      if(!near){valid=false;ferryVisible=false;return false;}
      values.set(vp);values.set(sun,16);values[19]=level;values.set(light,20);values[23]=brightness;
      values.set(eye,24);values.set(fog,28);values[31]=intensity;
      const staticDirty=!valid||last.some((v,i)=>v!==values[i]);
      const visible=!!(moving&&ferry&&reflectedFerryVisible(ferry,vp,ferry.matrix[13]+ferryDraft));
      const hullDirty=visible&&(!ferryVisible||staticDirty||ferry!.matrix.some((v,i)=>v!==values[i+32]));
      ferryVisible=visible;
      if(!staticDirty&&!hullDirty)return true;
      valid=true;last.set(values.subarray(0,32));
      if(hullDirty)values.set(ferry!.matrix,32);
      device.queue.writeBuffer(ubo,0,values);
      const encoder=device.createCommandEncoder({label:"Quay reflected silhouettes"});
      function render(color:GPUTextureView,z:GPUTextureView,vertices:GPUBuffer,indices:GPUBuffer,n:number,hull:boolean){
        const op=hull?"load":"clear";
        const pass=encoder.beginRenderPass({label:hull?"Ferry reflection":"Quay static reflection",
          colorAttachments:[{view:color,loadOp:op,storeOp:"store",clearValue:[0,0,0,0]}],
          depthStencilAttachment:{view:z,depthClearValue:1,depthLoadOp:op,depthStoreOp:hull?"discard":"store"}});
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.setVertexBuffer(0,vertices);pass.setIndexBuffer(indices,"uint32");
        pass.drawIndexed(n);pass.end();
      }
      if(staticDirty)render(view.view,depth.view,vb,ib,count,false);
      if(hullDirty&&moving&&ferry){
        encoder.copyTextureToTexture({texture:view.texture},{texture:moving.color.texture},[512,320]);
        encoder.copyTextureToTexture({texture:depth.texture},{texture:moving.depth.texture},[512,320]);
        render(moving.color.view,moving.depth.view,moving.vb,moving.ib,ferry.indices.length,true);ferry.draws++;
      }
      device.queue.submit([encoder.finish()]);return true;
    }
    return {view:view.view,ferryView:moving?.color.view,get ferryVisible(){return ferryVisible;},refresh,destroy};
  }catch(error){destroy();throw error;}
}
