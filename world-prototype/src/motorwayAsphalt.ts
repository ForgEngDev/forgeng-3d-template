import type {StandardMesh} from "forgeng";
import {motorwayAtlasFilter,motorwayPaintLayout as layout,motorwayPaintMarks} from "./motorwayPaintLayout.ts";
import {lampHeight,lampLateral,lampLength} from "./tunnelLighting.ts";
import {waterfrontRoughness} from "./waterfrontFinish.ts";

declare const GPUTextureUsage:{TEXTURE_BINDING:number;RENDER_ATTACHMENT:number};

const common=`
struct Vertex { @builtin(position) position:vec4f, @location(0) uv:vec2f };
@vertex fn vs(@builtin(vertex_index) i:u32)->Vertex {
  let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return Vertex(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv);
}
@group(0) @binding(0) var tile:sampler;
@group(0) @binding(1) var albedoMap:texture_2d<f32>;
@group(0) @binding(2) var normalMap:texture_2d<f32>;
@group(0) @binding(3) var ormMap:texture_2d<f32>;
struct Surface { @location(0) color:vec4f, @location(1) normal:vec4f, @location(2) orm:vec4f, @location(3) boreSpill:vec4f };
`;

const coverage=motorwayPaintMarks.map(mark=>{
  const across=`stroke(x-${mark.center.toFixed(4)},${(.5*mark.width).toFixed(4)},aa.x)`;
  if(mark.length===mark.pitch)return across;
  return across+`*stroke((fract((y-${mark.start.toFixed(2)}-${(.5*mark.length).toFixed(2)})/${mark.pitch.toFixed(2)}+.5)-.5)*${mark.pitch.toFixed(2)},${(.5*mark.length).toFixed(2)},aa.y)`;
}).reduce((a,b)=>`max(${a},${b})`);

const paint=`
fn stroke(distance:f32,radius:f32,aa:f32)->f32 {
  return 1.-smoothstep(radius-aa,radius+aa,abs(distance));
}
@fragment fn fs(v:Vertex)->Surface {
  let x=v.uv.x*${layout.width}.;
  let y=v.uv.y*${layout.period}.;
  let aa=.5*fwidth(vec2f(x,y));
  // Register the scan to the unexpanded carriageway on both sides of the
  // joins. Blank and painted versions use identical aggregate and binder.
  var lateral=x-${layout.main};
  if(x>=10.5 && x<16.){lateral=8.18+x-${layout.aux}.;}
  if(x>=16. && x<20.){lateral=8.18+x-${layout.blankAux}.;}
  let isShoulderBand=x>=20.;
  let fromEdge=select(x-${layout.edge}.,x-${layout.openEdge}.,x>25.5);
  if(isShoulderBand){lateral=8.30+fromEdge;}
  let uv=vec2f(lateral,y)/2.;
  let color=textureSample(albedoMap,tile,uv).rgb;
  let normal=textureSample(normalMap,tile,uv).xyz*2.-1.;
  let orm=textureSample(ormMap,tile,uv).rgb;
  let shoulder=select(0.,smoothstep(.10,.45,fromEdge),isShoulderBand);
  let laneX=abs(fract((lateral-.80)/3.75)-.5)*3.75;
  let wheelPath=exp(-10.*(laneX-.78)*(laneX-.78))*(1.-shoulder);
  let stone=clamp(dot(color,vec3f(.2126,.7152,.0722))/.084,.30,1.65);
  var cover=${coverage};
  if(x>=32.){
    let across=x-${layout.goreCenter}.;
    let phase=(fract((y-abs(across))/4.+.5)-.5)*4.;
    cover=stroke(phase,.22,aa.x+aa.y);
  }
  let binder=clamp(cover*(.87+.13*stone),0.,1.);
  let pavement=color*(1.-.075*wheelPath)*mix(vec3f(1),vec3f(1.19,1.16,1.12),shoulder);
  let pigment=vec3f(.71,.72,.70)*(.86+.14*stone);
  let n=normalize(vec3f(normal.xy*(1.-.54*binder),max(.1,normal.z)));
  let rough=mix(clamp(orm.g-.045*wheelPath+.025*shoulder,.45,1.),.70+.07*stone,binder);
  let diffuse=mix(pavement,pigment,binder);
  // Downward installation in both carriageways. This is reflected diffuse
  // light on the actual paint and binder, fixed to the tunnel's stationing.
  let h=${lampHeight}+.025*abs(lateral);
  let nearest=(fract((y-${(lampLength/2).toFixed(3)})/${layout.period}.+.5)-.5)*${layout.period}.;
  var light=.095;
  for(var i=-1;i<=1;i++){
    let ds=nearest-f32(i)*${layout.period}.;
    for(var side=-1;side<=1;side+=2){
      let dx=lateral-f32(side)*${lampLateral.toFixed(4)};
      let r2=h*h+ds*ds+dx*dx;
      light+=24.*h/(r2*sqrt(r2));
    }
  }
  let spill=diffuse*vec3f(1,.84,.64)*light;
  return Surface(vec4f(diffuse,1),vec4f(n*.5+.5,1),vec4f(orm.r,rough,0,1),vec4f(spill,1));
}`;
const downsample=`
@group(0) @binding(4) var spillMap:texture_2d<f32>;
@fragment fn fs(v:Vertex)->Surface {
  return Surface(textureSample(albedoMap,tile,v.uv),textureSample(normalMap,tile,v.uv),textureSample(ormMap,tile,v.uv),textureSample(spillMap,tile,v.uv));
}`;

type RoadMaterial={
  setAlbedoTexture(view:GPUTextureView):void;setNormalTexture(view:GPUTextureView):void;
  setAOTexture(view:GPUTextureView):void;setMetallicRoughnessTexture(view:GPUTextureView):void;
  setTextureSampler(s:GPUSampler):void;setNormalStrength(v:number):void;setAOIntensity(v:number):void;
  setMetallic(v:number):void;setRoughness(v:number):void;setUvTransform(scale:number[],offset:number[]):void;
  setEmissiveTexture(view:GPUTextureView):void;setEmissive(v:number):void;
};

/** Bake the scanned pavement and its paint just once. Rendering the entire
 * motorway uses the ordinary lit material and its standard shadow passes. */
export function motorwayAsphalt(device:GPUDevice,source:GPUTextureView[]){
  // At driver height a pixel can cover tens of times more road along its
  // length than across it. Give a 20 cm stripe 25.6 samples across, and
  // a five-metre dash 80 along. The sampler can then filter many metres of
  // perspective along a stripe without selecting a blurry cross-road mip.
  const {width,height,maxAnisotropy}=motorwayAtlasFilter,levels=1+Math.floor(Math.log2(width));
  const formats:GPUTextureFormat[]=["rgba8unorm-srgb","rgba8unorm","rgba8unorm","rgba8unorm-srgb"];
  const textures=formats.map((format,i)=>device.createTexture({label:"A1 asphalt "+["albedo","normal","roughness","tunnel lamp spill"][i],
    size:[width,height],format,mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}));
  const sampler=device.createSampler({addressModeU:"clamp-to-edge",addressModeV:"repeat",minFilter:"linear",
    magFilter:"linear",mipmapFilter:"linear",maxAnisotropy});
  const repeat=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",minFilter:"linear",magFilter:"linear",mipmapFilter:"linear"});
  const scan=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy});
  function pipeline(fragment:string){
    const module=device.createShaderModule({label:"A1 pavement",code:common+fragment});
    return device.createRenderPipeline({layout:"auto",vertex:{module,entryPoint:"vs"},
      fragment:{module,entryPoint:"fs",targets:formats.map(format=>({format}))},primitive:{topology:"triangle-list"}});
  }
  const base=pipeline(paint),mips=pipeline(downsample),encoder=device.createCommandEncoder();
  let previous=source;
  for(let level=0;level<levels;level++){
    const current=textures.map(t=>t.createView({baseMipLevel:level,mipLevelCount:1}));
    const p=level===0?base:mips;
    const pass=encoder.beginRenderPass({colorAttachments:current.map(view=>({view,loadOp:"clear",storeOp:"store",clearValue:[0,0,0,1]}))});
    pass.setPipeline(p);
    pass.setBindGroup(0,device.createBindGroup({layout:p.getBindGroupLayout(0),
      entries:[level===0?scan:repeat,...previous].map((resource,binding)=>({resource,binding}))}));
    pass.draw(3);pass.end();previous=current;
  }
  device.queue.submit([encoder.finish()]);
  const [color,normal,orm,boreSpill]=textures.map(t=>t.createView());
  return {apply(mesh:StandardMesh,covered=false,waterfront=false){
    const mat=mesh.getMaterial() as RoadMaterial;
    mat.setAlbedoTexture(color);mat.setNormalTexture(normal);mat.setAOTexture(orm);mat.setMetallicRoughnessTexture(orm);
    mat.setTextureSampler(sampler);mat.setUvTransform([1,1],[0,0]);mat.setNormalStrength(waterfront?.44:.55);mat.setAOIntensity(.65);
    mat.setMetallic(0);mat.setRoughness(waterfront?waterfrontRoughness:1);
    if(covered){mat.setEmissiveTexture(boreSpill);mat.setEmissive(1);}
    (mesh as StandardMesh & {refreshMaterialBindings():void}).refreshMaterialBindings();
  },destroy(){textures.forEach(t=>t.destroy());}};
}
