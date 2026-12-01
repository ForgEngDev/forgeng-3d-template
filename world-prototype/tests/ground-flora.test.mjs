import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {groundFlora,floraHeightRange,floraCapacity,meadowRadius,bladeRadius,farMeadowRadius,farFloraCapacity} from "../src/groundFlora.ts";
import {WEST,NORTH,CHUNKS_PER_SIDE,CHUNK_SIZE} from "../src/terrain.ts";
import {landscapeWind} from "../tools/landscape-wind.ts";
import {ForestLod} from "../src/forestLod.ts";
import {groundSites} from "../src/groundSites.ts";
import {meadowBlades} from "../src/meadowModel.ts";

test("deferred grass surveys include neighbouring high ground and run immediately on camera rotation",()=>{
  const flat={positions:Float32Array.of(0,3,0)},ridge={positions:Float32Array.of(0,300,0)};
  const tiles=Array(CHUNKS_PER_SIDE**2).fill(flat);
  tiles[CHUNKS_PER_SIDE+1]=ridge;
  const bounds=floraHeightRange(tiles);
  assert.deepEqual(bounds(WEST+CHUNK_SIZE-6,NORTH+CHUNK_SIZE-6),[3,300]);
  assert.deepEqual(bounds(WEST+12,NORTH+12),[3,3]);
  let probes=0;
  const terrain={settings:{water:0},base:()=>3,surface:()=>{probes++;return 3;},biome:()=>"grass",seed:22,
    landscape:{wetAt:()=>.35},waterLevel:()=>0};
  const soil=new Uint8Array(32*32*4);for(let i=2;i<soil.length;i+=4)soil[i]=155;
  const field=groundFlora({settings:{seed:"turn"},roads:[],parcels:[]},terrain,soil,undefined,bounds);
  const counts={},sinks=Object.fromEntries(["grass","fern","flowers","far"].map(k=>[k,{write(){},resize(n){counts[k]=n;}}]));
  const eye=[2000,5,500];
  field(eye,sinks,undefined,520,()=>true,sinks.far);assert.equal(probes,0);
  field(eye,sinks,undefined,520,()=>false,sinks.far);assert.ok(counts.grass>0 && probes>0);
  const first={...counts},surveyed=probes;
  field(eye,sinks,undefined,520,()=>true,sinks.far);assert.equal(counts.grass,0);
  field(eye,sinks,undefined,520,()=>false,sinks.far);assert.deepEqual(counts,first);assert.equal(probes,surveyed);
});

test("botanical mesh tiers fit their baked crown views and reduce geometry at distance",()=>{
  for(const species of ["palm","willow","poplar","fir","pine","scrub"]){
    const counts=[];
    for(const tier of ["stand","middle"]){
      const path=new URL("../src/assets/landscape/"+species+"-"+tier+".bin",import.meta.url);
      const data=readFileSync(path),n=data.readUInt32LE(0),count=data.readUInt32LE(4);
      assert.equal(data.length,8+n*32+count*4);
      for(let i=0;i<n;i++){
        const x=data.readFloatLE(8+i*12),y=data.readFloatLE(12+i*12),z=data.readFloatLE(16+i*12);
        assert.ok(Math.abs(x)<.59 && Math.abs(z)<.59 && y>-.035 && y<1.08,species+" "+tier);
      }
      counts.push(count/3);
    }
    assert.ok(counts[1]<counts[0]*.3 && counts[1]<600);
  }
});

test("streamed ground plants respect corridors, soil and water, and return to the same places",()=>{
  const world={roads:[{width:6,points:[[2000,6,-120],[2000,6,120]]}],parcels:[],settings:{seed:"stream"}};
  const terrain={settings:{water:0},base:()=>6,surface:()=>6,biome:()=>"grass",seed:22,landscape:{wetAt:()=>.35},waterLevel:(x,z)=>z>16?7:0};
  const soil=new Uint8Array(32*32*4);
  for(let i=2;i<soil.length;i+=4)soil[i]=155;
  const field=groundFlora(world,terrain,soil),instances={grass:[],fern:[],flowers:[],blades:[]};
  const sinks=Object.fromEntries(Object.entries(instances).map(([name,list])=>[name,{
    write:(i,m)=>list[i]=Array.from(m),
    resize:n=>list.length=n,
  }]));
  const here=[2000,7.6,0];
  const capture=()=>JSON.stringify(instances);
  field(here,sinks,sinks.blades);
  assert.ok(instances.grass.length>20 && instances.fern.length>0);
  assert.ok(instances.blades.length>0 && instances.blades.length<instances.grass.length);
  for(const [name,list] of Object.entries(instances))for(const m of list){
    assert.ok(Math.abs(m[12]-2000)>=4.29 && m[14]<=16);
    assert.ok(Math.hypot(m[12]-2000,m[14])<(name==="blades"?bladeRadius:meadowRadius));
  }
  assert.ok(instances.grass.length+instances.fern.length<floraCapacity);
  const initial=capture();
  field(here,sinks,sinks.blades,520,()=>true);
  assert.equal(Object.values(instances).flat().length,0);
  field(here,sinks,sinks.blades,520,()=>false);
  assert.equal(capture(),initial);
  const normalCount=instances.grass.length;
  field(here,sinks,sinks.blades,270);
  assert.ok(instances.grass.length>0 && instances.grass.length<normalCount);
  field([2000,55,0],sinks,sinks.blades);
  assert.equal(instances.grass.length+instances.fern.length+instances.blades.length,0);
  field([2200,7.6,0],sinks,sinks.blades);
  field(here,sinks,sinks.blades);
  assert.equal(capture(),initial);
});

test("meadow silhouettes persist through ascent, thin gradually and keep their roots when tiles change tiers",()=>{
  const world={roads:[],parcels:[],settings:{seed:"aerial meadow"}};
  const terrain={settings:{water:0},base:()=>8,surface:()=>8,biome:()=>"grass",seed:22,waterLevel:()=>0,landscape:{wetAt:()=>.30}};
  const soil=new Uint8Array(32*32*4);
  for(let i=3;i<soil.length;i+=4)soil[i]=200;
  const field=groundFlora(world,terrain,soil),lists={grass:[],fern:[],flowers:[],blades:[],far:[]};
  const sinks=Object.fromEntries(Object.entries(lists).map(([k,list])=>[k,{
    write:(i,m,c)=>list[i]=[m[12],m[14],m[5],...c],resize:n=>list.length=n
  }]));
  function sample(height,x=2000,dormant=false){
    field([x,8+height,500],sinks,sinks.blades,520,undefined,sinks.far,dormant);
    assert.ok(lists.far.length<farFloraCapacity);
    return lists.far.reduce((total,plant)=>total+plant[2],0);
  }
  const lower=sample(46),upper=sample(50);
  assert.ok(upper>lower*.75 && upper<=lower);
  assert.equal(lists.grass.length,0);
  const initial=new Map(lists.far.map(p=>[p.slice(0,2).join(),p.slice(3).join()]));
  sample(50,2060);
  const shared=lists.far.filter(p=>initial.get(p.slice(0,2).join())===p.slice(3).join());
  assert.ok(shared.length>200);
  assert.equal(sample(50),upper);
  const mid=sample(85),far=sample(110);
  assert.ok(upper>mid && mid>far && far>0);
  const ridge=sample(150);
  assert.ok(ridge>0 && ridge<far);
  assert.equal(sample(farMeadowRadius+2),0);
  assert.equal(sample(50),upper);
  assert.equal(sample(50,2000,true),0);
  assert.equal(sample(50),upper);
  // From the same altitude a hillside is still close, while the valley
  // floor below the camera can already be beyond geometrical LOD range.
  const hill=x=>8+Math.max(0,Math.min(80,(x-2000)*1.2));
  const slope=groundFlora(world,{...terrain,base:hill,surface:hill},soil);
  slope([2000,farMeadowRadius+30,500],sinks,sinks.blades,520,undefined,sinks.far);
  assert.ok(lists.far.length>0 && lists.far.every(([x])=>x>2000));
});

test("ground foliage fits its full footprint beside real paths, hardscape, rocks and planted pockets",()=>{
  const rectangle=(l,r,b,t)=>[[l,b],[r,b],[r,t],[l,t]];
  const sites=groundSites({roads:[{id:"lane",width:6,points:[[0,6,-20],[0,6,20]]}],parcels:[],
    region:{gardens:[rectangle(3,7,-4,4)],plazas:[rectangle(23,28,-2,2)],trails:[[[40,6,-20],[40,6,20]]]}},
    [{origin:[56,6,0],length:2,width:1,yaw:0}]);
  const fits=(x,r=.7)=>sites.clear(x,0,6,r,.5,sites.bed(x,0,r));
  assert.equal(fits(24),false);
  assert.equal(fits(22.5),false);
  assert.equal(fits(21),true);
  assert.equal(fits(2.8),false);
  assert.equal(fits(3.4),false);
  assert.equal(fits(4.3),true);
  assert.equal(fits(41.5),false);
  assert.equal(fits(43),true);
  assert.equal(fits(58.5),false);
  assert.equal(fits(60),true);
});

test("coarser blade mesh retains a subset of the same leaves without any horizontal turf sheet",()=>{
  const points=mesh=>Array.from({length:mesh.positions.length/3},(_,i)=>mesh.positions.slice(3*i,3*i+3).join(",")).sort();
  const near=meadowBlades(),base=meadowBlades(192,1,"base"),extra=meadowBlades(192,1,"detail");
  const far=meadowBlades(192,1,"far");
  assert.deepEqual([...points(base),...points(extra)].sort(),points(near));
  assert.ok(base.indices.length<near.indices.length*.27);
  assert.ok(far.indices.length>0 && far.indices.length<base.indices.length/2);
  // At a grazing angle the far tier must still cover a stand of grass. The
  // covered area of the previous handful of proxy blades was too small.
  for(const elevation of [.10,1.52])for(const heading of [0,.78,1.57]){
    const eye=[Math.cos(heading)*Math.cos(elevation),Math.sin(elevation),Math.sin(heading)*Math.cos(elevation)];
    let area=0;
    for(let k=0;k<far.indices.length;k+=3){
      const [a,b,c]=far.indices.slice(k,k+3).map(i=>far.positions.slice(i*3,i*3+3));
      const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
      const face=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      area+=Math.abs(face.reduce((sum,n,i)=>sum+n*eye[i],0))/2;
    }
    assert.ok(area>.22 && area<1.6,`projected leaf area ${area}`);
  }
  for(let i=0;i<near.indices.length;i+=3){
    const heights=near.indices.slice(i,i+3).map(k=>near.positions[k*3+1]);
    assert.ok(Math.max(...heights)-Math.min(...heights)>.01);
  }
});

test("arid lowlands have fewer, warmer blades than flowering meadows; exposed rock stays bare",()=>{
  const world={roads:[],parcels:[],settings:{seed:"arid"}};
  const soil=new Uint8Array(16*16*4);
  for(let i=0;i<soil.length;i+=4){soil[i+2]=34;soil[i+3]=200;}
  function sample(z,rock=false){
    const terrain={settings:{water:0},base:()=>8,surface:()=>8,biome:()=>rock?"rock":"grass",seed:22,waterLevel:()=>0,landscape:{wetAt:()=>.08}};
    const colors={grass:[],fern:[],flowers:[]};
    const sinks=Object.fromEntries(Object.entries(colors).map(([name,list])=>[name,{write:(i,m,c)=>list[i]=c,resize:n=>list.length=n}]));
    groundFlora(world,terrain,soil)([2000,9,z],sinks);
    return colors;
  }
  const dry=sample(-3000),meadow=sample(500),stone=sample(500,true);
  assert.ok(dry.grass.length>0 && dry.grass.length<meadow.grass.length*.7);
  assert.ok(dry.grass.every(c=>c[0]>c[1]) && meadow.grass.every(c=>c[1]>c[0]));
  assert.ok(meadow.flowers.length>0 && dry.flowers.length===0);
  assert.equal(stone.grass.length+stone.flowers.length+stone.fern.length,0);
});

test("a shrub smaller than one pixel leaves the GPU list, while the tree canopy remains",()=>{
  const bush={kind:"boxwood",scale:2,origin:[0,0,0],yaw:0};
  const shrub=new ForestLod([bush],true),tree=new ForestLod([bush]);
  const look=(lod,z)=>lod.update([0,1,-z],0,0,1,360,()=>false,2.5);
  for(const lod of [shrub,tree])look(lod,120);
  assert.equal(shrub.levels.far.count,1);
  for(const lod of [shrub,tree])look(lod,1200);
  assert.equal(shrub.levels.far.count,0);
  assert.equal(tree.levels.far.count,1);
  look(shrub,12);
  assert.equal(shrub.levels.middle.count,1);
});

test("world wind applies the same position function to every instanced colour, depth and masked shadow shader",()=>{
  const dir="../../src/vendor/forgeng/runtime/renderer/";
  for(const [name,count] of [["shader-stack",4],["embedded-wgsl",1]]){
    const src=readFileSync(new URL(dir+"forge-pipeline-"+name+".esm.js",import.meta.url),"utf8");
    const {code}=landscapeWind(src);
    assert.equal(code.match(/let windPoint=select\(root.xz,pos0.xz,blade\)/g)?.length,count);
    assert.equal(code.match(/let time=camera.padding\*1.25;/g)?.length,count);
    for (const motion of code.matchAll(/let stemWave=[\s\S]*?worldPos4\+=vec4f\(woodOffset,0\.\);/g)) {
      assert.ok(!motion[0].includes("//"),"a line comment would hide the rest of the compacted vertex shader");
    }
    assert.equal(code.includes("let posSeedW="),false);
    if(name==="shader-stack"){
      const masked=code.slice(code.indexOf("@vertex fn vs_shadow_masked("),code.indexOf("@fragment fn fs_shadow_masked("));
      assert.ok(masked.includes("if(material.advanced1.z>1.5)") && masked.includes("let time=camera.padding"));
    }else{
      const start=code.indexOf("@vertex fn vs(input:VertexInput,@builtin(instance_index)instanceIndex:u32)->@builtin(position)");
      assert.ok(start>=0);
      const pass=code.slice(start,code.indexOf("else if(animMode>0.5)",start));
      assert.equal(pass.includes("input.uv"),false);
    }
    assert.equal(code.match(/worldPos4=vec4<f32>\(pos0.x\+rise\*windSlope.x/g)?.length,count);
    assert.equal(code.match(/rise=max\(0\.,(?:localPos|input.position).y\*inst.worldMatrix\[1\].y\)/g)?.length,count);
  }
});

