import {partSolids,heightAt,circleContact} from "../../src/scene/physics.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {generateCatalog} from "../../src/scene/catalogData.ts";
import {curtainMips} from "../src/curtainAtlas.ts";
import {srgbToLinear} from "../../src/scene/materials.ts";
import {townFacades,facadeGeometry} from "../src/townFacades.ts";
import {generateJoinery} from "../../src/scene/joineryData.ts";
import {streetJoinery} from "../src/townJoinery.ts";
import {masonryElevation} from "../src/masonryElevation.ts";
import {townModels,compileTownModel} from "../src/townArchitecture.ts";
import {skylineBays} from "../src/skylineBays.ts";
import {TownGlass} from "../src/townGlass.ts";
import {windowMips,windowUV} from "../src/windowAtlas.ts";
import {sitePoint} from "../src/townPlan.ts";
import {skylineRoofParts,townRenderer} from "../src/townRenderer.ts";
import {townFacadeTint,townFinish} from "../src/townFinishes.ts";
import {proceduralFacadeFinish} from "../src/proceduralFacade.ts";
import {readFileSync} from "node:fs";
import {facadeReflections} from "../tools/facade-reflections.ts";

test("catalog skyline sheets conserve covered area on each facade plane and keep near meshes intact",()=>{
  const catalog=generateCatalog("large",921,{family:"tower",floors:16,form:"stepped",urbanGrid:"6x4",slope:0,clearance:350,basement:false,attic:false,yard:false});
  const model=compileTownModel(catalog,"plain",{catalogFacade:true});
  const shapes=new Map(),surfaces=[];
  for(const part of model.skins.filter(s=>["metal","plain","street-glazing"].includes(s.finish))){
    shapes.set(part.finish,part.distant??part.geometry);
    surfaces.push({finish:part.finish,meshKey:part.finish});
  }
  const original=[...shapes.values()];
  function areas(meshes){
    const areas=new Map();
    for(const g of meshes)for(let i=0;i<g.indices.length;i+=3){
      const [a,b,c]=Array.from(g.indices.slice(i,i+3),k=>g.positions.slice(3*k,3*k+3));
      const ab=b.map((v,k)=>v-a[k]),ac=c.map((v,k)=>v-a[k]);
      const cross=Array.from(ab,(_,j)=>ab[(j+1)%3]*ac[(j+2)%3]-ab[(j+2)%3]*ac[(j+1)%3]);
      const axis=cross.findIndex(v=>Math.abs(v)>1e-8);
      if(axis<0)continue;
      const key=[axis,Math.sign(cross[axis]),Math.round(a[axis]*1000)].join("/");
      areas.set(key,(areas.get(key)??0)+Math.abs(cross[axis])/2);
    }
    return areas;
  }
  const before=areas(original),length=original.reduce((n,g)=>n+g.indices.length,0);
  skylineBays(surfaces,shapes,model.facade,model.floors);
  const reduced=surfaces.map(s=>shapes.get(s.meshKey)),after=areas(reduced);
  assert.ok(surfaces.some(s=>s.finish==="skyline-bays"));
  assert.ok(reduced.reduce((n,g)=>n+g.indices.length,0)<length*.4);
  assert.deepEqual([...after.keys()].sort(),[...before.keys()].sort());
  for(const [p,area] of before)assert.ok(Math.abs(area-after.get(p))<.02,p);
  assert.equal(original.reduce((n,g)=>n+g.indices.length,0),length);
});

test("the street wall assigns one finish at every window and leaves an aperture for the entrance",()=>{
  const building=generateCatalog("family",42,{family:"residential",floors:5,form:"u",basement:false,slope:0,clearance:350,attic:false,yard:false});
  const panels=townFacades(building,"sexkaitb");
  let windows=0,doors=0;
  for(const wall of building.walls.filter(w=>w.exterior)){
    const level=Number(/^L(\d+):/.exec(wall.id)[1]),base=building.groundElevation/1000+level*building.profile.pitch/1000;
    const faces=panels.filter(p=>p.id.startsWith(wall.id+"/")),k=wall.axis==="x"?0:2;
    for(let i=0;i<faces.length;i++)for(let j=0;j<i;j++){
      const a=faces[i],b=faces[j];
      const overlap=ax=>(a.size[ax]+b.size[ax])/2-Math.abs(a.center[ax]-b.center[ax]);
      assert.ok(overlap(k)<1e-7 || overlap(1)<1e-7,"overlapping material in "+wall.id);
    }
    for(const opening of wall.openings){
      const u=(opening.offset+opening.width/2)/1000-(k===0?building.width:building.depth)/2000;
      const y=base+(opening.sill+opening.height/2)/1000;
      const found=faces.filter(p=>Math.abs(u-p.center[k])<p.size[k]/2&&Math.abs(y-p.center[1])<p.size[1]/2);
      if(opening.type==="window"){windows++;assert.deepEqual(found.map(p=>p.finish),["glass"]);}
      else if(opening.type==="door"){doors++;assert.equal(found.length,0);}
    }
  }
  assert.ok(windows>30&&doors>0);
});

test("photographic relief has the correct tangent orientation and contact stays below its own balcony",()=>{
  const wall=face=>({face,center:[0,2,0],size:Math.abs(face)===3?[8,4,.008]:[.008,4,8],tint:"#ffffff"});
  const slab={id:"L1:balcony1:slab",kind:"floor",center:[0,3.1,.88],size:[3,.2,1.76]};
  const model={seed:42,groundElevation:0,parts:[slab]};
  for(const face of [1,-1,3,-3]){
    const g=masonryElevation([wall(face)],model),axis=Math.abs(face)===3?0:2;
    const sky=masonryElevation([wall(face)],model,true);
    assert.equal(sky.indices.length,6,"skyline keeps one quad per original patch");
    assert.equal(sky.colors.length,sky.tangents.length);
    let area=0;
    for(let i=0;i<g.indices.length;i+=3){
      const [a,b,c]=g.indices.slice(i,i+3).map(v=>v*3);
      const du=g.positions[b+axis]-g.positions[a+axis],dy=g.positions[b+1]-g.positions[a+1];
      area+=Math.abs(du*(g.positions[c+1]-g.positions[a+1])-dy*(g.positions[c+axis]-g.positions[a+axis]))/2;
    }
    assert.ok(Math.abs(area-32)<1e-4);
    for(let i=0;i<g.positions.length/3;i++){
      const n=g.normals.slice(3*i,3*i+3),t=g.tangents.slice(4*i,4*i+4);
      assert.equal(t[axis],1);
      assert.equal((n[2]*t[0]-n[0]*t[2])*t[3],1,"normal map green points up on either side");
      assert.equal(g.uvs[2*i],g.positions[i*3+axis]);
      assert.equal(g.uvs[2*i+1],-g.positions[i*3+1]);
    }
    const bare=masonryElevation([wall(face)],{...model,parts:[]});
    if(face!==3){assert.deepEqual(g.colors,bare.colors);continue;}
    const sample=(x,y)=>{
      for(let i=0;i<g.positions.length/3;i++)
        if(Math.abs(g.positions[i*3]-x)<.001 && Math.abs(g.positions[i*3+1]-y)<.001)return g.colors[i*4];
      assert.fail("missing contact edge at "+x+", "+y);
    };
    assert.ok(sample(-1.32,3)<.83*sample(-1.74,3));
    assert.ok(sample(-1.32,3)<.85*sample(-1.32,3.2));
  }
});

test("compiled catalog elevations retain materials at every LOD and their outward winding",async()=>{
  const models=townModels(42);
  for(const model of models.filter(m=>m.family==="hotel"||m.family==="residential"&&m.floors>=6)){
    const panels=model.near.filter(p=>p.id.includes("/infill-"));
    assert.ok(panels.length>=4);
    for(const panel of panels)assert.ok(model.skyline.includes(panel) && model.far.includes(panel));
    for(const finish of new Set(panels.map(p=>p.finish)))assert.ok(model.skins.some(s=>s.finish===finish &&
      s.geometry.indices.length>=panels.filter(p=>p.finish===finish).length*6));
  }
  const isRoofBay=p=>p.id.startsWith("parapet:")||p.id.startsWith("weather-roof:");
  for(const model of models){
    const original=model.skyline.filter(isRoofBay),reduced=skylineRoofParts(model.skyline);
    if(original.length){
      const compact=reduced.filter(isRoofBay);
      assert.ok(compact.length<original.length,model.family+" roof instances");
      // Check the occupied rectangles on each level/material. A midpoint in
      // every arrangement cell catches filled courtyards and missing returns.
      const group=p=>[p.center[1],p.size[1],p.kind,p.finish,p.tint].join("|");
      for(const key of new Set(original.map(group))){
        const before=original.filter(p=>group(p)===key),after=compact.filter(p=>group(p)===key);
        const midpoints=axis=>{
          const edges=[...new Set([...before,...after].flatMap(p=>[-1,1].map(sign=>
            Math.round((p.center[axis]+sign*p.size[axis]/2)*1e6)/1e6)))].sort((a,b)=>a-b);
          return edges.slice(1).map((v,i)=>(v+edges[i])/2);
        };
        const xs=midpoints(0),zs=midpoints(2);
        const occupied=(parts,x,z)=>parts.some(p=>Math.abs(x-p.center[0])<p.size[0]/2 && Math.abs(z-p.center[2])<p.size[2]/2);
        for(const x of xs)for(const z of zs)assert.equal(occupied(before,x,z),occupied(after,x,z));
      }
    }
    const ridges=model.skyline.filter(p=>p.id.startsWith("ridge:"));
    if(ridges.length){
      const caps=reduced.filter(p=>p.id.startsWith("ridge:"));
      assert.equal(caps.length,2);
      for(const cap of caps){
        const tiles=ridges.filter(p=>p.shearYx===cap.shearYx);
        for(const sign of [-1,1]){
          const edge=p=>sign*p.center[2]+p.size[2]/2;
          assert.ok(Math.abs(Math.max(...tiles.map(edge))-edge(cap))<1e-6);
        }
        assert.deepEqual(cap.size.slice(0,2),tiles[0].size.slice(0,2));
        assert.deepEqual(cap.center.slice(0,2),tiles[0].center.slice(0,2));
      }
    }
  }
  for(const model of models){
    const solids=model.near.filter(p=>p.collisionOnly).flatMap(partSolids);
    assert.ok(solids.length);
    for(let j=-20;j<=20;j++){
      const x=model.entry[0]+j*.065*model.exit[0],z=model.entry[1]+j*.065*model.exit[1];
      assert.ok(!solids.some(s=>heightAt(s,x,z)>model.entryHeight+.24 &&
        heightAt(s,x,z,false)<model.entryHeight+1.78 && circleContact(s.points,x,z,.23)),model.family+" clear entry path at "+j);
    }
  }
  const observed=new Map();
  const sites=models.map((_,i)=>({model:i,yaw:.71,origin:[i*900,0,0]}));
  let clearSites=[];
  const update=await townRenderer({sites,models},async(shape,finish,capacity,geometry)=>{
    if(geometry){
      assert.ok(geometry.indices.length>0 && geometry.colors.length===4*geometry.positions.length/3);
      for(let i=0;i<geometry.positions.length;i+=12){
        const p=geometry.positions,x=p[i+3]-p[i],y=p[i+4]-p[i+1],z=p[i+5]-p[i+2];
        const a=p[i+6]-p[i],b=p[i+7]-p[i+1],c=p[i+8]-p[i+2],n=geometry.normals;
        assert.ok((y*c-z*b)*n[i]+(z*a-x*c)*n[i+1]+(x*b-y*a)*n[i+2]>0);
      }
    }
    const batch={count:0,mesh:{setInstanceColor(){},setInstanceMatrix(i){assert.ok(i<capacity);}}};
    observed.set(shape+"|"+finish,batch);return batch;
  },()=>{},ids=>clearSites=ids);
  for(const d of [1600,160,0,1600]){
    update([0,2,d]);
    assert.equal(observed.get("elevation-0-sexkaitb|"+proceduralFacadeFinish).count,d<290?1:0);
    assert.equal(observed.get("elevation-0-sexkaitb-sky|"+proceduralFacadeFinish).count,d<290?0:1);
    assert.equal(observed.get("elevation-0-street-glazing-sky|street-glazing").count,d===1600?1:0);
    assert.equal(observed.get("elevation-0-street-glazing-middle|street-glazing").count,d===160?1:0);
    assert.equal(observed.get("elevation-0-street-glazing|street-glazing").count,d===0?1:0);
    assert.equal(observed.get("elevation-0-window-sashes-middle|window-sashes").count,d===160?1:0);
    assert.equal(clearSites.includes(0),d===0);
  }
  for(const model of models){
    const windows=model.skins.find(s=>s.finish==="street-glazing");
    if(!windows?.middle?.indices.length)continue;
    const pane=windows.middle,outer=windows.distant;
    const returns=model.skins.find(s=>s.finish==="window-sashes").middle;
    assert.equal(pane.positions.length,outer.positions.length);
    assert.deepEqual(pane.uvs,outer.uvs);
    assert.equal(returns.indices.length,4*pane.indices.length);
    for(let k=0;k<pane.positions.length;k+=12){
      const axis=pane.normals[k]===0?2:0,sign=pane.normals[k+axis];
      const depth=(outer.positions[k+axis]-pane.positions[k+axis])*sign;
      assert.ok(depth>.04 && depth<1,"window reveal depth in metres");
      for(let edge=0;edge<4;edge++){
        const start=4*k+12*edge;
        assert.equal(returns.positions[start+axis],outer.positions[k+axis]);
        assert.equal(returns.positions[start+6+axis],pane.positions[k+axis]);
      }
    }
  }
  for(const m of models.filter(m=>m.family==="tower"||m.family==="supertall")){
    const curtain=m.skins.filter(s=>s.finish==="glass"||s.finish==="metal"||s.finish.startsWith("filtered-"));
    const fine=curtain.reduce((sum,s)=>sum+s.geometry.indices.length,0);
    const coarse=curtain.reduce((sum,s)=>sum+(s.distant??s.geometry).indices.length,0);
    assert.ok(coarse<fine*.65);
    const area=mesh=>{
      let result=0;
      for(let i=0;i<mesh.positions.length;i+=12){
        const p=mesh.positions;
        result+=Math.hypot(p[i+3]-p[i],p[i+4]-p[i+1],p[i+5]-p[i+2])*Math.hypot(p[i+9]-p[i],p[i+10]-p[i+1],p[i+11]-p[i+2]);
      }
      return result;
    };
    assert.ok(Math.abs(curtain.reduce((sum,s)=>sum+area(s.geometry)-area(s.distant??s.geometry),0))<.07);
  }
  for(const m of models.filter(m=>m.far.some(p=>p.id.startsWith("weather-roof:")))){
    assert.ok(m.near.some(p=>p.group==="roof" && p.id.startsWith("deck")));
    assert.ok(!m.near.some(p=>p.id.startsWith("weather-roof:")));
    assert.ok(!m.far.some(p=>p.group==="roof" && p.id.startsWith("deck")));
  }
  const regularTower=models.find(m=>m.floors===22);
  const filtered=regularTower.skins.find(s=>s.finish==="filtered-curtain").distant;
  assert.ok(filtered.indices.length/6<60,"full-height facade runs share one filtered repeat");
  assert.ok(filtered.uvs.some(v=>v>10),"vertical UV repeat survives merged storeys");
  for(const m of models.filter(m=>m.family==="house"))
    assert.ok(m.skyline.some(p=>p.finish?.startsWith("roof:")));
});

test("curtain mip levels retain the same linear area-weighted glass and metal tone",()=>{
  for(const landmark of [true,false]){
    const levels=curtainMips(landmark),avg=[];
    assert.deepEqual(levels.map(l=>l.size),[64,32,16,8,4,2,1]);
    for(const level of levels){
      const sums=[0,0,0];
      for(let i=0;i<level.data.length;i+=4)
        for(let c=0;c<3;c++)sums[c]+=srgbToLinear(level.data[i+c]/255);
      avg.push(sums.map(x=>x/(level.size**2)));
    }
    for(const mean of avg)for(let c=0;c<3;c++)assert.ok(Math.abs(mean[c]-avg[0][c])<.004);
  }
});

test("each facade retains its street palette in the shared material across all three distance tiers",async()=>{
  const geometry={indices:new Uint32Array(6)};
  const model={width:12,depth:10,family:"residential",facade:"sexkaitb",floors:3,near:[],far:[],skyline:[],
    skins:[{finish:"sexkaitb",geometry},{finish:"stone-base",geometry}]};
  const sites=Array.from({length:18},(_,i)=>({model:0,yaw:i*.4,origin:[52*i,21,-42*i],frontStreet:(i<9?"cape-":"terraces-")+Math.floor(i/3)}));
  const styles=sites.map(s=>townFinish(model,s));
  assert.ok(new Set(styles.map(f=>f.wall)).size>=3);
  assert.ok(new Set(styles.map(f=>f.wash.join())).size>=4);
  const batches=[];
  const update=await townRenderer({models:[model],sites},async(shape,finish,capacity)=>{
    const values=[];
    const b={count:0,finish,shape,values,mesh:{setInstanceMatrix(i,m){assert.ok(i<capacity);values[i]={x:m[12]};},
      setInstanceColor(i,...rgb){values[i].rgb=rgb.slice(0,3);}}};batches.push(b);return b;
  },()=>{});
  assert.equal(batches.filter(b=>b.shape==="elevation-0-sexkaitb").length,1);
  for(const d of [1400,130,0,1400]){
    update([sites[4].origin[0],21,sites[4].origin[2]+d]);
    for(const [i,site] of sites.entries()){
      const skin=batches.filter(b=>b.shape==="elevation-0-sexkaitb").flatMap(b=>b.values.slice(0,b.count).filter(v=>v.x===site.origin[0]).map(v=>({v,b})));
      assert.equal(skin.length,1);assert.equal(skin[0].b.finish,proceduralFacadeFinish);
      assert.deepEqual(skin[0].v.rgb,townFacadeTint(styles[i]));
      assert.ok(batches.some(b=>b.shape==="elevation-0-stone-base"&&b.finish===proceduralFacadeFinish&&
        b.values.slice(0,b.count).some(v=>v.x===site.origin[0])));
    }
  }
});


test("transparent entrance panes reuse a near slot independently of the windows",async()=>{
  for(const name of ["GPUTextureUsage","GPUBufferUsage","GPUShaderStage","GPUColorWrite","GPUMapMode"])
    globalThis[name]??={};
  const {StandardMesh}=await import("../../src/vendor/forgeng/forge.esm.js");
  const sites=[{model:0,origin:[-51,12,34],yaw:.82},{model:0,origin:[27,7,-380],yaw:-1.45}];
  const geometry={indices:new Uint32Array(6)},models=[{skins:[
    {finish:"street-glazing",geometry:{indices:new Uint32Array(12)}},{finish:"entry-glazing",geometry},
  ]}];
  const meshes=[],pending=[];
  const scene={add:{meshFromGeometryData(g){
    assert.equal(g.indices,geometry.indices);
    assert.equal(g.skipWireframeIndices,true);
    assert.equal(g.skipTangentGeneration,true);
    return {
    setMaterialPreset(id){assert.equal(id,"ClearGlass");return this;},castShadows(v){assert.equal(v,false);return this;},name(){return this;},
    build(){const m=new StandardMesh();m.destroy=()=>m.dead=true;meshes.push(m);return new Promise(ready=>pending.push(()=>ready(m)));},
  };}}};
  const prepared=[];
  const pool=new TownGlass(scene,{models,sites},mesh=>prepared.push(mesh));
  pool.update([0]);pool.update([1]);assert.equal(pending.length,1);
  pending.shift()();await Promise.resolve();
  const mesh=meshes[0],matrix=mesh.transform.getWorldMatrix();
  const [x,z]=[3.25,-2.4],wanted=sitePoint(sites[1],x,z);
  assert.ok(Math.abs(matrix[0]*x+matrix[8]*z+matrix[12]-wanted[0])<.0001);
  assert.ok(Math.abs(matrix[2]*x+matrix[10]*z+matrix[14]-wanted[1])<.0001);
  assert.deepEqual(prepared,[mesh]);
  assert.deepEqual(pool.stats(),{batches:1,triangles:2});
  pool.show(false);assert.equal(mesh.renderInMainPass,false);
  pool.update([]);pool.show(true);assert.equal(mesh.renderInMainPass,false);
  pool.update([0,1]);assert.equal(pending.length,1);
  pool.destroy();pending.shift()();await Promise.resolve();assert.ok(meshes.every(m=>m.dead));
  assert.deepEqual(prepared,[mesh]);
});

test("ordinary window proxies have a complete filtered mip chain and unique casement cells",()=>{
  const levels=windowMips(),cells=new Set();
  assert.deepEqual(levels.map(l=>l.size),[256,128,64,32,16,8,4,2,1]);
  const mean=data=>{let sum=0;for(let i=0;i<data.length;i+=4)sum+=srgbToLinear(data[i]/255);return sum/(data.length/4);};
  assert.ok(Math.abs(mean(levels[0].data)-mean(levels.at(-1).data))<.004);
  for(let i=0;i<128;i++){
    const id="L0:w"+i+":opening",width=i%2?1.8:.75;
    const lo=windowUV(id,-1,1,width),hi=windowUV(id,1,-1,width);
    assert.ok(hi[0]>lo[0] && hi[1]>lo[1]);
    assert.equal(Math.floor(4*lo[0]),Math.floor(4*hi[0]));
    assert.equal(Math.floor(4*lo[1]),Math.floor(4*hi[1]));
    if(width>1)assert.ok(lo[1]>.5);else assert.ok(hi[1]<.5);
    cells.add(lo.join("/"));
  }
  assert.equal(cells.size,16);
  const counts=new Set(levels[0].data.filter((_,i)=>i%4===3));
  assert.deepEqual([...counts].sort(),[192,255]);
  const coverage=levels.at(-1).data[3];
  assert.ok(coverage>192 && coverage<255,"distant fabric coverage is antialiased");
});

test("left and right leaves share their proxy's interior in all four facade directions",()=>{
  const model=generateCatalog("family",42,{family:"residential",floors:5,form:"u",basement:false,slope:0,clearance:350,attic:false,yard:false});
  const walls=townFacades(model,"sexkaitb"),join=generateJoinery(model);
  for(const face of [1,-1,3,-3]){
    const panel=walls.find(p=>p.face===face && join.openings.find(o=>o.id===p.windowOpening)?.leaves.length===2);
    assert.ok(panel);
    const opening=join.openings.find(o=>o.id===panel.windowOpening);
    const proxy=facadeGeometry([panel]);
    const panes=streetJoinery({openings:[opening],pieces:join.pieces.filter(p=>p.openingId===opening.id)},[panel]).glazing;
    assert.equal(panes.positions.length,24);
    const axis=Math.abs(face)===3?0:2;
    for(let i=0;i<8;i++){
      assert.equal(panes.normals[i*3+2-axis],Math.sign(face));
      const u=(panes.positions[i*3+axis]-proxy.positions[axis])/(proxy.positions[3+axis]-proxy.positions[axis]);
      const v=(panes.positions[i*3+1]-proxy.positions[1])/(proxy.positions[10]-proxy.positions[1]);
      for(let k=0;k<2;k++){
        const wanted=proxy.uvs[k]+u*(proxy.uvs[2+k]-proxy.uvs[k])+v*(proxy.uvs[6+k]-proxy.uvs[k]);
        assert.ok(Math.abs(panes.uvs[i*2+k]-wanted)<1e-6);
      }
    }
  }
});

test("all windows of a catalog room use one night address through the three facade tiers",()=>{
  for(const family of ["house","residential","office"]){
    const model=generateCatalog("family",42,{family,floors:family==="house"?2:5,form:"l",basement:false,slope:0,clearance:350,attic:false,yard:false});
    const panels=townFacades(model,"sexkaitb").filter(p=>p.windowOpening);
    const codes=new Map();
    for(const wall of model.walls.filter(w=>w.exterior)){
      for(const opening of wall.openings){
        const panel=panels.find(p=>p.windowOpening===opening.id);
        if(!panel)continue;
        const geometry=facadeGeometry([panel]);
        for(let j=0;j<geometry.uvs.length;j+=2){
          const code=Math.floor(geometry.uvs[j])+8*Math.floor(geometry.uvs[j+1]);
          assert.equal(code,panel.roomCode);
          if(codes.has(wall.rooms[0]))assert.equal(code,codes.get(wall.rooms[0]));
          codes.set(wall.rooms[0],code);
        }
      }
    }
    assert.ok(codes.size>1);
    for(const phase of [0,.17,.43,.8]){
      const count=[...codes.values()].filter(code=>(phase+code%64/64)%1<(family==="office"?.24:.43)).length;
      assert.ok(count<codes.size,"some rooms must stay dark at every site");
    }
  }
});

test("real transparent glass keeps its compositing branch in every ForgeNG facade layout",()=>{
  const file=new URL("../../src/vendor/forgeng/runtime/renderer/forge-pipeline-shader-stack.esm.js",import.meta.url);
  const shader=facadeReflections(readFileSync(file,"utf8"));
  const patched=[...shader.matchAll(/@fragment fn fs_main\([\s\S]*?var finalColor=directLighting\+ambient\+emissiveColor;([^"]*?)let foliageLightFloor/g)]
    .map(m=>m[1]).filter(body=>body.includes("cityLight("));
  assert.ok(patched.some(body=>body.includes("host=inst.worldMatrix")) && patched.some(body=>body.includes("host=model.matrix")));
  for(const stage of patched){
    assert.match(stage,/if\(abs\(material.params.x-.121\)<.0001\)\{ let reflectance=/);
    assert.ok(stage.indexOf("alpha=1.-transmitted")<stage.indexOf("if(abs(material.params.x-.122)"));
  }
});


test("every close facade stays detailed and the distance threshold has hysteresis",async()=>{
  const m={width:2,depth:2,floors:2,skins:[],near:[],far:[],skyline:[]};
  const sites=[[-1,0],[1,0],[0,2],[-12,0],[12,0],[0,66]].map(([x,z])=>({model:0,origin:[x,0,z],yaw:0}));
  let clear=[];
  const update=await townRenderer({sites,models:[m]},async()=>undefined,()=>{},ids=>clear=ids);
  update([0,0,0]);assert.deepEqual(clear,[0,1,2,3,4,5]);
  update([0,0,-10]);assert.deepEqual(clear,[0,1,2,3,4,5]);
  update([0,0,-12]);assert.deepEqual(clear,[0,1,2,3,4]);
  update([0,0,-10]);assert.deepEqual(clear,[0,1,2,3,4]);
  update([0,0,0]);assert.deepEqual(clear,[0,1,2,3,4,5]);
});

test("rotated town doors are shut until approached on foot and indoor walls follow the actual footprint",async()=>{
  const wall={id:"interior",kind:"wall",shape:"cube",center:[0,1,0],size:[1,2,.1],variant:0,indoor:true};
  const roof={id:"roof",kind:"roofing",shape:"gable",center:[0,4,0],size:[10,1,10],variant:0};
  const solid={indices:new Uint32Array(6)},glass={indices:new Uint32Array(6)};
  const model={width:10,depth:10,floors:1,facade:"masonry",skins:[],near:[wall,roof],far:[roof],skyline:[roof],
    entries:[{solid,glass,angle:Math.PI/2,pivot:[0,0,-5],trigger:[0,0,-5]}],
    envelope:{plates:[[[-5,-5],[1,-5],[1,1],[-5,1]]]}};
  const site={model:0,origin:[12,3,25],yaw:Math.PI/2};
  const batches=new Map();
  const update=await townRenderer({sites:[site],models:[model]},async(shape,finish,capacity)=>{
    const b={count:0,mesh:{setInstanceColor(){},setInstanceMatrix(i,m){assert.ok(i<capacity);b.matrix=m.slice();}}};
    batches.set(shape+"|"+finish,b);return b;
  },()=>{});
  const walk=(x,z,walking=true)=>{
    const [worldX,worldZ]=sitePoint(site,x,z);
    update([worldX,4.6,worldZ],undefined,undefined,walking);
  };
  const indoors=batches.get("cube|plain"),door=batches.get("door-0-0-entry-leaves|entry-leaves");
  const pane=batches.get("door-0-0-door-glazing|door-glazing");
  walk(0,-6,false);
  assert.equal(indoors.count,0);
  const closed=door.matrix.slice();
  walk(0,-8);
  assert.ok(door.matrix[0]<closed[0] && door.matrix[0]>-.99);
  walk(0,-6);
  assert.ok(Math.abs(door.matrix[0]+1)<1e-6);
  assert.deepEqual(pane.matrix,door.matrix);
  assert.equal(indoors.count,0);
  walk(0,-4);
  assert.equal(indoors.count,1);
  walk(4.8,-4); // This corner is a courtyard, inside the bounding box only.
  assert.equal(indoors.count,0);
  assert.deepEqual(door.matrix,closed);
  walk(0,-3,false);
  assert.equal(indoors.count,0);
  assert.deepEqual(door.matrix,closed);
  const [gx,gz]=sitePoint(site,0,-5);
  const camera=[gx,6,gz-18];
  update(camera,undefined,undefined,false,{id:0,position:[gx,3,gz]});
  assert.ok(Math.abs(door.matrix[0]+1)<1e-6);
  assert.deepEqual(pane.matrix,door.matrix);
  assert.equal(indoors.count,0);
  update(camera);
  assert.deepEqual(door.matrix,closed);
});
