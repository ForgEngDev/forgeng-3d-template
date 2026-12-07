import test from "node:test";
import assert from "node:assert/strict";
import {createQuayReflection} from "../src/quayReflection.ts";
import {quayReflectionMesh} from "../src/quayReflectionMesh.ts";
import {quayElevations,quayTour,quayView,quayMatrix} from "../src/quayVista.ts";
import {ferryReflection,reflectedFerryVisible} from "../src/ferryReflection.ts";
import {FerryTrial} from "../src/ferryTrial.ts";

test("the comparison route starts across the bay and ends outside the same shop window",()=>{
  const terminal={quay:[6600,2,-1615],access:[[6600,2,-1600]]};
  const sites=[[6028,16,-225],[5926,25,-252],[5808,30,-284]].map(origin=>({origin,yaw:0,model:0}));
  const region={ferry:{terminals:[terminal,terminal]},settlements:[{id:"cape",center:[5900,20,-200]}],sites};
  const route=quayTour(region);
  assert.deepEqual(route(-2),route(0));
  assert.deepEqual(route(30),route(45));
  assert.deepEqual(route(30).eye,[5930.8,27.05,-271.4]);
  for(const t of [7,13,18,22,26]){
    const left=route(t-.001).eye,right=route(t+.001).eye;
    assert.ok(Math.hypot(...left.map((v,i)=>v-right[i]))<.01);
  }
  assert.equal(quayTour({...region,sites:[]}),undefined);
});

test("a sloped office blade has matching corners and normals in the facade and water passes",()=>{
  const blade={center:[6012,28,-245],size:[5,.12,.94],yaw:.8,pitch:-.24,tint:"#977758"};
  const region={ferry:{terminals:[]},sites:[],models:[],furniture:[]};
  const mesh=quayReflectionMesh(region,{surface:()=>0},{},[[blade]]),m=quayMatrix(blade);
  const expected=[];
  for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5])
    expected.push([0,1,2].map(k=>m[12+k]+x*m[k]+y*m[k+4]+z*m[k+8]));
  for(let face=0;face<6;face++){
    const base=face*40;
    for(let vertex=0;vertex<4;vertex++){
      const v=mesh.vertices.subarray(base+10*vertex,base+10*vertex+3);
      assert.ok(expected.some(p=>p.every((n,k)=>Math.abs(n-v[k])<.001)));
    }
    const normal=mesh.vertices.subarray(base+3,base+6);
    assert.ok(Math.abs(Math.hypot(...normal)-1)<.00001);
    for(const edge of [10,30]){
      const dot=normal.reduce((sum,n,k)=>sum+n*(mesh.vertices[base+edge+k]-mesh.vertices[base+k]),0);
      assert.ok(Math.abs(dot)<.001);
    }
  }
});

test("the quay uses the real railway deck and original building footprints",()=>{
  const site={origin:[6028,6,-225],yaw:.4,model:0};
  const region={ferry:{terminals:[]},furniture:[],sites:[site],models:[{width:24,depth:16,floors:8,
    skyline:[{id:"weather-roof:0",center:[0,28,0],size:[24,.3,16]}]}]};
  const deck={minX:6080,maxX:6090,minZ:-1300,maxZ:-1290,indices:[0,1,2],
    positions:[6080,18,-1300,6090,18,-1300,6080,18,-1290],normals:[0,1,0,0,1,0,0,1,0]};
  const groups=quayElevations(region);
  assert.ok(groups[0].length>8);assert.equal(groups[1].length,0);
  assert.ok(quayView(region,"riva-hotel"));assert.equal(quayView(region,"riva-office"),undefined);
  const terrain={surface:()=>0};
  const baseline=quayReflectionMesh(region,terrain,{},groups);
  const withRail=quayReflectionMesh(region,terrain,{railConcrete:[deck]},groups);
  assert.equal(withRail.indices.length,baseline.indices.length+3);
  assert.equal(withRail.vertices.length,baseline.vertices.length+30);
  const start=withRail.vertices.findIndex((x,i)=>i%10===0&&x===6080&&withRail.vertices[i+1]===18);
  assert.ok(start>=0);assert.deepEqual([...withRail.vertices.slice(start,start+3)],deck.positions.slice(0,3));
});

test("static shore reflection is reused and refreshes on light, camera or sea-level changes",async()=>{
  let draws=0,live=0;
  const resource=()=>{live++;return {destroy:()=>live--};};
  const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexed(){draws++;},end(){}};
  const device={createShaderModule:()=>({}),createRenderPipelineAsync:async()=>({getBindGroupLayout:()=>({})}),
    createTexture:()=>({...resource(),createView:()=>({})}),
    createBuffer:({size})=>({...resource(),getMappedRange:()=>new ArrayBuffer(size),unmap(){}}),
    createBindGroup:()=>({}),queue:{writeBuffer(){},submit(){}},
    createCommandEncoder:()=>({beginRenderPass:()=>pass,finish:()=>({})})};
  const image=await createQuayReflection(device,{vertices:new Float32Array(30),indices:Uint32Array.of(0,1,2)});
  const vp=new Float32Array(16),eye=[6200,8,-1500],sun=[0,1,0],color=[1,1,1],haze=[.4,.5,.6];
  const update=(level=0)=>image.refresh(vp,eye,sun,level,color,1,haze);
  assert.equal(update(),true);update();assert.equal(draws,1);
  vp[12]=.25;update();haze[1]=.3;update();update(2);assert.equal(draws,4);
  eye[0]=0;assert.equal(update(),false);assert.equal(draws,4);
  eye[0]=6200;update();assert.equal(draws,5);image.destroy();assert.equal(live,0);
});

test("the ferry uses all material groups, drops the previous pose, and keeps the cached shore",async()=>{
  const mesh={positions:Float32Array.of(0,0,0,1,0,0,0,1,0),normals:new Float32Array(9),
    indices:Uint32Array.of(0,1,2),colors:new Float32Array(12).fill(1)};
  const ferry=ferryReflection({body:{details:mesh,paint:{...mesh},glass:{...mesh}}},[.5,.25,.125]);
  assert.deepEqual([...ferry.indices],[0,1,2,3,4,5,6,7,8]);
  assert.deepEqual([...ferry.vertices.slice(36,40)],[.5,.25,.125,-1]);
  const vp=Float32Array.of(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1);
  ferry.matrix.set(vp);
  vp[5]=.25; // Include the entire reflected hull in the mock camera's vertical range.
  assert.equal(reflectedFerryVisible(ferry,vp,0),true);
  const draws=[],copies=[];
  const device={createShaderModule:()=>({}),createRenderPipelineAsync:async()=>({getBindGroupLayout:()=>({})}),
    createTexture:()=>({createView:()=>({}),destroy(){}}),createBuffer:({size})=>({getMappedRange:()=>new ArrayBuffer(size),unmap(){},destroy(){}}),
    createBindGroup:()=>({}),queue:{writeBuffer(){},submit(){}},createCommandEncoder:()=>({
      copyTextureToTexture:(a,b)=>{assert.notEqual(a.texture,b.texture);copies.push(b.texture);},
      beginRenderPass:({label})=>({setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},end(){},drawIndexed(){draws.push(label);}}),
      finish:()=>({})})};
  const output=await createQuayReflection(device,{vertices:mesh.positions,indices:mesh.indices,ferry});
  const draw=()=>output.refresh(vp,[6200,0,-1200],[0,1,0],0,[1,1,1],1,[.4,.5,.6]);
  draw();draw();assert.equal(ferry.draws,1);
  ferry.matrix[12]=.5;draw();assert.equal(ferry.draws,2);
  ferry.enabled=false;draw();assert.equal(output.ferryVisible,false);
  ferry.enabled=true;ferry.matrix[12]=15;draw();assert.equal(output.ferryVisible,false);
  ferry.matrix[12]=0;draw();assert.equal(output.ferryVisible,true);
  assert.deepEqual(draws,["Quay static reflection","Ferry reflection","Ferry reflection","Ferry reflection"]);assert.equal(copies.length,6);
  output.destroy();
});

test("camera time restarts at each ABBA arm and only rendered on-arm hulls count",()=>{
  const trial=new FerryTrial(),arms=[];
  let count=0;
  for(let now=0;!trial.result&&now<32000;now+=20){
    trial.begin(now);if(!trial.elapsed)arms.push(trial.enabled);
    if(trial.enabled)count++;
    trial.frame(now+1,count);
  }
  assert.deepEqual(arms,[false,true,true,false]);
  assert.match(trial.result,/A 50.0 FPS .*crtanja odraza trajekta 0/);
  assert.match(trial.result,/B 50.0 FPS .*crtanja odraza trajekta [1-9]/);
});
