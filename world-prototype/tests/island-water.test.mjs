import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {waterSurface} from "../src/geometry.ts";
import {CHUNK_SIZE,EAST,NORTH,WEST,terrainStep} from "../src/terrain.ts";
import {riverStones} from "../src/riverStones.ts";
import {waterSpectrum} from "../src/waterSpectrum.ts";
import {seaFoam} from "../src/seaFoam.ts";
import {createIslandWater} from "../src/islandWater.ts";
import {createCameraFrustum} from "../src/cameraFrustum.ts";
import {estuary,flowSeconds} from "../src/estuary.ts";
import {inLakeBasin,lakeBeach,lakeWaterTag,surveyIslandLakes,capeLakeCenter} from "../src/lakeBasin.ts";
import {surfExposure} from "../src/shoreline.ts";
import {DEFAULTS} from "../src/contracts.ts";

test("distant foam preserves the coverage of rafts and fine bubbles independently",()=>{
  const levels=seaFoam();
  assert.equal(seaFoam(),levels);
  assert.equal(levels[0].size,256);
  for(let i=1;i<levels.length;i++){
    const fine=levels[i-1],coarse=levels[i];
    assert.equal(coarse.size,fine.size/2);
    for(let y=0;y<coarse.size;y++)for(let x=0;x<coarse.size;x++)for(let c=0;c<2;c++){
      const k=2*(2*y*fine.size+2*x)+c,s=2*fine.size;
      const area=(fine.data[k]+fine.data[k+2]+fine.data[k+s]+fine.data[k+s+2])/4;
      assert.equal(coarse.data[2*(y*coarse.size+x)+c],Math.round(area));
    }
  }
  assert.equal(levels.at(-1).size,1);
});

function coastTile(left,top=NORTH){
  const positions=[],normals=[];
  for(let j=0;j<=CHUNK_SIZE;j+=terrainStep(top))for(let i=0;i<=CHUNK_SIZE;i+=terrainStep(left)){
    positions.push(left+i,(j-115)*.1,top+j);normals.push(0,.995,-.1);
  }
  return {positions,normals};
}

test("two enclosed lakes own their still surfaces at both sea LODs after a sea-level change",()=>{
  const tile=coastTile(0,0),basins=[{level:0,bounds:[63,-5,191,158]},{level:1,bounds:[199,32,252,121]}];
  const ground=(x,z)=>Math.min(Math.hypot(x-106,z-59)*.12-4,Math.hypot(x-225,z-79)*.31-3);
  for(const sea of [-2,0,3]){
    const mesh=waterSurface([tile],sea,[],[],undefined,[],undefined,{basins,ground});
    const {positions,colors}=mesh,sector=mesh.sectors[0];
    const faces=(ids,x,z)=>{
      const found=[];
      for(let i=0;i<ids.length;i+=3){
        const [a,b,c]=ids.slice(i,i+3),edge=(p,q)=>(positions[3*q+2]-positions[3*p+2])*(x-positions[3*p])-
          (positions[3*q]-positions[3*p])*(z-positions[3*p+2]);
        if(edge(a,b)>0&&edge(b,c)>0&&edge(c,a)>0)found.push([a,b,c]);
      }
      return found;
    };
    for(const seaTriangles of [mesh.indices.slice(0,sector.count),mesh.coarseIndices]){
      assert.equal(faces(seaTriangles,106.32,59.24).length,0);
      assert.equal(faces(seaTriangles,225.33,79.2).length,0);
      assert.equal(faces(seaTriangles,61.11,58.72).length,1);
      assert.equal(faces(seaTriangles,192.59,59.71).length,1);
    }
    const lake=mesh.indices.slice(sector.count+24);
    for(const [x,z,stage] of [[106.32,59.24,0],[225.33,79.2,1]]){
      const triangles=faces(lake,x,z);
      assert.equal(triangles.length,1);
      assert.ok(triangles[0].every(i=>positions[3*i+1]===stage&&colors[4*i+1]===lakeWaterTag));
    }
    assert.equal(faces(lake,179.11,60.13).length,0);
  }
});

test("surveyed lakes exclude marine audio and have a continuous strip of sand beside the water",()=>{
  const [x,z]=capeLakeCenter;
  const ground=(x,z)=>Math.min(Math.hypot(x-capeLakeCenter[0],z-capeLakeCenter[1])*.14-4,Math.hypot(x-6060,z-1830)*.14-4);
  const terrain={settings:{...DEFAULTS,water:3},surface:ground,base:ground,landscape:{waterAt:()=>-1},seed:21};
  const lakes=surveyIslandLakes(terrain);
  assert.equal(lakes.length,2);
  terrain.lakeAt=(x,z)=>lakes.find(lake=>inLakeBasin(lake,x,z));
  assert.deepEqual(surfExposure(terrain,x+10,z),{gain:0,dx:0,dz:0});
  assert.deepEqual(surfExposure(terrain,6050,1830),{gain:0,dx:0,dz:0});
  assert.ok(surfExposure({...terrain,lakeAt:()=>undefined},x+10,z).gain>0);
  assert.deepEqual(surveyIslandLakes({...terrain,surface:()=>-4}),[]);
  for(const lake of lakes){
    const [cx,cz]=lake.center;
    for(let i=0;i<32;i++){
      const angle=i*Math.PI/16,dx=Math.cos(angle),dz=Math.sin(angle);
      assert.ok(lakeBeach(terrain,cx+32*dx,cz+32*dz)?.sand>.95);
      assert.equal(lakeBeach(terrain,cx+47*dx,cz+47*dz)?.sand,0);
    }
    assert.equal(lakeBeach(terrain,cx,cz),undefined);
  }
});

test("tidal reach has a single surface and continuous downstream tracers at both sea LODs",()=>{
  const tile=coastTile(0,0);
  const path=[16,64,96,144,192,232].map(x=>({x,z:108,width:14,level:(128-x)/20}));
  for(const tide of [-1,0,1]){
    const flow=estuary(path,tide),mesh=waterSurface([tile],tide,[path]),mouth=flow.river.at(-1);
    const sector=mesh.sectors[0],tail=mesh.indices.slice(sector.count+24);
    const faces=(ids,x,z)=>{
      let count=0;
      for(let i=0;i<ids.length;i+=3){
        const inside=[0,1,2].every(j=>{
          const a=3*ids[i+j],b=3*ids[i+(j+1)%3],p=mesh.positions;
          return (p[b+2]-p[a+2])*(x-p[a])-(p[b]-p[a])*(z-p[a+2])>0;
        });
        if(inside)count++;
      }
      return count;
    };
    for(const sea of [mesh.indices.slice(0,sector.count),mesh.coarseIndices]){
      for(const offset of [-12.31,-.21,.29,7.37,24.61]){
        const x=mouth.x+offset,z=mouth.z+2.713;
        assert.equal(faces(sea,x,z),Number(offset>0));
        assert.equal(faces(tail,x,z),Number(offset<0));
      }
    }
    const start=flow.sample(mouth.x,mouth.z+2.713),last=flow.river.at(-2);
    assert.equal(start.influence,1);
    assert.ok(Math.abs(start.time)<1e-7 && Math.abs(start.across-2.713)<1e-7);
    assert.equal(mesh.flowReference,flow.river.slice(1).reduce((t,p,i)=>t+flowSeconds(flow.river[i],p),0));
    const speed=(mouth.x-last.x)/flowSeconds(last,mouth),first=flow.sample(mouth.x+.001,mouth.z);
    assert.ok(Math.abs(first.time*speed-.001)<1e-7);
    const bay=flow.sample(229,mouth.z);
    assert.ok(bay.time>first.time && bay.influence>0 && bay.influence<1);
    assert.equal(flow.sample(301,mouth.z),undefined);
    assert.equal(flow.sample(mouth.x,mouth.z+70),undefined);
  }
});

test("sea tiles share shoreline samples and extend past the terrain to the horizon",()=>{
  const mesh=waterSurface([coastTile(WEST),coastTile(WEST+CHUNK_SIZE)],0);
  const seam=new Map(),apron=mesh.positions.length/3-8;
  for(let i=0;i<apron;i++){
    const [x,,z]=mesh.positions.slice(i*3,i*3+3);
    if(x!==WEST+CHUNK_SIZE)continue;
    const samples=seam.get(z)??[];samples.push([...mesh.uvs.slice(i*2,i*2+2),mesh.colors[i*4]]);seam.set(z,samples);
  }
  assert.ok(seam.size>CHUNK_SIZE/32+1);
  for(const samples of seam.values()){assert.equal(samples.length,2);assert.deepEqual(Float32Array.from(samples[0]),Float32Array.from(samples[1]));}
  assert.ok(mesh.colors[0]>0);
  const boundary=ids=>new Set(ids.filter(k=>mesh.positions[k*3]===WEST+CHUNK_SIZE).map(k=>mesh.positions[k*3+2]));
  const [a,b]=mesh.sectors;
  const near=boundary(mesh.indices.slice(a.first,a.first+a.count));
  const far=boundary(mesh.coarseIndices.slice(b.coarseFirst,b.coarseFirst+b.coarseCount));
  assert.deepEqual(far,near,"near and distant sectors share all displaced boundary vertices");
  assert.ok([...seam.values()].some(s=>s[0][2]<0));
  assert.ok(mesh.positions.some((x,i)=>i%3===0 && x>EAST+20_000));
});

test("the walkable beach resolves both sides of a folded crest with a watertight coarse rim",()=>{
  const tile=coastTile(-128,-128);
  const mesh=waterSurface([tile],0,[],[],[0,0,0]),apron=mesh.positions.length/3-8;
  const points=(k)=>mesh.positions.slice(k*3,k*3+3);
  const edges=new Map();
  let area=0;
  for(let i=0;i<mesh.indices.length-24;i+=3){
    const tri=mesh.indices.slice(i,i+3).map(points);
    const [a,b,c]=tri;
    const signed=((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]))/2;
    assert.ok(signed>0);area+=signed;
    for(let e=0;e<3;e++){
      const pair=[tri[e].join(","),tri[(e+1)%3].join(",")].sort().join("|");
      edges.set(pair,(edges.get(pair)??0)+1);
    }
  }
  assert.equal(area,CHUNK_SIZE**2);
  assert.equal([...edges.values()].filter(n=>n===1).length,4*CHUNK_SIZE/32);
  assert.ok([...edges.values()].every(n=>n<=2));
  const section=mesh.positions.slice(0,apron*3).filter((_,i)=>i%3===2 && mesh.positions[i-2]===0);
  for(let z=-22;z<=-14;z+=.5)assert.ok(section.includes(z),`missing crest sample at ${z}`);
  assert.ok(mesh.colors.every(Number.isFinite));
});

test("optional beach detail stays finite on coarse terrain surveys",()=>{
  const mesh=waterSurface([coastTile(WEST)],0,[],[],[WEST+96,0,NORTH+128]);
  assert.ok(mesh.colors.every(Number.isFinite));
  assert.ok(mesh.normals.every(Number.isFinite));
});

test("offshore fans retain the coastal edge stations with one quarter the triangles",()=>{
  const tile=coastTile(WEST);
  for(let i=1;i<tile.positions.length;i+=3)tile.positions[i]=-40;
  const deep=waterSurface([tile],0),segments=CHUNK_SIZE/32;
  assert.equal(deep.indices.length/3-8,4*segments);
  for(let j=0;j<=segments;j++){
    assert.ok(deep.positions.some((x,i)=>i%3===0&&x===WEST+CHUNK_SIZE&&deep.positions[i+2]===NORTH+32*j));
  }
  for(let i=0;i<deep.indices.length;i+=3){
    const [a,b,c]=deep.indices.slice(i,i+3).map(k=>[deep.positions[k*3],deep.positions[k*3+2]]);
    assert.ok((b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1])>0);
  }
});

test("downstream station coordinates, rock placement and their wakes agree",()=>{
  const channels=[Array.from({length:121},(_,i)=>({x:i*8,z:0,width:6,level:120-i*.32}))];
  const terrain={seed:581,settings:{water:0},landscape:{channels,inFord:x=>x>=300&&x<=400},surface:x=>120-.04*x-.6};
  const rocks=riverStones(terrain);
  assert.ok(rocks.length>5);
  assert.deepEqual(rocks,riverStones(terrain));
  assert.ok(rocks.every(s=>s.rock.height>.6 && !terrain.landscape.inFord(s.rock.origin[0])));
  const mesh=waterSurface([],0,channels,rocks);
  const riverStart=mesh.positions.length/3-3*channels[0].length;
  for(let i=0;i<channels[0].length;i++){
    const center=riverStart+i*3+1;
    assert.equal(mesh.uvs[center*2+1],channels[0][i].x);
    assert.equal(mesh.positions[center*3+1],channels[0][i].level);
    assert.ok(mesh.normals[center*3+1]<0);
    assert.ok(Math.abs(mesh.colors[center*4+1]-(1+channels[0][i].x/(.68+8*.04)))<1e-7);
  }
  assert.ok(mesh.colors.some((weight,i)=>i%4===3 && weight>.4));
});

test("a tributary and trunk share exactly one visible surface through their confluence",()=>{
  const station=(x,z)=>({x,z,width:4,level:12});
  const trunk=Array.from({length:12},(_,i)=>station(i*8,0));
  const fork=[station(15,38),station(26,28),station(33,18),station(41,8),station(48,0)];
  const separate=[trunk,fork].map(reach=>waterSurface([],0,[reach]));
  const joined=waterSurface([],0,[trunk,fork]);
  function covered(mesh,x,z){
    let count=0;
    for(let i=24;i<mesh.indices.length;i+=3){
      const tri=mesh.indices.slice(i,i+3);
      if(tri.every((a,j)=>{
        const b=tri[(j+1)%3],p=mesh.positions;
        return (p[b*3+2]-p[a*3+2])*(x-p[a*3])-(p[b*3]-p[a*3])*(z-p[a*3+2])>0;
      }))count++;
    }
    return count;
  }
  let overlaps=0;
  for(let z=-7.72;z<24;z+=.94)for(let x=26.13;x<62;x+=1.23){
    const old=separate.reduce((n,r)=>n+covered(r,x,z),0);
    if(old>1)overlaps++;
    assert.equal(covered(joined,x,z),Math.min(1,old));
  }
  assert.ok(overlaps>25);
});

test("integrated river advection stays ordered after hours across a sudden change in grade",()=>{
  const channel=[100,99.95,99.6,97.6,97.55].map((level,i)=>({x:i*10,z:0,width:2.2,level}));
  const mesh=waterSurface([],0,[channel]),first=mesh.positions.length/3-3*channel.length;
  const seconds=channel.map((_,i)=>mesh.colors[(first+i*3+1)*4+1]-1);
  for(const time of [0,180,3600,28800]){
    for(let i=1;i<seconds.length;i++)assert.ok((seconds[i]-time)>(seconds[i-1]-time));
  }
  assert.ok(seconds[3]-seconds[2]<seconds[1]-seconds[0]);
  assert.ok(mesh.positions.slice(8*3,first*3).some((x,i)=>i%3===0 && x<-4));
});

test("the water spectrum wraps its slopes and integrates to flat normals at subpixel scale",()=>{
  const levels=waterSpectrum(),{size,data}=levels[0];
  assert.equal(levels.length,8);
  let error=0,signal=0;
  const height=(x,y)=>2*data[4*((y+size)%size*size+(x+size)%size)+2]/255-1;
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const slope=(height(x+1,z)-height(x-1,z))*size/(2*56),measured=2*data[4*(z*size+x)]/255-1;
    error+=(slope-measured)**2;signal+=measured**2;
  }
  assert.ok(error/signal<.006);
  const mean=levels.at(-1).data;
  assert.ok(mean.subarray(0,3).every(c=>Math.abs(c-128)<3));
  assert.equal(levels.reduce((n,l)=>n+l.data.byteLength,0),87380);
});

test("water culls sectors, keeps close surf and shares one scene hook and bounded uploads",async()=>{
  const shader=await readFile(new URL("../src/islandWater.wgsl",import.meta.url),"utf8");
  const draws=[],hooks=[],uniforms=[],descriptors=[],buffers=[],textures=[],uploads=[];
  let samples=1,velocity=false;
  const device={
    createTexture:descriptor=>{
      const texture={descriptor,createView:()=>({}),destroy(){this.dead=true;}};textures.push(texture);return texture;
    },createSampler:()=>({}),
    createShaderModule:({code})=>{assert.match(code,/fn coastalAir\(/);assert.ok(code.endsWith(shader));return {};},
    createBindGroupLayout:()=>({}),createPipelineLayout:()=>({}),createBindGroup:()=>({}),
    createRenderPipelineAsync:async d=>(descriptors.push(d),{}),
    createRenderPipeline:d=>(descriptors.push(d),{}),
    createBuffer:({size})=>{
      const b={getMappedRange:()=>new ArrayBuffer(size),unmap(){},destroy(){this.dead=true;}};
      buffers.push(b);return b;
    },queue:{writeBuffer:(_,__,data)=>uniforms.push(data.slice()),writeTexture:(where,data)=>uploads.push([where.mipLevel,data.byteLength])},
  };
  const engine={getDevice:()=>device,getMSAASampleCount:()=>samples,getVelocityOutputRequired:()=>velocity,
    getIBLManager:()=>({getEnvEquirectView:()=>({}),getEnvSampler:()=>({})})};
  const scene={getEngine:()=>engine,add:hook=>hooks.push(hook),
    camera:{viewProjectionMatrix:new Float32Array(16),position:[1,0,-3]}};
  const pass={setPipeline(){},setBindGroup(){},setVertexBuffer(){},setIndexBuffer(){},drawIndexed:n=>draws.push(n)};
  const mesh=waterSurface([coastTile(WEST)],0,[],[],[WEST+96,0,NORTH+128]);
  const first=await createIslandWater(scene,mesh,0,shader);
  const eye=[WEST+100,2,NORTH+128];
  first.updateView(eye,1,0,0,600,()=>false);
  assert.equal(first.triangles,mesh.indices.length/3);
  first.updateView([WEST-8000,2,NORTH+128],1,0,0,600,()=>false);
  assert.ok(first.triangles<mesh.indices.length/12,"distant surf uses the coarse tile indices");
  // Look down -Z with the 67-degree aerial lens. At 3 km depth, these
  // sectors are visible at either edge, outside a 48-degree orbit lens.
  const sector=mesh.sectors[0],sy=1/Math.tan(67*Math.PI/360),sx=sy/1.8;
  const near=1,far=20000,q=far/(far-near);
  for(const offset of [-3250,3250,4500]){
    const camera=[sector.x+offset,150,sector.z+3000];
    const [x,y,z]=camera;
    const frustum=createCameraFrustum(Float32Array.of(
      sx,0,0,0, 0,sy,0,0, 0,0,-q,-1, -sx*x,-sy*y,(z-near)*q,z,
    ));
    first.updateView(camera,0,0,-1,600,frustum.outsideSphere);
    assert.equal(first.triangles,8+(Math.abs(offset)===3250?sector.coarseCount/3:0));
  }
  first.updateView(eye,1,0,0,600,()=>true);
  assert.equal(first.triangles,8);
  first.show(true);hooks[0].render(pass);
  assert.equal(descriptors[0].vertex.buffers[0].arrayStride,48);
  assert.equal(descriptors[0].depthStencil.format,"depth32float");
  assert.deepEqual(descriptors[0].fragment.targets.map(t=>t.format),["rgba16float"]);
  assert.deepEqual(draws,[24]);
  samples=4;velocity=true;first.setTime("night");first.setWind(0);
  hooks[0].render(pass);
  assert.deepEqual(descriptors[1].fragment.targets.map(t=>t.format),["rgba16float","rg16float"]);
  assert.equal(descriptors[1].multisample.count,4);
  assert.equal(uniforms.at(-1).byteLength,192);
  assert.equal(uniforms.at(-1)[35],0);
  assert.ok(uniforms.at(-1)[23]<.1 && uniforms.at(-1)[25]<.3);
  const replacement=await createIslandWater(scene,mesh,0,shader);
  replacement.setSolar({direction:[0,-1,0],sun:[1,.5,.25],ibl:.255,fog:[.5,.25,.125],intensity:.75});
  replacement.updateView(eye,1,0,0,600,()=>true);
  replacement.show(true);first.destroy();
  assert.ok(buffers.slice(0,3).every(b=>b.dead));
  assert.equal(hooks.length,1);
  hooks[0].render(pass);replacement.show(false);hooks[0].render(pass);
  assert.equal(uniforms.at(-1)[21],1);
  assert.deepEqual([...uniforms.at(-1).slice(44,48)],[.5,.25,.125,.75]);
  assert.equal(uniforms.at(-1)[23],.5);
  assert.deepEqual([...uniforms.at(-1).slice(32,35)],[1,.5,.25]);
  replacement.destroy();hooks[0].render(pass);
  assert.deepEqual(draws,[24,24,24]);
  assert.ok(buffers.every(b=>b.dead));
  assert.ok(textures.every(t=>t.dead));
  assert.deepEqual(uploads.filter(e=>e[0]===0).map(e=>e[1]),[65536,131072,65536,131072]);
});

