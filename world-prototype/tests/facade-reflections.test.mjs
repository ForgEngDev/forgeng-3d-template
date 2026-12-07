import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {facadeReflections} from "../tools/facade-reflections.ts";
import {treeLighting} from "../tools/tree-lighting.ts";
import {vehicleLampShader} from "../tools/vehicle-lamp-shader.ts";
import {LocalReflections,reflectionAtlasWidth} from "../src/localReflections.ts";
import {ReflectionGround,reflectionGroundSize} from "../src/reflectionGround.ts";
import {ReflectionShapes} from "../src/reflectionShapes.ts";
import {ForestLod} from "../src/forestLod.ts";
import {canopyMask,leafCovered} from "../src/reflectionLeafMasks.ts";
import {obalaPlantTier} from "../src/treesAdapter.ts";
import * as treesApi from "../vendor/trees/trees.esm.js";
import {Terrain} from "../src/terrain.ts";
import {DEFAULTS} from "../src/contracts.ts";
import {bakeReflectionGround} from "../tools/bake-reflection-ground.mjs";

test("published reflection ground is byte-exact through layer, height, phase, and sector changes",()=>{
  let samples=0;
  const terrain={edits:[],settings:{water:3},waterLevel:()=>terrain.settings.water,
    surface:(x,z)=>{samples++;return (x*.125+z*.375)%37-2;}};
  const roads={roads:[{positions:new Float32Array([5580,45,-500,6000,45,-490,6000,45,-250]),
    indices:new Uint32Array([0,1,2]),minX:5580,maxX:6000,minZ:-500,maxZ:-250}]};
  const field=bakeReflectionGround(new ReflectionGround(terrain,roads));
  const cold=new ReflectionGround(terrain,roads),baked=new ReflectionGround(terrain,roads,field);
  function check(origin,roads,usesPacket){
    const expected=cold.sample(origin,roads),before=samples,got=baked.sample(origin,roads);
    assert.deepEqual(got,expected);
    if(usesPacket)assert.equal(samples,before);else assert.ok(samples>before);
  }
  for(const roads of [true,false])for(const x of [5584,5584.5,5585])for(const z of [-496,-495.5,-495]){
    check([x,16,z],roads,true);
  }
  check([6048,-32,-240],true,true);
  check([5584,0,-496],true,true);
  check([5584,.001,-496],true,false);
  check([5584,32,-496],true,true);
  check([5568,0,-496],true,false);
  check([5584,0,-496],true,true);
  terrain.edits.push({});
  check([5584,0,-496],true,false);
  const invalid=new ReflectionGround(terrain,roads,{...field,data:new Uint8Array(9)});
  const before=samples;
  invalid.sample([5584,0,-496],true);
  assert.ok(samples>before);
});

test("the reflection raster uses the terrain mesh heights across changes in grid spacing",()=>{
  const terrain=new Terrain(DEFAULTS,[]),sample=terrain.rasterSurfaceSampler();
  for(const [left,top] of [[-135,-143],[112,118],[1915,-129],[5680,-395]]){
    for(let z=top+.75;z<top+35;z+=1.5)for(let x=left+.75;x<left+35;x+=1.5){
      assert.equal(sample(x,z),terrain.surface(x,z));
    }
  }
});

test("overlapping reflection windows reuse only texels from the same world coordinates",()=>{
  let samples=0;
  const terrain={edits:[],settings:{water:1},surface:(x,z)=>{samples++;return 5*Math.cos(x*.27+z*.42);},
    waterLevel:()=>terrain.settings.water};
  const cached=new ReflectionGround(terrain,{});
  let fullySampled=0,actuallySampled=0;
  for(const xz of [[-32,0],[-16,16],[0,32],[16,48],[-32,0],[960,480],[1008,432]]){
    let origin=[xz[0],16,xz[1]];
    const start=samples,got=cached.sample(origin,true);
    actuallySampled+=samples-start;fullySampled+=reflectionGroundSize**2;
    assert.deepEqual(got,new ReflectionGround(terrain,{}).sample(origin,true));
  }
  assert.ok(actuallySampled<fullySampled-2*reflectionGroundSize**2*.5);
  terrain.settings.water=5;
  assert.deepEqual(cached.sample([1008,16,432],true),new ReflectionGround(terrain,{}).sample([1008,16,432],true));
});

test("a triangle extending into an adjacent reflection window retains its layer and encoded height",()=>{
  const positions=new Float32Array([-400,9,-16,800,9,-16,800,9,16]);
  const road={positions,indices:new Uint32Array([0,1,2]),minX:-400,maxX:800,minZ:-16,maxZ:16};
  const terrain={surface:()=>-2,waterLevel:()=>0};
  const ground=new ReflectionGround(terrain,{roads:[road]});
  for(const [left,base,roads] of [[-16,0,true],[176,0,true],[192,0,true],[192,16,true],[192,16,false],[176,0,true]]){
    const pixels=ground.sample([left,base,-16],roads);
    for(let j=0;j<reflectionGroundSize;j++)for(let i=0;i<reflectionGroundSize;i++){
      const x=left+(i+.5)*1.5,z=-16+(j+.5)*1.5;
      const onRoad=roads&&z<=-16+(x+400)*32/1200+.00032;
      const offset=4*(j*reflectionGroundSize+i);
      assert.equal(pixels[offset+2],onRoad?2:1);
      assert.equal((pixels[offset]<<8)+pixels[offset+1],32768+((onRoad?9:0)-base)*64);
    }
  }
});

test("the instanced and meshlet façade paths retain reflections after adding foliage and vehicle lighting",()=>{
  const raw=readFileSync(new URL("../../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js",import.meta.url),"utf8");
  const lit=vehicleLampShader(treeLighting(raw));
  const result=facadeReflections(lit,2);
  const fragments=[...result.matchAll(/@fragment fn fs_main\(/g)];
  const instanced=fragments.map(({index},i)=>result.slice(index,fragments[i+1]?.index??result.length))
    .filter(fragment=>fragment.includes("let inst=entityBuffer[in.instanceIndex]"))
    .filter(fragment=>fragment.includes("var finalColor=(directLighting+ambient)*crownAmbient+emissiveColor;"));
  assert.equal(instanced.length,2);
  for(const fragment of instanced){
    assert.match(fragment,/let probe=cityLight\(/);
    assert.match(fragment,/let room=cityOccupied\(/);
    assert.match(fragment,/if\(vehicleMaterial && material.params.x>.99/);
    assert.match(fragment,/footprint<\.85 && textureDimensions\(emissiveTexture\).y>1024u/);
  }
  assert.match(result,/inst\.surfaceGridEnable\)\.rgb\*material\.params\.z\*vehicleGlow/);
  assert.throws(()=>facadeReflections(lit.replaceAll("*crownAmbient+emissiveColor;",";"),2),/instanced facade stages/);
});

test("the live reflection atlas indexes traffic, people and trees at their world positions",()=>{
  const field=new LocalReflections(),eye=[5772,55,320],tree={origin:[5780,54,332],kind:"oak",yaw:0,scale:6};
  field.setTrees([tree,{...tree,origin:[6080,54,332]}]);
  const vehicle={body:{details:{positions:new Float32Array([-2,.3,-1,2,1.8,1])}}};
  const pose=new Float32Array([0,0,1,0,0,1,0,0,-1,0,0,0,5778,54,322,1]);
  const look={height:1.75,width:1,skin:[.6,.3,.2],shirt:[.1,.2,.3],trousers:[.1,.1,.1]};
  assert.ok(field.begin(eye,0,true,true,true));
  field.vehicle(pose,vehicle,[.5,.1,.1]);
  field.person(5782,55,326,0,look);
  field.vegetation("summer");
  const pixels=field.finish();
  const pair=i=>[pixels[4*i]*256+pixels[4*i+1],pixels[4*i+2]*256+pixels[4*i+3]];
  assert.equal(pixels.length,reflectionAtlasWidth*8*4);
  assert.equal(pair(1)[1],7);
  const [left,top]=pair(0).map(n=>n-32768);
  const values=Array.from({length:7},(_,i)=>pair(146+i*5).map((value,axis)=>value/128-32+(axis===0?left:top)));
  assert.deepEqual(values,[[5778,322],[5778,322],[5782,326],[5782,326],[5782,326],[5780,332],[5780,332]]);
  const cellAt=(x,z)=>2+Math.floor((x-left)/16)+12*Math.floor((z-top)/16);
  for(const [x,z,id] of [[5778,322,0],[5782,326,2],[5780,332,5]]){
    const [offset,count]=pair(cellAt(x,z));
    const occupants=Array.from({length:Math.ceil(count/2)},(_,i)=>pair(offset+i)).flat().slice(0,count);
    assert.ok(occupants.includes(id));
  }
  assert.equal(field.begin(eye,10,true,true,true),false);
  assert.ok(field.begin(eye,11,true,false,false));
  field.finish();
  assert.equal(pair(1)[1],0);
});

test("the near reflection field preserves separate materials and gaps from the meshes",()=>{
  const shapes=new ReflectionShapes();
  const triangles=(y,x=0)=>({positions:new Float32Array([x-1,y,-1,x+1,y,-1,x,y,1]),indices:new Uint32Array([0,1,2])});
  const asset={body:{details:triangles(.5),paint:triangles(.65),glass:triangles(1.05)},
    wheels:[{rotating:triangles(.12),mounts:[{pivot:[0,0,-1]}]}]};
  assert.equal(shapes.vehicle(asset).kind,2);
  assert.equal(shapes.vehicle(asset).kind,2);
  shapes.setPalm([triangles(0)],[triangles(1,2)]);
  assert.equal(shapes.palm.kind,3);
  const uploads=[];
  shapes.upload({writeTexture(dest,data){uploads.push({origin:dest.origin,data});}},{},1160);
  assert.equal(uploads.length,2);
  assert.deepEqual(uploads.map(u=>u.origin),[[0,1160],[128,1160]]);
  assert.deepEqual([...new Set(uploads[0].data)].sort(),[0,1,2,3,4]);
  assert.deepEqual([...new Set(uploads[1].data)].sort(),[0,5,6]);
  assert.ok(uploads[0].data.filter(m=>m===0).length>uploads[0].data.length*.8);
});

test("reflected crowns use the planted instance transform, retain open sky and replace summer foliage in winter",()=>{
  const field=new LocalReflections(),tree={kind:"oak",origin:[14,2,5],yaw:1.12,scale:6};
  const leaf=x=>({kind:"oak",texture:"trees-foliage",mesh:{positions:[x,1,0,x+.32,1.4,.3,x,1.4,.1],indices:[0,1,2]}});
  const trunk={kind:"oak",texture:"trees-bark",mesh:{positions:[.4,0,0,.43,0,.05,.5,1.2,.1],indices:[0,1,2]}};
  field.shapes.setTrees([leaf(-.3),leaf(1.3),trunk]);
  const summer=field.shapes.trees.get("oak"),writes=[];
  const queue={writeTexture(dst,data){writes.push([dst.origin,data]);}};
  field.shapes.upload(queue,{},1160);
  assert.equal(writes.length,1);
  const [address,voxels]=writes[0];
  assert.equal(address[1],1592+64*(summer.kind-130));
  assert.equal(voxels.length,64**3);
  assert.ok(voxels.some(m=>m>=8)&&voxels.includes(5));
  // At the crown's top there is a gap between the two clusters across every depth slice.
  for(let z=0;z<64;z++)for(let y=59;y<64;y++)assert.equal(voxels[32+64*(y+64*z)],0);
  field.setTrees([tree]);field.begin(tree.origin,0,true,true,true);field.vegetation("summer");
  const pixels=field.finish(),pair=i=>[pixels[i*4]*256+pixels[i*4+1],pixels[i*4+2]*256+pixels[i*4+3]];
  assert.equal(pair(1)[1],1);assert.equal(pair(149)[1],summer.kind);
  const mat=new ForestLod([tree]).matrices[0],[x,y,z]=summer.center;
  for(const [axis,value] of [[0,pair(146)[0]/128-32+pair(0)[0]-32768],[2,pair(146)[1]/128-32+pair(0)[1]-32768]])
    assert.ok(Math.abs(value-(mat[axis]*x+mat[4+axis]*y+mat[8+axis]*z+mat[12+axis]))<.005);
  assert.ok(Math.abs(Math.cos(pair(147)[1]*2*Math.PI/65535)-Math.cos(-tree.yaw))<.0001);
  assert.ok(Math.abs(Math.sin(pair(147)[1]*2*Math.PI/65535)-Math.sin(-tree.yaw))<.0001);
  field.shapes.upload(queue,{},1160);assert.equal(writes.length,1);
  field.shapes.setTrees([trunk]);field.shapes.upload(queue,{},1160);
  assert.deepEqual(writes[1][0],address);assert.deepEqual([...new Set(writes[1][1])].sort(),[0,5]);
});

test("the shipped palm's single botanical mesh yields bark, fronds and gaps between fronds",()=>{
  const model=obalaPlantTier(treesApi,"palm","near","summer");
  const shapes=new ReflectionShapes();shapes.setTrees(model);
  assert.ok(shapes.trees.has("palm"));
  const writes=[];
  shapes.upload({writeTexture(_,data){writes.push(data);}}, {},1160);
  assert.equal(writes.length,2);
  const bvh=writes.find(bytes=>bytes.length===65536),data=writes.find(bytes=>bytes.length===64**3);
  const headers=new Uint32Array(bvh.buffer,bvh.byteOffset,4);
  assert.ok(headers[0]>0&&headers[1]<headers[2]&&headers[2]<headers[3]);
  const present=(x,y,fn)=>{for(let z=0;z<64;z++)if(fn(data[x+64*(y+64*z)]))return true;return false;};
  let bark=0,leaves=0;
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    if(y<32&&present(x,y,m=>m===5))bark++;
    if(y>32&&present(x,y,m=>m>=8))leaves++;
  }
  assert.ok(bark>0&&leaves>50);
  assert.ok(Array.from({length:30},(_,i)=>i+32).some(y=>{
    const row=Array.from({length:64},(_,x)=>present(x,y,m=>m>=8));
    return row.slice(row.indexOf(true),row.lastIndexOf(true)).includes(false);
  }));
});

test("alpha-cut leaf cards keep their transparent regions out of the reflection volume",()=>{
  for(const covered of [true,false]){
    let index=0;
    while(index<128*128&&leafCovered(canopyMask,(index%128+.5)/128,(Math.floor(index/128)+.5)/128)!==covered)index++;
    assert.ok(index<128*128);
    const uv=[(index%128+.5)/128,(Math.floor(index/128)+.5)/128];
    const shapes=new ReflectionShapes();shapes.setTrees([{kind:"birch",texture:"canopy",mesh:{positions:[0,0,0,1,1,0,0,1,1],uvs:[...uv,...uv,...uv],indices:[0,1,2]}}]);
    shapes.upload({writeTexture(_,data){assert.equal(data.some(v=>v!==0),covered);}}, {},1160);
  }
});

test("the reflection ground samples road and sidewalk at the ray's actual location",()=>{
  const road={positions:new Float32Array([0,5.08,0,6,5.08,0,6,5.08,6,0,5.08,6]),
    indices:new Uint32Array([0,1,2,0,2,3]),minX:0,maxX:6,minZ:0,maxZ:6};
  const sidewalk={...road,minX:6,maxX:12,positions:Float32Array.from(road.positions,(v,i)=>v+(i%3===0?6:i%3===1?.12:0))};
  const grid=new ReflectionGround({surface:()=>5,waterLevel:()=>0},{roads:[road],sidewalks:[sidewalk]});
  const data=grid.sample([0,0,0],true);
  assert.ok(data);
  const texel=(x,z)=>[...data.slice(4*(z*reflectionGroundSize+x),4*(z*reflectionGroundSize+x)+4)];
  assert.deepEqual([texel(2,2)[2],texel(5,2)[2],texel(9,2)[2]],[2,5,0]);
  const offset=texel(5,2);
  assert.ok(Math.abs((offset[0]*256+offset[1]-32768)/64-5.2)<.01);
  assert.equal(grid.sample([0,0,0],true),undefined);
  grid.sample([0,0,0],false);
  assert.equal(texel(2,2)[2],0);
});
