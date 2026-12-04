import assert from "node:assert/strict";
import test from "node:test";
import {openingTrees} from "../src/openingTrees.ts";
import {buildObalaTreesSurfaces,loadTreesApi,nativeTreeProxies,obalaPlantTier} from "../src/treesAdapter.ts";
import {woodlandTreeKind} from "../src/planting.ts";
import {bareTree} from "../src/vegetationSeason.ts";
import {createCameraFrustum} from "../src/cameraFrustum.ts";
import {testCamera} from "./testCamera.mjs";

const triangle={positions:new Float32Array([0,0,0,1,0,0,0,12,0]),indices:new Uint32Array([0,1,2])};
function fixture(){
  const meshes=[],requests=[],prepared=[];
  const api={getBotanicalAsset(species,seed,options){
    requests.push({species,seed,...options});
    return {height:18,obalaScale:12,obalaMaterials:{bark:"botanical",foliage:species==="spruce"?"fir-needles":"solid-foliage"},bark:triangle,foliage:triangle,blossom:species==="hornbeam"?triangle:null};
  }};
  const binding={api,materials:{async prepareObala(roles){prepared.push(...roles);},apply(mesh,role,finish){assert.ok(!finish || prepared.includes(finish));mesh.role=role;mesh.finish=finish;}}};
  const scene={add:{instancedMesh(geometry,capacity){
    const mesh={geometry,capacity,matrices:[],colors:[],count:0,destroyed:false,
      setColor(...color){assert.deepEqual(color,[1,1,1,1]);},
      setInstanceCount(n){assert.ok(n<=capacity);this.count=n;},
      setInstanceMatrix(i,m){assert.ok(i<capacity);this.matrices[i]=[...m];},
      setInstanceColor(i,...rgba){assert.ok(rgba.every(Number.isFinite));this.colors[i]=rgba;},
      destroy(){assert.equal(this.destroyed,false);this.destroyed=true;}
    };
    return {name(n){mesh.name=n;return this;},castShadows(){return this;},skipCooperativeYield(){return this;},
      async build(){meshes.push(mesh);return mesh;}};
  }}};
  return {scene,meshes,requests,binding,active:()=>meshes.filter(m=>!m.destroyed && m.count)};
}
const site=(x,z=0)=>[x,0,z,-.75,10,1,1,1];
const local=()=>({kind:"cherry",mesh:triangle,texture:"crown",color:"#ffffff"});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function view(distance){
  const eye=[0,5,-distance],camera=testCamera(eye,[0,5,0],{far:3000});
  return {eye,matrix:camera.viewProjectionMatrix,focal:360,outside:createCameraFrustum(camera.viewProjectionMatrix).outsideSphere,shadowReach:2.5};
}
async function until(check,update){
  for(let n=0;n<150;n++){
    update();
    if(check())return;
    await pause(2);
  }
  assert.fail("Tree batches did not reach the requested state");
}

test("the opening and full world share native placement scale, canonical species and material finishes",()=>{
  const {binding:{api},requests}=fixture();
  const cherry=obalaPlantTier(api,"cherry","near");
  assert.deepEqual(cherry.map(s=>s.texture),["trees-bark","trees-foliage","trees-blossom"]);
  assert.equal(cherry[0].mesh.positions[7],1);
  assert.deepEqual(requests[0],{species:"hornbeam",seed:11,lod:"hero",season:"summer"});
  assert.equal(cherry[1].treesFinish,"solid-foliage");
  const full=buildObalaTreesSurfaces(api);
  assert.equal(full.find(s=>s.kind==="cherry" && !s.middle && !s.far),cherry[0]);
  assert.ok(nativeTreeProxies.every(kind=>!full.some(s=>s.kind===kind && s.far)));
  assert.equal(full.find(s=>s.kind==="fir" && s.texture==="trees-foliage").treesFinish,"fir-needles");
  for(const [kind,species] of [["alderA","alder_a"],["alderB","alder_b"],["hornbeam","hornbeam"]]){
    assert.ok(obalaPlantTier(api,kind,"far").every(s=>s.kind===kind && s.far));
    assert.ok(requests.some(r=>r.species===species && r.lod==="distant"));
  }
});

test("the pinned delivery bundle contains three distinct woodland species with correctly scaled seasonal meshes",async()=>{
  const api=await loadTreesApi();
  const batches=buildObalaTreesSurfaces(api,"summer",new Set(["oak","beech","birch"]));
  assert.deepEqual(new Set(batches.map(batch=>batch.kind)),new Set(["oak","beech","birch"]));
  for(const [kind,species] of [["oak","english_oak"],["beech","european_beech"],["birch","silver_birch"]]){
    assert.ok(api.BOTANICAL_CATALOG.some(entry=>entry.kind===species));
    assert.ok(nativeTreeProxies.includes(kind));
    assert.equal(bareTree(kind).indices.length/3,10);
    const medium=obalaPlantTier(api,kind,"middle");
    const foliage=medium.find(batch=>batch.texture==="trees-foliage").mesh;
    let height=0;
    for(let i=1;i<foliage.positions.length;i+=3)height=Math.max(height,foliage.positions[i]);
    assert.ok(height>.85 && height<1.10);
    assert.ok(!obalaPlantTier(api,kind,"middle","winter").some(batch=>batch.texture==="trees-foliage"));
  }
});

test("baked and live coordinates choose the same woodland tree without replacing young trees",()=>{
  const placed=new Set();
  for(let i=0;i<2000;i++){
    const x=-1711.677+i*1.35,z=1823.483-i*.81;
    const kind=woodlandTreeKind("hornbeam",x,z,14);
    assert.equal(kind,woodlandTreeKind("hornbeam",Math.fround(x),Math.fround(z),14));
    assert.equal(woodlandTreeKind("hornbeam",x,z,8),"hornbeam");
    placed.add(kind);
  }
  assert.deepEqual(placed,new Set(["hornbeam","oak","beech","birch"]));
});

test("a slow VPS leaves the first frame available, keeps the proxy resident and only allocates visible hero trees",async()=>{
  const {scene,meshes,requests,binding,active}=fixture();
  let connect;
  const trees=openingTrees(scene,new AbortController().signal,()=>{},()=>new Promise(resolve=>{connect=resolve;}));
  try{
    const sites=new Float32Array([...Array.from({length:199},(_,i)=>site(7000+50*i)),site(0)].flat());
    await trees.add("cherry",sites,local,async(mesh,role)=>{mesh.role=role;});
    const near=view(13),far=view(700);
    trees.update(near);
    assert.deepEqual(active().map(m=>[m.role,m.count]),[["crown",1]]);
    connect(binding);
    await until(()=>active().some(m=>m.name.endsWith("-near")),()=>trees.update(near));
    assert.equal(meshes.find(m=>m.role==="crown").destroyed,false);
    assert.deepEqual(active().map(m=>m.role).sort(),["bark","blossom","foliage"]);
    for(const mesh of active()){
      assert.equal(mesh.count,1);assert.ok(mesh.capacity<sites.length/8);
      assert.equal(mesh.matrices[0][5],10);assert.equal(mesh.geometry.positions[7],1);
      assert.equal(mesh.colors[0][3],1);
    }
    trees.update(far);
    assert.ok(active().every(m=>m.name.endsWith("-far") && m.count===1));
    assert.deepEqual(active().map(m=>m.role),["crown"]);
    assert.ok(requests.every(r=>r.species==="hornbeam" && r.lod!=="distant"));
  }finally{trees.dispose();}
  assert.ok(meshes.every(m=>m.destroyed));
});

test("while two tiers are streaming, their transition masks collapse to one solid proxy",async()=>{
  const {scene,meshes,binding,active}=fixture();
  let connect;
  const trees=openingTrees(scene,new AbortController().signal,()=>{},()=>new Promise(resolve=>{connect=resolve;}));
  try{
    await trees.add("cherry",new Float32Array(site(0)),local,async()=>{});
    const mixed=view(19);
    trees.update(mixed);
    assert.equal(active().length,1);assert.equal(active()[0].count,1);assert.equal(active()[0].colors[0][3],1);
    connect(binding);
    await until(()=>active().some(m=>m.name.endsWith("-near")) && active().some(m=>m.name.endsWith("-middle")),()=>trees.update(mixed));
    const front=active().find(m=>m.name.endsWith("-near")),back=active().find(m=>m.name.endsWith("-middle"));
    assert.ok(Math.abs(front.colors[0][3]-back.colors[0][3]-2)<1e-5);
    assert.ok(active().every(m=>m.count===1 && !m.name.endsWith("-far")));
  }finally{trees.dispose();}
  assert.ok(meshes.every(m=>m.destroyed));
});

test("a partially bound species cleans up every layer and can upgrade on the next attempt",async()=>{
  const {scene,meshes,binding,active}=fixture();
  const apply=binding.materials.apply;
  let broken=true;
  binding.materials.apply=(mesh,role,finish)=>{
    if(broken && role==="foliage"){broken=false;throw Error("atlas bind failed");}
    apply(mesh,role,finish);
  };
  const trees=openingTrees(scene,new AbortController().signal,()=>{},async()=>binding);
  try{
    await Promise.resolve();
    await trees.add("cherry",new Float32Array(site(0)),local,async(mesh,role)=>{mesh.role=role;});
    const near=view(13),middle=view(65);
    await until(()=>meshes.filter(m=>m.destroyed).length===2,()=>trees.update(near));
    await until(()=>active().some(m=>m.role==="blossom"),()=>trees.update(middle));
    assert.ok(active().every(m=>m.name.endsWith("-middle")));
    assert.deepEqual(active().map(m=>m.role).sort(),["bark","blossom","foliage"]);
  }finally{trees.dispose();}
  assert.ok(meshes.every(m=>m.destroyed));
});

test("disposing during an asynchronous first upload releases the GPU mesh when it arrives",async()=>{
  const {scene,meshes,binding}=fixture();
  const original=scene.add.instancedMesh;
  let resume;
  scene.add.instancedMesh=(...args)=>{
    const builder=original(...args),build=builder.build;
    return Object.assign(builder,{async build(){
      await new Promise(resolve=>{resume=resolve;});
      return build();
    }});
  };
  const controller=new AbortController();
  const trees=openingTrees(scene,controller.signal,()=>{},async()=>binding);
  const adding=trees.add("cherry",new Float32Array(site(0)),local,async()=>{});
  controller.abort();trees.dispose();resume();
  await assert.rejects(adding,{name:"AbortError"});
  assert.equal(meshes.length,1);assert.equal(meshes[0].destroyed,true);
});
