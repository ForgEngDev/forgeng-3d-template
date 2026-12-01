import { rockUvWGSL } from "./rockFace.ts";
import type {V3} from "./contracts.ts";
import {trailMask} from "./woodland.ts";
import { CHUNK_SIZE, WEST, NORTH, MAP_SIZE } from "./terrain.ts";
import { COVER_SIZE, GEO_SIZE, GEO_BASE, GEO_RANGE } from "./groundCover.ts";
import {materialUV} from "./materialAtlas.ts";
import type {BlockGround} from "./blockGround.ts";
import {blockGroundMask} from "./blockGroundMask.ts";

declare const GPUTextureUsage: {readonly TEXTURE_BINDING:number; readonly COPY_DST:number; readonly RENDER_ATTACHMENT:number};
declare const GPUBufferUsage: {readonly UNIFORM:number; readonly COPY_DST:number};

const vertex = `
struct Vertex { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn vs(@builtin(vertex_index) i:u32) -> Vertex {
  let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return Vertex(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv);
}`;
const blend = `
@group(0) @binding(0) var tileSampler:sampler;
@group(0) @binding(1) var coverSampler:sampler;
@group(0) @binding(2) var grass:texture_2d<f32>;
@group(0) @binding(3) var sand:texture_2d<f32>;
@group(0) @binding(4) var rock:texture_2d<f32>;
@group(0) @binding(5) var forest:texture_2d<f32>;
@group(0) @binding(6) var cover:texture_2d<f32>;
@group(0) @binding(7) var<uniform> region:vec4f;
@group(0) @binding(8) var trail:texture_2d<f32>;
@group(0) @binding(9) var geology:texture_2d<f32>;
fn stoneHash(cell:vec2f)->vec2f {
  var h=fract(vec3f(cell.xyx)*vec3f(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.xx+h.yz)*h.zy);
}
fn mineral(p:vec2f)->f32 {
  let i=floor(p);let f=fract(p);let w=f*f*(3.-2.*f);
  return mix(mix(stoneHash(i).x,stoneHash(i+vec2f(1,0)).x,w.x),
             mix(stoneHash(i+vec2f(0,1)).x,stoneHash(i+1.).x,w.x),w.y);
}
${rockUvWGSL}
${materialUV}
@fragment fn fs(v:Vertex) -> @location(0) vec4f {
  let p=region.xy+v.uv*region.z;
  let fieldUV=materialUV(p);
  let m=textureSample(cover,coverSampler,fieldUV);
  let warp=vec2f(sin(p.y*0.37+p.x*0.14),sin(p.x*0.42-p.y*0.12))*0.16;
  let grassA=textureSample(grass,tileSampler,(p+warp)/2.8).rgb;
  let rot=mat2x2f(vec2f(0.8,0.6),vec2f(-0.6,0.8));
  let grassB=textureSample(grass,tileSampler,rot*(p-warp)/3.7+0.23).rgb;
  let turf=mix(grassA,GRASS_B,clamp(m.a,0.25,0.75));
  let grit=textureSample(sand,tileSampler,p/3.5).rgb;
  let geoUV=clamp(fieldUV,vec2f(.5/${GEO_SIZE}.),vec2f(1.-.5/${GEO_SIZE}.));
  let bed=textureSample(geology,coverSampler,geoUV*vec2f(1,.5));
  let relief=textureSample(geology,coverSampler,geoUV*vec2f(1,.5)+vec2f(0,.5));
  let height=dot(relief.rg,vec2f(256.,1.))*(${GEO_RANGE}./257.)+${GEO_BASE}.;
  let grad=vec2f(dpdx(height)/dpdx(p.x),dpdy(height)/dpdy(p.y));
  let strike=vec2f(.62,.78);
  let dip=vec2f(-.78,.62);
  let section=vec2f(dot(p,strike),dot(p,dip));
  let grade=bed.x;
  let talus=relief.b;
  let damp=relief.a;
  let weather=mineral(p*.082);
  // A cliff normal facing along strike exposes the cross-section (dip, height).
  // Use both sections on oblique faces. Their bedding stays level in world space.
  let axes=abs(vec3f(1.,dot(grad,strike),dot(grad,dip)));
  let weights=axes*axes/dot(axes,axes);
  let uv=rockUV(p);
  let fold=mineral(p/94.)*.44;
  let band=height/14.+fold;
  let face=textureSample(rock,tileSampler,uv).rgb;
  let crossFace=textureSample(rock,tileSampler,vec2f(section.y/19.+fold,band)).rgb;
  let dipFace=textureSample(rock,tileSampler,vec2f(section.x/19.-fold,band+.31)).rgb;
  let chips=textureSample(rock,tileSampler,rot*p/1.65).rgb;
  let stone=STONE;
  let litter=textureSample(forest,tileSampler,p/2.1).rgb;
  let grain=mineral(p*1.75)*2.-1.;
  let soil=clamp(m.b+grain*0.06,0.0,1.0);
  let paths=textureSample(trail,coverSampler,v.uv);
  let wear=paths.r;
  let paving=paths.gba*region.w;
  let paved=clamp(paving.x+paving.y,0.,1.);
  let coast=smoothstep(0.05,0.95,m.r+grain*0.05);
  // Earth catches in pockets at the meadow edge while the steep face stays exposed.
  let margin=4.*m.g*(1.-m.g);
  let outcrop=smoothstep(.04,.90,max(m.g,.92*talus)+margin*(.20*(weather-.5)+.13*grain));
  // World-space patches are shared by the overview and streamed terrain tiles.
  let basin=mineral(rot*p/71.);
  let swath=mineral(section/23.+.88*vec2f(basin,weather));
  let clumps=mineral(rot*p/7.4+.82*vec2f(swath,-basin));
  let meadow=.48*basin+.36*swath+.16*clumps;
  let open=1.-smoothstep(.15,.80,soil);
  let cured=clamp(bed.b+open*(.12+.78*(.5-meadow))*(1.-.52*bed.a),0.,1.);
  let exposed=open*(1.-.46*bed.a)*(1.-.63*damp)*
    smoothstep(.35,.68,.22*cured+.51*(1.-meadow)+.37*clumps);
  MATERIAL
}`;
const albedo = `let loam=litter;
  let tread=mix(litter*.67,grit*vec3f(.59,.44,.31),.78);
  let straw=vec3f(.38,.26,.092)*clamp(dot(turf,vec3f(.21,.72,.07))/.144,.45,1.7);
  let dusty=mix(straw,grit*vec3f(.86,.68,.44),.32+.20*weather);
  let humid=mix(turf*vec3f(.66,1.09,.77),litter*vec3f(.78,.86,.72),.16);
  let verdure=mix(vec3f(.81,.87,.87),vec3f(1.22,1.13,.91),smoothstep(.25,.74,meadow));
  let roughPasture=turf*verdure*(.88+.24*clumps);
  let dryPasture=dusty*mix(vec3f(.82,.77,.71),vec3f(1.16,1.15,1.10),smoothstep(.22,.76,meadow));
  let sparse=mix(dusty*vec3f(.70,.58,.47),loam*vec3f(1.16,1.03,.79),.36);
  let grasses=mix(mix(roughPasture,dryPasture,cured),humid*verdure,bed.a*.85);
  let vegetation=mix(grasses,sparse,exposed*.77);
  let land=mix(mix(vegetation,mix(loam,dusty,.74*bed.b),soil),stone,outcrop);
  let sediment=mix(grit*.76,chips*vec3f(.72,.78,.78),.44+.27*weather);
  let wetBank=mix(mix(land,tread,wear),sediment,damp*.70);
  let inland=wetBank*mix(0.60,1.22,m.a)*mix(1.,.72,damp);
  // Preserve the scanned grain at its measured mean luminance on both kinds of shore.
  let grainLight=clamp(dot(grit,vec3f(.2126,.7152,.0722))/.218,.48,1.55);
  let beach=mix(vec3f(.30,.215,.13),vec3f(.78,.64,.45),m.a);
  let sorted=mineral(section*vec2f(.48,.10)+2.*weather)-.5;
  let grainDetail=1.-smoothstep(.2,.85,fwidth(p.x));
  let beachLight=mix(1.,grainLight,.63)*(1.+.14*sorted+.055*grain*grainDetail);
  let nature=mix(inland,beach*beachLight,coast);
  // Cast concrete and smaller warm stone pavers share the sand aggregate,
  // with restrained colour variation and joints which disappear below a texel.
  let slab=mix(vec3f(.222,.230,.231),vec3f(.305,.291,.263),paving.y/max(.001,paving.x+paving.y));
  let pitch=mix(vec2f(2.,2.),vec2f(1.2,.6),paving.y/max(.001,paving.x+paving.y));
  let uvJoint=p/pitch;
  let edge=abs(fract(uvJoint+.5)-.5)*pitch;
  let joint=(1.-smoothstep(.014,.036,min(edge.x,edge.y)))*grainDetail;
  let stones=slab*(.93+.11*weather+.055*grain*grainDetail-.16*joint);
  let service=vec3f(.078,.079,.075)*(.87+.18*weather+.09*grain*grainDetail);
  let growing=(1.-smoothstep(.08,.40,m.g))*(1.-outcrop)*(1.-coast)*(1.-wear)*(1.-max(paved,paving.z))*
    (1.-soil*.8)*(1.-damp*.7)*(1.-exposed*.58)*(.58+.42*m.a)*(1.-smoothstep(565.,590.,height));
  return vec4f(mix(mix(nature,stones,paved),service,paving.z),.5+.5*growing);`;
const normal = `let pasture=mix(turf,litter,clamp(soil+.38*exposed,0.,1.));
  let land=mix(mix(pasture,stone,outcrop),mix(grit,vec3f(.5,.5,1),.55),wear);
  let compactedSand=mix(vec3f(.5,.5,1.),grit,mix(.34,.78,m.a));
  let natural=mix(land,compactedSand,coast);
  let urbanNormal=mix(vec3f(.5,.5,1.),grit,.16);
  return vec4f(normalize(mix(natural,urbanNormal,max(paved,paving.z))*2.0-1.0)*0.5+0.5,bed.b);`;
const copy = `@group(0) @binding(0) var s:sampler; @group(0) @binding(1) var t:texture_2d<f32>;
@fragment fn fs(v:Vertex)->@location(0) vec4f {return textureSample(t,s,v.uv);}`;

function pipeline(device:GPUDevice, source:string, format:GPUTextureFormat) {
  const module=device.createShaderModule({code:vertex+source});
  return device.createRenderPipeline({layout:"auto",vertex:{module,entryPoint:"vs"},
    fragment:{module,entryPoint:"fs",targets:[{format}]},primitive:{topology:"triangle-list"}});
}
const programs=new WeakMap<GPUDevice,ReturnType<typeof createPrograms>>();
function createPrograms(d:GPUDevice) {
  const rockColor=`mix(mix(chips,grit,.19),face*weights.x+crossFace*weights.y+dipFace*weights.z,
    smoothstep(.14,.55,grade)*(1.-.86*talus))
    *mix(vec3f(.92,.99,1.04),vec3f(1.12,1.05,.96),weather)
    *(vec3f(1.)+(bed.y-.5)*vec3f(-.38,-.23,-.07))`;
  const rockNormal=`normalize(vec3f(
    mix(transpose(rot)*(chips.xy-.5),
      weights.x*(strike*(face.x-.5)+dip*(face.y-.5))+
      weights.y*(dip*(crossFace.x-.5)+clamp(grad,vec2f(-1.4),vec2f(1.4))*(crossFace.y-.5))+
      weights.z*(strike*(dipFace.x-.5)+clamp(grad,vec2f(-1.4),vec2f(1.4))*(dipFace.y-.5)),
      smoothstep(.14,.55,grade)*(1.-.86*talus))*2.,
    max(.4,dot(vec3f(face.z,crossFace.z,dipFace.z),weights)*2.-1.)))*.5+.5`;
  return {
    albedo:pipeline(d,blend.replace("STONE",rockColor).replace("GRASS_B","grassB").replace("MATERIAL",albedo),"rgba8unorm-srgb"),
    normal:pipeline(d,blend.replace("STONE",rockNormal).replace("GRASS_B","vec3f(transpose(rot)*(grassB.xy-0.5)+0.5,grassB.z)").replace("MATERIAL",normal),"rgba8unorm"),
    colorMip:pipeline(d,copy,"rgba8unorm-srgb"),normalMip:pipeline(d,copy,"rgba8unorm"),
    tile:d.createSampler({addressModeU:"repeat",addressModeV:"repeat",magFilter:"linear",minFilter:"linear",mipmapFilter:"linear"}),
    clamp:d.createSampler({magFilter:"linear",minFilter:"linear",mipmapFilter:"linear"}),
    display:d.createSampler({magFilter:"linear",minFilter:"linear",mipmapFilter:"linear",maxAnisotropy:4}),
  };
}

function groundFields(d:GPUDevice,mask:Uint8Array<ArrayBuffer>,geology:Uint8Array<ArrayBuffer>,blocks?:BlockGround){
  const upload=(bytes:Uint8Array<ArrayBuffer>,width:number,height:number)=>{
    const texture=d.createTexture({size:[width,height],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    d.queue.writeTexture({texture},bytes,{bytesPerRow:width*4},[width,height]);
    return texture;
  };
  return {weights:upload(mask,COVER_SIZE,COVER_SIZE),geo:upload(geology,GEO_SIZE,GEO_SIZE*2),blocks};
}
export type GroundFields=ReturnType<typeof groundFields>;

/** The overview owns the immutable world masks and shares them with every
 * streamed detail tile. Only the output and local trail mask are per tile. */
export function bakeGround(d:GPUDevice, mask:Uint8Array<ArrayBuffer>, geology:Uint8Array<ArrayBuffer>, paths:V3[][], colors:GPUTextureView[], normals:GPUTextureView[], origin?: readonly [number,number,number?],shared?:GroundFields,blocks?:BlockGround,orbit=false) {
  let p=programs.get(d);
  if (!p) { p=createPrograms(d);programs.set(d,p); }
  const fields=shared??groundFields(d,mask,geology,blocks);
  const {weights,geo}=fields;
  const encoder=d.createCommandEncoder();
  const span = origin ? origin[2] ?? CHUNK_SIZE : MAP_SIZE;
  const [left,top] = origin ?? [WEST,NORTH];
  const parcels=fields.blocks?.surfaces.filter(s=>s.east>left&&s.west<left+span&&s.south>top&&s.north<top+span)??[];
  const trackSize=origin?(parcels.length?1024:512):2048;
  const track=d.createTexture({size:[trackSize,trackSize],format:parcels.length?"rgba8unorm":"r8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const tracks=trailMask(paths,left,top,span,trackSize);
  const pixels=parcels.length?blockGroundMask(parcels,tracks,left,top,span,trackSize):tracks;
  d.queue.writeTexture({texture:track},pixels,{bytesPerRow:trackSize*(parcels.length?4:1)},[trackSize,trackSize]);
  const region = d.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  d.queue.writeBuffer(region,0,new Float32Array([left,top,span,parcels.length?1:0]));
  function draw(target:GPUTextureView, program:GPURenderPipeline, resources:GPUBindingResource[]) {
    const group=d.createBindGroup({layout:program.getBindGroupLayout(0),entries:resources.map((resource,binding)=>({binding,resource}))});
    const pass=encoder.beginRenderPass({colorAttachments:[{view:target,loadOp:"clear",storeOp:"store",clearValue:[0,0,0,1]}]});
    pass.setPipeline(program);pass.setBindGroup(0,group);pass.draw(3);pass.end();
  }
  function bake(size:number,format:GPUTextureFormat,base:GPURenderPipeline,mip:GPURenderPipeline,maps:GPUTextureView[]) {
    const levels=1+Math.floor(Math.log2(size));
    const tex=d.createTexture({size:[size,size],format,mipLevelCount:levels,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
    const level=(i:number)=>tex.createView({baseMipLevel:i,mipLevelCount:1});
    draw(level(0),base,[p!.tile,p!.clamp,...maps,weights.createView(),{buffer:region},track.createView(),geo.createView()]);
    for (let i=1;i<levels;i++) draw(level(i),mip,[p!.clamp,level(i-1)]);
    return tex;
  }
  const color=bake(orbit?1024:2048,"rgba8unorm-srgb",p.albedo,p.colorMip,colors);
  const normalsMap=bake(orbit?256:1024,"rgba8unorm",p.normal,p.normalMip,normals);
  d.queue.submit([encoder.finish()]);track.destroy();region.destroy();
  return {fields,color:color.createView(),normal:normalsMap.createView(),sampler:p.display,
    scale:16/span,offset:[-left/span,-top/span],
    destroy(){color.destroy();normalsMap.destroy();if(!shared){weights.destroy();geo.destroy();}}};
}
