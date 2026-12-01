import test from "node:test";
import assert from "node:assert/strict";
import {bakeGround} from "../src/groundBake.ts";
import {geologyMap,GEO_SIZE,GEO_BASE,GEO_RANGE,COVER_SIZE} from "../src/groundCover.ts";
import {WEST,NORTH,MAP_SIZE} from "../src/terrain.ts";
import {coverX,coverZ,coverColumn,coverRow} from "../src/materialAtlas.ts";

test("geology uses one terrain sample per texel and preserves gradients across packed altitude byte boundaries",()=>{
  let samples=0;
  const world={settings:{water:0},seed:1,landscape:{wetAt:()=>.5,rockStrengthAt:()=>.7,talusAt:()=>.4,waterAt:()=>-Infinity},
    height(x,z){samples++;return .08*(x-WEST)+.03*(z-NORTH)-65;}};
  const data=geologyMap(world),cell=GEO_SIZE*GEO_SIZE,step=COVER_SIZE/GEO_SIZE;
  assert.equal(samples,cell);assert.equal(data.length,8*cell);
  for(let j=1;j<GEO_SIZE;j+=37)for(let i=1;i<GEO_SIZE-1;i+=7){
    const k=j*GEO_SIZE+i,a=4*(cell+k),b=a+4;
    const decode=(hi,lo)=>GEO_BASE+(hi*256+lo)*GEO_RANGE/65535;
    const interpolated=decode((data[a]+data[b])/2,(data[a+1]+data[b+1])/2);
    const x=(coverX((i+.5)*step)+coverX((i+1.5)*step))/2,z=coverZ((j+.5)*step);
    assert.ok(Math.abs(interpolated-(.08*(x-WEST)+.03*(z-NORTH)-65))<.032);
    assert.equal(data[k*4],Math.round(255*Math.hypot(.08,.03)));
    assert.equal(data[a+2],102);
  }
});

test("regional material sectors preserve four-metre core coverage and share exact atlas boundaries",()=>{
  for(let i=0;i<=COVER_SIZE;i++){
    assert.equal(coverColumn(coverX(i)),i);assert.equal(coverRow(coverZ(i)),i);
  }
  assert.equal(coverX(1)-coverX(0),4);
  assert.equal(coverX(COVER_SIZE)-coverX(COVER_SIZE-1),16);
  assert.equal(coverZ(1)-coverZ(0),16);
  assert.equal(coverZ(COVER_SIZE)-coverZ(COVER_SIZE-1),4);
  assert.equal(coverX(COVER_SIZE)-coverX(0),MAP_SIZE);
  assert.equal(coverZ(COVER_SIZE)-coverZ(0),MAP_SIZE);
});

test("streamed terrain tiles share the island's material fields and leave their lifetime with the overview",()=>{
  globalThis.GPUTextureUsage={TEXTURE_BINDING:1,COPY_DST:2,RENDER_ATTACHMENT:4};
  globalThis.GPUBufferUsage={UNIFORM:1,COPY_DST:2};
  const writes=[];
  const device={
    createShaderModule:()=>({}),createRenderPipeline:()=>({getBindGroupLayout(){}}),createSampler:()=>({}),
    createTexture:()=>({disposed:false,createView:()=>({}),destroy(){this.disposed=true;}}),
    createBuffer:()=>({destroy(){}}),createBindGroup:()=>({}),
    createCommandEncoder:()=>({beginRenderPass:()=>({setPipeline(){},setBindGroup(){},draw(){},end(){}}),finish(){}}),
    queue:{writeTexture(_out,bytes){writes.push(bytes.length);},writeBuffer(){},submit(){}}
  };
  const cover=new Uint8Array(COVER_SIZE*COVER_SIZE*4),geo=new Uint8Array(GEO_SIZE*GEO_SIZE*8);
  const maps=[{},{},{},{}];
  const overview=bakeGround(device,cover,geo,[],maps,maps);
  const detail=bakeGround(device,cover,geo,[],maps,maps,[0,0,256],overview.fields);
  assert.equal(writes.filter(n=>n===cover.length).length,1);
  assert.equal(writes.filter(n=>n===geo.length).length,1);
  detail.destroy();assert.equal(overview.fields.weights.disposed,false);
  overview.destroy();assert.equal(overview.fields.weights.disposed,true);assert.equal(overview.fields.geo.disposed,true);
});

